// 各學期的方案和行程獨立保存。正式課表只在確認套用時更動。
(function () {
const keys = ['A', 'B', 'C'];
const current = () => appData.semesters[appData.currentSemester] || [];
const data = () => appData.planner?.[appData.currentSemester] || { plans: {}, events: [] };
const wishes = () => (appData.wishlist || []).filter(c => !c.semester || c.semester === appData.currentSemester);
const locked = c => !c.isTentative && (c.score != null || ['已抵免', '已取得', '未取得'].includes(c.status));
const clone = value => JSON.parse(JSON.stringify(value));
const esc = escapeHTML;

function getPersonalEvents(sem = appData.currentSemester) {
    return (appData.planner?.[sem]?.events || []).map((e, index) => ({
        id: 'event-' + index, isPersonal: true, eventIndex: index, type: '個人行程',
        name: e.name, credits: 0, color: 'var(--tf-status-success-light)', frequency: e.frequency,
        slots: [{ day: e.day, periods: periodOrder.slice(periodOrder.indexOf(e.start), periodOrder.indexOf(e.end) + 1) }]
    }));
}

function bindPersonalEvent(card, event) {
    card.classList.add('tf-personal-event');
    const detail = event.frequency === 'weekly' ? '個人行程' : (event.frequency === 'odd' ? '單週行程' : '雙週行程');
    card.innerHTML = `<strong>${esc(event.name)}</strong><small>${detail}</small>`;
    card.onclick = () => openPlanner('events', event.eventIndex);
    TimeFlowA11y.makeButton(card, '編輯行程：' + event.name);
}

function sameSubject(a, b) {
    const norm = s => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    return !!((a.code && norm(a.code) === norm(b.code)) || (a.name && norm(a.name) === norm(b.name)));
}

// 候選課保留在候選庫，正式排入時要給它獨立的 ID，避免被判斷成編輯同一筆課程。
function mergePlan(saved, official, wishlist = []) {
    const keep = official.filter(locked);
    const drafts = clone(saved.filter(c => !keep.some(k => (k.id != null && k.id === c.id) || sameSubject(k, c))));
    const used = new Set([...keep, ...wishlist].map(c => c.id));
    let id = Date.now();
    for (const c of drafts) {
        if (used.has(c.id)) {
            while (used.has(id)) id++;
            c.id = id++;
        }
        used.add(c.id);
        delete c.semester;
    }
    return [...keep, ...drafts];
}

function planStats(courses) {
    const days = new Map();
    let credits = 0, count = 0, early = 0, gaps = 0;
    for (const c of courses) {
        if (c.isTentative || c.isPersonal) continue;
        count++;
        credits += Number(c.credits) || 0;
        for (const slot of c.slots || []) {
            for (const period of slot.periods || []) {
                const index = periodOrder.indexOf(String(period));
                if (index < 0) continue;
                if (!days.has(slot.day)) days.set(slot.day, new Set());
                days.get(slot.day).add(index);
            }
        }
    }
    for (const periods of days.values()) {
        if (periods.has(0)) early++;
        const end = Math.max(...periods);
        for (let i = Math.min(...periods); i < end; i++) {
            if (!periods.has(i) && periodOrder[i] !== 'N') gaps++;
        }
    }
    return { count, credits, early, gaps, days: days.size };
}

// 逐門分岔，保留多個可行組合。候選很多時限制每輪寬度，避免阻塞瀏覽器。
function suggestSchedules(fixed, candidates, prefs = {}) {
    const limit = 128;
    const blocked = new Set(fixed.flatMap(c => [...EnrollSim.slotKeys(c)]));
    const base = planStats(fixed);
    const room = IMPORT_MAX_COURSES_PER_SEM - fixed.filter(c => !c.isPersonal).length;
    const cap = prefs.cap ?? Infinity;
    const rejected = [];
    let limited = false;
    let pool = [{ added: [], used: blocked, stats: base, penalty: 0 }];
    const compare = (a, b) => b.added.length - a.added.length || a.penalty - b.penalty ||
        b.stats.credits - a.stats.credits;
    for (const item of candidates) {
        const course = { ...item, isTentative: false, status: '修讀中', passed: true, score: null };
        const slots = [...EnrollSim.slotKeys(course)];
        const times = (course.slots || []).flatMap(s => (s.periods || []).map(p => ({ day: Number(s.day), period: String(p) })));
        const reason = room <= 0 ? '課程門數已達上限' : fixed.some(c => !c.isPersonal && sameSubject(c, course)) ? '已排同名或同課號課程'
            : !times.length && !course.isNoSchedule ? '時段待確認'
            : times.some(t => prefs.noEarly && t.period === '1') ? '早八'
            : times.some(t => prefs.lunch && t.period === 'N') ? '午休'
            : times.some(t => t.day === prefs.freeDay) ? '保留日'
            : base.credits + Number(course.credits) > cap ? '超過學分上限'
            : slots.some(k => blocked.has(k)) ? '與' + fixed.filter(c => EnrollSim.coursesConflict(c, course)).map(c => c.name).join('、') + '衝堂'
            : '';
        if (reason) {
            rejected.push({ name: course.name, reason });
            continue;
        }
        const next = pool.slice();
        for (const option of pool) {
            if (option.added.length >= room || option.stats.credits + Number(course.credits) > cap || slots.some(k => option.used.has(k))) continue;
            if (option.added.some(c => sameSubject(c, course))) continue;
            const added = option.added.concat(course);
            const stats = planStats(fixed.concat(added));
            const penalty = (prefs.compact ? stats.gaps : 0) + (prefs.fewerDays ? stats.days * 3 : 0);
            next.push({ added, stats, penalty, used: new Set([...option.used, ...slots]) });
        }
        if (next.length > limit) limited = true;
        pool = next.sort(compare).slice(0, limit);
    }
    return { results: pool.filter(p => p.added.length).slice(0, 3), rejected, limited };
}

const el = id => document.getElementById(id);
const body = () => el('plannerBody');
const frequencyText = c => ({ odd: '單週', even: '雙週', weekly: '每週' })[c.frequency] || '每週';
const courseLine = c => [c.teacher, formatCourseSlots(c), c.frequency && c.frequency !== 'weekly' ? frequencyText(c) : '',
    c.isTentative ? '暫定' : c.credits + ' 學分'].filter(Boolean).map(esc).join(' · ');
const choice = (value, name, selected) => `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(name)}</option>`;
const button = (action, text, value = '', primary = false) =>
    `<button type="button" class="tf-btn tf-btn-sm tf-btn-${primary ? 'primary' : 'secondary'}" data-plan-action="${action}" value="${esc(value)}">${esc(text)}</button>`;
let draft = [], source = '', suggestions = [], editing = -1;
let saveKey, smartPanel;
let preferences = { compact: true, fewerDays: true, noEarly: false, lunch: false, freeDay: 0, cap: null };

function renderPlannerTools() {
    const events = el('planEventsBtn');
    if (!events) return;
    const n = data().events.length;
    events.textContent = n ? '個人行程 · ' + n + ' 項　›' : '＋ 個人行程';
    const total = Object.keys(data().plans).length;
    el('planCompareBtn').textContent = total ? '課表方案 ' + total + '/3' : '課表方案';
}

function openPlanner(tab = 'plans', index = -1) {
    clearWishlistPreview();
    smartPanel = null;
    source = '';
    draft = clone(current());
    saveKey = null;
    el('plannerTitle').textContent = '排課工具 · ' + appData.currentSemester;
    selectTab(tab, index);
    ModalManager.open('plannerModal');
}

function selectTab(tab, index = -1) {
    el('plannerModal').querySelectorAll('[data-planner-tab]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.plannerTab === tab));
    });
    if (tab === 'events') renderEvents(index);
    if (tab === 'smart') renderSmart();
    if (tab === 'plans') renderPlans();
    body().scrollTop = 0;
}

function loadDraft(key) {
    source = key;
    saveKey = key || null;
    draft = key ? mergePlan(data().plans[key], current()) : clone(current());
    renderPlans();
    body().scrollTop = 0;
}

function metrics(courses) {
    const s = planStats(courses);
    return `${s.credits} 學分 · ${s.days} 天有課 · ${s.early} 天早八 · ${s.gaps} 節空堂`;
}

function renderPlans() {
    const plans = data().plans;
    saveKey ||= keys.find(k => !plans[k]) || 'A';
    const rows = ['', ...keys].map(key => {
        const courses = key ? plans[key] && mergePlan(plans[key], current()) : current();
        const name = key ? '方案 ' + key : '目前課表';
        const s = courses && planStats(courses);
        return `<tr class="${source === key ? 'is-selected' : ''}"><th scope="row">${name}</th>
            ${s ? `<td>${s.credits}</td><td>${s.days} 天</td><td>${s.early} 天</td><td>${s.gaps} 節</td>` : '<td colspan="4">尚未儲存</td>'}
            <td>${s ? button('load', '預覽', key) : button('save', '存入', key)}</td></tr>`;
    }).join('');
    const available = wishes().filter(w => !draft.some(c => String(c.id) === String(w.id)));
    body().innerHTML = `
        <table class="tf-plan-table" aria-label="比較本學期課表"><thead><tr>
            <th>方案</th><th>學分</th><th>上課</th><th>早八</th><th>空堂</th><th>操作</th>
        </tr></thead><tbody>${rows}</tbody></table>
        <div class="tf-plan-row"><strong>${source === '' ? '目前課表' : keys.includes(source) ? '方案 ' + source : esc(source)} · 草稿</strong>
            <span class="master-muted">${metrics(draft)}</span></div>
        <div class="tf-plan-row">
            <label>另存為 <select id="savePlanKey" class="modern-select">${keys.map(k => choice(k, '方案 ' + k, k === saveKey)).join('')}</select></label>
            ${button('saveDraft', '儲存草稿')}
            ${button('apply', '套用到本學期', '', true)}
            ${keys.includes(source) ? button('removePlan', '刪除方案', source) : ''}
        </div>
        <div class="tf-plan-note">${planWarning(draft)}僅套用後才會變更正式課表。已結算、抵免課與個人行程由各方案共用。</div>
        ${draft.length || getPersonalEvents().length ? renderCompareGrid(getPersonalEvents(), draft) : ''}
        <div class="tf-plan-row"><strong>調整草稿</strong><span class="master-muted">空堂不含午休，暫定課不計入統計</span></div>
        <div class="tf-plan-items">${draft.map((c, i) => planItem(c, locked(c) ? '保留' : button('drop', '移出', i))).join('') || '<span class="master-muted">可從下方候選課加入，或先到「找課」收藏課程。</span>'}</div>
        ${available.length ? `<strong>從候選課加入</strong><div class="tf-plan-items">${available.map(c => planItem(c, button('pick', '加入', c.id))).join('')}</div>` : ''}`;
    el('savePlanKey').onchange = e => { saveKey = e.target.value; };
}

function planItem(c, control) {
    return `<div><span><b>${esc(c.name)}</b><small>${courseLine(c)}</small></span>${control}</div>`;
}

function planWarning(courses) {
    const result = ConflictEngine.detect([...courses, ...getPersonalEvents()], 'semester');
    const warnings = result.allConflicts.map(x => x.courses.map(c => c.name).join('、'));
    return warnings.length ? `<div class="tf-plan-warning">時段重疊：${esc([...new Set(warnings)].join('；'))}</div>` : '';
}

function updateData(next) {
    const sem = appData.currentSemester;
    appData.planner ||= {};
    const before = appData.planner[sem];
    appData.planner[sem] = next;
    if (!TimeFlowStore.save()) {
        if (before) appData.planner[sem] = before;
        else delete appData.planner[sem];
        return false;
    }
    TimeFlowStore.refresh();
    return true;
}

function savePlan(key) {
    const next = clone(data());
    if (draft.length > IMPORT_MAX_COURSES_PER_SEM) return alert('每個方案最多 40 門課。');
    if (next.plans[key] && !confirm('覆蓋方案 ' + key + ' 的原有內容？')) return;
    next.plans[key] = clone(draft.filter(c => !locked(c)));
    if (updateData(next)) {
        loadDraft(key);
        showToast('已儲存方案 ' + key, { type: 'success' });
    }
}

function applyPlan() {
    const sem = appData.currentSemester;
    const before = current();
    const after = mergePlan(draft.filter(c => !locked(c)), before, appData.wishlist || []);
    if (after.length > IMPORT_MAX_COURSES_PER_SEM) return alert('每學期最多 40 門課。');
    const removed = before.filter(c => !after.some(a => a.id === c.id));
    const added = after.filter(c => !before.some(a => a.id === c.id));
    const note = planWarning(after) ? '此方案有時段重疊。\n' : '';
    const summary = [note + '確定以草稿取代「' + sem + '」的課表？', metrics(after)];
    if (added.length) summary.push('新增：' + added.map(c => c.name).join('、'));
    if (removed.length) summary.push('移出：' + removed.map(c => c.name).join('、'));
    if (!confirm(summary.join('\n'))) return;
    appData.semesters[sem] = after;
    if (!TimeFlowStore.save()) {
        appData.semesters[sem] = before;
        return;
    }
    TimeFlowStore.emit('courses-removed');
    TimeFlowStore.refresh();
    ModalManager.close('plannerModal');
    const snapshot = JSON.stringify(after);
    showToast('已套用至「' + sem + '」', {
        actionLabel: '復原', duration: 10000,
        onAction: () => {
            if (appData.semesters[sem] !== after || JSON.stringify(after) !== snapshot) {
                return showToast('課表已變動，為避免覆蓋新修改，無法直接復原。');
            }
            appData.semesters[sem] = before;
            TimeFlowStore.emit('courses-removed');
            TimeFlowStore.commit();
        }
    });
}

function renderSmart() {
    // 查看建議後切回來時保留勾選項目與計算結果，修改行程會使建議失效。
    if (smartPanel) {
        body().replaceChildren(smartPanel);
        return;
    }
    smartPanel = document.createElement('div');
    smartPanel.className = 'tf-plan-form';
    body().replaceChildren(smartPanel);
    const candidates = wishes();
    const pref = preferences;
    const checks = [['noEarly', '避開早八'], ['lunch', '保留午休'], ['compact', '減少空堂'], ['fewerDays', '集中上課日']];
    const weekdays = dayNames.slice(1).map((day, i) => choice(i + 1, '週' + day, i + 1 === pref.freeDay)).join('');
    smartPanel.innerHTML = `<div class="tf-plan-note">保留已排課程，新增的課會避開個人行程與已排時段。優先排進最多門課，再依偏好排序。同名或同課號只選一班。</div>
        <form id="smartForm" class="tf-plan-form">
            <div class="tf-plan-row">
                <label>總學分上限 <input class="modern-input" type="number" name="cap" min="0" step="0.5" placeholder="不限" value="${pref.cap ?? ''}"></label>
                <label>不加課日 <select class="modern-select" name="freeDay"><option value="0">不限</option>${weekdays}</select></label>
            </div>
            <div class="tf-plan-checks">${checks.map(([key, label]) => `<label><input name="${key}" type="checkbox" ${pref[key] ? 'checked' : ''}> ${label}</label>`).join('')}</div>
            <details class="tf-plan-candidates"><summary>參與排課的候選課（${candidates.length}）</summary>
                ${candidates.map((c, i) => `<label><input type="checkbox" name="candidate" value="${i}" checked> ${esc(c.name)} · ${courseLine(c)}</label>`).join('')}
            </details>
            ${candidates.length ? '<button class="tf-btn tf-btn-primary" type="submit">產生排課建議</button>' :
                '<div class="tf-plan-note">先到「找課」把想修的課加入候選，再回來試排。</div>' + button('find', '前往找課')}
        </form><div id="smartResults" aria-live="polite"></div>`;
    const form = el('smartForm');
    form.onchange = () => { el('smartResults').replaceChildren(); };
    form.onsubmit = e => {
        e.preventDefault();
        const values = new FormData(form);
        preferences = { freeDay: Number(values.get('freeDay')), cap: values.get('cap') === '' ? null : Number(values.get('cap')) };
        checks.forEach(([key]) => { preferences[key] = values.has(key); });
        const selected = values.getAll('candidate').map(i => candidates[i]);
        const sim = suggestSchedules([...current(), ...getPersonalEvents()], selected, preferences);
        suggestions = sim.results;
        el('smartResults').innerHTML = planWarning(current()) + (suggestions.map(({ added }, i) => `
            <div class="tf-suggestion">
                <div class="tf-plan-row"><strong>建議 ${i + 1} · 新增 ${added.length} 門</strong>${button('review', '預覽與另存', i, i === 0)}</div>
                <div>${metrics(current().concat(added))}</div>
                ${added.map(c => `<small>＋ ${esc(c.name)} · ${courseLine(c)}</small>`).join('')}
            </div>`).join('') || `<div class="tf-plan-note">${selected.length ? '沒有可新增的課程，請調整條件或加入其他候選課。' : '請勾選至少一門候選課。'}</div>`)
            + (sim.rejected.length ? `<details class="tf-plan-candidates" ${suggestions.length ? '' : 'open'}><summary>未納入的課程（${sim.rejected.length}）</summary>
                ${sim.rejected.map(r => `<div>${esc(r.name)} · ${esc(r.reason)}</div>`).join('')}</details>` : '')
            + (sim.limited ? '<small>組合較多，僅比較部分可行方案。</small>' : '');
        el('smartResults').scrollIntoView({ block: 'nearest' });
    };
}

function renderEvents(index = -1) {
    editing = index;
    const hidden = getPersonalEvents().some(c => c.slots.some(s =>
        !getActiveDays().includes(s.day) || s.periods.some(p => !getActiveTimeSlots().some(t => t.period === p))));
    const event = data().events[index] || { day: 1, start: '1', end: '2', frequency: 'weekly' };
    const periods = (selected, end) => timeSlots.map(s => choice(s.period,
        s.period + ' · ' + s.time.split('~')[end ? 1 : 0], s.period === selected)).join('');
    body().innerHTML = `<form id="eventForm" class="tf-plan-form">
        <label>${index < 0 ? '新增行程' : '編輯行程'}
            <input name="name" class="modern-input" maxlength="40" required placeholder="例如：打工、社團練習" value="${esc(event.name)}">
        </label>
        <div class="tf-event-fields">
            <label>星期<select class="modern-select" name="day">${dayNames.slice(1).map((day, i) => choice(i + 1, '週' + day, event.day === i + 1)).join('')}</select></label>
            <label>週期<select class="modern-select" name="frequency">${['weekly','odd','even'].map(f => choice(f, frequencyText({ frequency: f }), event.frequency === f)).join('')}</select></label>
            <label>開始節次<select class="modern-select" name="start">${periods(event.start, false)}</select></label>
            <label>結束節次<select class="modern-select" name="end">${periods(event.end, true)}</select></label>
        </div>
        <div class="tf-plan-note">行程會參與衝堂檢查與排課，不計學分、成績或修課門數。私人行程僅隨完整備份保存，分享課表時不會帶出。</div>
        <div class="tf-plan-row">
            <button class="tf-btn tf-btn-primary" type="submit">${index < 0 ? '加入行程' : '儲存變更'}</button>
            ${index < 0 ? '' : button('cancelEvent', '取消編輯')}
        </div>
    </form>
    <strong>本學期行程 · ${data().events.length}</strong>
    ${hidden ? '<div class="tf-plan-note">部分時段已隱藏。可在課表上方開啟週末、午間或夜間時段。</div>' : ''}
    <div class="tf-plan-items">${getPersonalEvents().map((c, i) => `<div>
        <span><b>${esc(c.name)}</b><small>${frequencyText(c)} · 週${dayNames[c.slots[0].day]} 第 ${esc(c.slots[0].periods.join('、'))} 節</small></span>
        ${button('editEvent', '編輯', i)}${button('deleteEvent', '移除', i)}</div>`).join('')}</div>`;
    const { start, end } = el('eventForm').elements;
    start.onchange = () => {
        if (end.selectedIndex < start.selectedIndex) end.selectedIndex = start.selectedIndex;
    };
    el('eventForm').onsubmit = e => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const event = { name: form.get('name').trim(), day: Number(form.get('day')), frequency: form.get('frequency'),
            start: form.get('start'), end: form.get('end') };
        if (!event.name) return alert('請填寫行程名稱。');
        if (periodOrder.indexOf(event.end) < periodOrder.indexOf(event.start)) return alert('結束節次不可早於開始節次。');
        const next = clone(data());
        if (editing < 0 && next.events.length >= MAX_PERSONAL_EVENTS) return alert('每學期最多 40 項行程。');
        next.events[editing < 0 ? next.events.length : editing] = event;
        if (updateData(next)) {
            smartPanel = null;
            renderEvents();
            showToast('已儲存「' + event.name + '」', { type: 'success' });
        }
    };
}

