// ============================================================
// ⏳ TimeFlow v4.2.5 — 選課時程與倒數 (enroll-schedule.js)
// ------------------------------------------------------------
// 內容全部來自 enroll-schedule-data.js：
// 1. 選課時程彈窗
// 2. 規劃頁上方的倒數：下一個階段還有幾天開始，或目前階段還有幾天截止
// ============================================================

(function () {
const TAIPEI_OFFSET = 8 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const WEEK = '日一二三四五六';

/** 'YYYY-MM-DDTHH:MM'（臺灣時間）→ 時間戳記；不受裝置時區影響 */
const toTime = text => Date.parse(`${text}:00+08:00`);
const taipeiDay = time => Math.floor((time + TAIPEI_OFFSET) / DAY);

function formatMoment(time, withDate = true) {
    const d = new Date(time + TAIPEI_OFFSET);
    const clock = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    return withDate ? `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${WEEK[d.getUTCDay()]}）${clock}` : clock;
}

/**
 * 倒數要顯示的階段；全部結束時回傳 null
 * @param {number} now 時間戳記
 * @param {number|string|null} [grade] 大學部年級，研究生為 'master'；用於第 2 階段的分流時間
 */
function getEnrollCountdown(now, grade = null, schedule = ENROLL_SCHEDULE) {
    const stages = schedule.milestones.filter(m => !(m.bachelorOnly && grade === 'master')).map(m => ({ ...m, startAt: toTime(m.start), endAt: toTime(m.end) }));
    const daysTo = time => taipeiDay(time) - taipeiDay(now);
    const active = stages.filter(s => s.startAt <= now && now < s.endAt && (!s.quietUntilDays || daysTo(s.endAt) <= s.quietUntilDays))
        .sort((a, b) => a.endAt - b.endAt)[0];
    const next = stages.filter(s => s.startAt > now).sort((a, b) => a.startAt - b.startAt)[0];
    const stage = active || next;
    if (!stage) return null;

    const target = active ? stage.endAt : stage.startAt;
    const days = daysTo(target);
    const verb = active ? '截止' : '開始';
    let when = `還有 ${days} 天${active ? '截止' : ''}`;
    if (days === 0) when = `今天 ${formatMoment(target, false)} ${verb}`;
    else if (days === 1) when = `明天 ${formatMoment(target, false)} ${verb}`;

    const group = grade && stage.groups && now < toTime(stage.groupsUntil) ? stage.groups.find(g => g.grades.includes(grade)) : null;
    return {
        name: stage.name, active: !!active, days, when,
        detail: [days > 1 ? `${formatMoment(target)} ${verb}` : '', group ? `${grade === 'master' ? '研究生' : '你的年級'}：${group.text}` : ''].filter(Boolean).join('，'),
        urgent: days <= 1 || !!active
    };
}

function renderEnrollCountdown() {
    const box = document.getElementById('enrollCountdown');
    if (!box) return;
    const ctx = getEligibilityContext(gradeSemester());
    const info = getEnrollCountdown(Date.now(), ctx.isMaster ? 'master' : ctx.grade);
    box.hidden = !info;
    if (!info) return;
    box.classList.toggle('is-urgent', info.urgent);
    box.innerHTML = `
        <span class="tf-countdown-main">${Icons.get('clock', { size: 14 })} <span>${escapeHTML(info.name)}${info.active ? '進行中，' : ''}<b>${escapeHTML(info.when)}</b></span></span>
        ${info.detail ? `<span class="tf-countdown-detail">${escapeHTML(info.detail)}</span>` : ''}
        <span class="tf-countdown-link">${escapeHTML(ENROLL_SCHEDULE.semester)} 時程 ›</span>`;
}

/** 選課時程那個學年期對應的規劃學期（用來換算年級，不必等課程資料載入） */
function gradeSemester() {
    const entry = getEntryAcademicYear();
    return (appData.semesterOrder || []).find(sem => {
        const acad = semesterToAcademic(sem, entry);
        return acad && acad.label === ENROLL_SCHEDULE.semester;
    }) || null;
}

function renderEnrollSchedule() {
    const body = document.getElementById('enrollScheduleBody');
    if (!body || body.childElementCount) return;
    const s = ENROLL_SCHEDULE;
    const rich = text => escapeHTML(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const line = l => `${l.text ? rich(l.text) : ''}${l.note ? `<span class="enroll-sched-note">${rich(l.note)}</span>` : ''}`;
    document.getElementById('enrollScheduleTitle').textContent = `${s.semester} 選課時程`;
    document.getElementById('enrollScheduleSource').textContent = s.source;
    body.innerHTML = `
        <div class="enroll-sched-alert"><strong>重要提醒：</strong>${rich(s.alert)}</div>
        <div class="enroll-sched-section">
            <h4 class="enroll-sched-section-title">各階段重要時程（${escapeHTML(s.year)} 年）</h4>
            <div class="enroll-sched-table-wrap">
                <table class="enroll-sched-table">
                    <thead><tr><th>項目</th><th>階段</th><th>開放時間與備註</th></tr></thead>
                    <tbody>${s.rows.map(r => `
                        <tr>
                            <td><span class="enroll-sched-tag${r.tone ? ` tag-${escapeHTML(r.tone)}` : ''}">${escapeHTML(r.tag)}</span></td>
                            <td>${escapeHTML(r.name)}</td>
                            <td>${r.lines.map(line).join('<br>')}</td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            </div>
        </div>
        <div class="enroll-sched-grid">${s.boxes.map(b => `
            <div class="enroll-sched-box">
                <h4 class="enroll-sched-section-title">${escapeHTML(b.title)}</h4>
                <ul class="enroll-sched-list">${b.items.map(([k, v]) => `<li><b>${escapeHTML(k)}：</b>${escapeHTML(v)}</li>`).join('')}</ul>
            </div>`).join('')}
        </div>`;
}

function openEnrollScheduleModal() {
    renderEnrollSchedule();
    ModalManager.open('enrollScheduleModal');
}

function closeEnrollScheduleModal(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) {
        return;
    }
    ModalManager.close('enrollScheduleModal');
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-enroll-semester]').forEach(el => { el.textContent = ENROLL_SCHEDULE.semester; });
    TimeFlowStore.on('change', renderEnrollCountdown);
    // 等 app.js 讀完存檔、完成初次繪製
    setTimeout(renderEnrollCountdown, 0);
    const refresh = () => { if (document.visibilityState === 'visible') renderEnrollCountdown(); };
    setInterval(refresh, 60 * 1000);
    document.addEventListener('visibilitychange', refresh);
});

// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('enrollSchedule', {
    getEnrollCountdown, renderEnrollCountdown, openEnrollScheduleModal, closeEnrollScheduleModal
});
})();