function handleAction(action, value) {
    switch (action) {
        case 'save': return savePlan(value);
        case 'load': return loadDraft(value);
        case 'saveDraft': return savePlan(el('savePlanKey').value);
        case 'apply': return applyPlan();
        case 'removePlan': {
            if (!confirm('刪除方案 ' + value + '？目前課表不會變動。')) return;
            const next = clone(data());
            delete next.plans[value];
            if (updateData(next)) loadDraft('');
            return;
        }
        case 'drop':
            if (!locked(draft[value])) draft.splice(Number(value), 1);
            return renderPlans();
        case 'pick': {
            const c = wishes().find(w => String(w.id) === value);
            if (!c) return;
            if (draft.some(d => !d.isTentative && sameSubject(c, d))) return alert('草稿已有這門課，請先移出原班別。');
            draft.push({ ...c, status: '修讀中', score: null, isTentative: false, passed: true });
            return renderPlans();
        }
        case 'review':
            saveKey = null;
            source = '智慧建議 ' + (Number(value) + 1);
            draft = clone(current().concat(suggestions[value].added));
            return selectTab('plans');
        case 'editEvent':
            renderEvents(Number(value));
            body().scrollTop = 0;
            return;
        case 'cancelEvent': return renderEvents();
        case 'deleteEvent': {
            const next = clone(data());
            if (!confirm('移除行程「' + next.events[value].name + '」？')) return;
            next.events.splice(Number(value), 1);
            if (updateData(next)) {
                smartPanel = null;
                renderEvents();
            }
            return;
        }
        case 'find':
            ModalManager.close('plannerModal');
            switchView('discover');
    }
}

window.addEventListener('DOMContentLoaded', () => {
    el('planCompareBtn').onclick = () => openPlanner('plans');
    el('planSmartBtn').onclick = () => openPlanner('smart');
    el('planEventsBtn').onclick = () => openPlanner('events');
    const modal = el('plannerModal');
    modal.addEventListener('click', event => {
        if (event.target === modal) return ModalManager.close('plannerModal');
        const control = event.target.closest('button');
        if (!control) return;
        if (control.dataset.plannerTab) selectTab(control.dataset.plannerTab);
        if (control.dataset.planAction) handleAction(control.dataset.planAction, control.value);
    });
});

TimeFlow.expose('planner', {
    getPersonalEvents, bindPersonalEvent, renderPlannerTools, openPlanner,
    planStats, mergePlan, suggestSchedules
});
})();
