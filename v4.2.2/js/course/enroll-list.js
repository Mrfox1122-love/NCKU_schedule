// ============================================================
// 🧾 TimeFlow v4.2.2 — 選課清單 (enroll-list.js)
// ------------------------------------------------------------
// 把目前學期已排的課與候選課整理成一張表：系號-序號、課名、時段、限修提醒，
// 選課當天對著清單操作，也可以複製序號或整份清單。
// ============================================================

(function () {
const LIST_DONE_STATUS = new Set(['已取得', '未取得', '已抵免']);

/** 只有課號、還沒選班別的課（例如從必修清單一鍵排入）：本學期剛好只開一班時直接對到那一班 */
function findCurrentSection(course) {
    const stored = course.catalogId ? findCatalogCourse(course.catalogId) : null;
    if (stored && !stored.isHistory) return { record: stored, sections: 1 };
    const code = String(course.code || '').trim().toUpperCase();
    if (!code) return { record: null, sections: 0 };
    const sections = getCourseCatalog().filter(c => String(c.code || '').toUpperCase() === code);
    return { record: sections.length === 1 ? sections[0] : null, sections: sections.length };
}

function buildEnrollRow(course, ctx) {
    const { record, sections } = findCurrentSection(course);
    const deptSeq = record ? (record.deptSeq || '') : '';
    let missing = '';
    if (!deptSeq) {
        if (sections > 1) missing = `有 ${sections} 個班別，還沒選`;
        else missing = course.catalogId || course.code ? '本學期查無開課' : '手動新增，沒有序號';
    }
    return {
        name: course.name, credits: course.credits, teacher: course.teacher || (record && record.teacher) || '',
        slots: course.slots || [], tentative: !!course.isTentative, deptSeq, missing,
        eligibility: record ? checkEligibility(record, ctx) : null
    };
}

/** 目前學期的選課清單；已結算、抵免的課不用再選，不列入 */
function buildEnrollList(sem = appData.currentSemester, data = appData) {
    const norm = s => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    const label = window.COURSE_CATALOG_META ? window.COURSE_CATALOG_META.semester : '';
    const acad = semesterToAcademic(sem, getEntryAcademicYear());
    const ctx = getEligibilityContext();
    const bySeq = (a, b) => (a.deptSeq ? 0 : 1) - (b.deptSeq ? 0 : 1) || a.deptSeq.localeCompare(b.deptSeq, 'en', { numeric: true });

    const planned = ((data.semesters && data.semesters[sem]) || []).filter(c => !LIST_DONE_STATUS.has(c.status));
    const isPlanned = w => planned.some(c => (w.catalogId && c.catalogId === w.catalogId)
        || (w.code && norm(c.code) === norm(w.code) && norm(c.name) === norm(w.name)));
    const wishes = (data.wishlist || []).filter(w => (!w.semester || w.semester === sem) && !isPlanned(w));
    return {
        sem, label,
        // 清單的序號只屬於 label 這個學期；規劃的是別的學期時要提醒
        otherSemester: acad && label && acad.label !== label ? acad.label : '',
        planned: planned.map(c => buildEnrollRow(c, ctx)).sort(bySeq),
        wishes: wishes.map(c => buildEnrollRow(c, ctx)).sort(bySeq)
    };
}

function rowSlotText(row) {
    return row.slots.filter(s => (s.periods || []).length)
        .map(s => `${dayNames[s.day] || s.day} ${s.periods.length > 1 ? `${s.periods[0]}-${s.periods[s.periods.length - 1]}` : s.periods[0]}`)
        .join('、') || '無固定時段';
}

function rowWarnings(row) {
    const list = [];
    if (row.eligibility && row.eligibility.status !== 'ok') {
        list.push(`${row.eligibility.status === 'blocked' ? '可能不能選' : '限修待確認'}：${row.eligibility.reasons.join('；')}`);
    }
    if (row.eligibility && row.eligibility.firstStageClosed) list.push('第一階段不受理選課');
    return list;
}

function enrollListText(list) {
    const section = (title, rows) => rows.length ? [
        '', `【${title}】`,
        ...rows.map(r => [r.deptSeq || `（${r.missing}）`, r.name + (r.tentative ? '（暫定）' : ''), rowSlotText(r), `${r.credits} 學分`, ...rowWarnings(r).map(w => `※${w}`)].join('｜'))
    ] : [];
    return [`${list.sem} 選課清單（序號為 ${list.label}）`, ...section('已排課程', list.planned), ...section('候選課', list.wishes)].join('\n');
}

// ── 畫面 ──

let enrollList = null;

function openEnrollList() {
    enrollList = null;
    const body = document.getElementById('enrollListBody');
    if (body) body.innerHTML = '<div class="master-muted">課程資料載入中…</div>';
    ModalManager.open('enrollListModal');
    loadCourseCatalog().then(renderEnrollList).catch(() => {
        if (body) body.innerHTML = '<div class="master-callout warning">課程資料載入失敗，請檢查網路後重試。</div>';
    });
}

function closeEnrollList(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
    ModalManager.close('enrollListModal');
}

function enrollRowHTML(row) {
    const el = row.eligibility;
    const reasons = el && el.status !== 'ok' ? el.reasons.join('；') : '';
    return `
        <li class="tf-enroll-row">
            ${row.deptSeq
                ? `<button type="button" class="tf-enroll-seq" data-seq="${escapeHTML(row.deptSeq)}" data-onclick="copyEnrollSeq(this.dataset.seq)" title="複製 ${escapeHTML(row.deptSeq)}">${escapeHTML(row.deptSeq)}</button>`
                : `<span class="tf-enroll-seq is-missing">${escapeHTML(row.missing)}</span>`}
            <div class="tf-enroll-main">
                <b>${escapeHTML(row.name)}${row.tentative ? '（暫定）' : ''}</b>
                <span class="master-muted">${escapeHTML([rowSlotText(row), `${row.credits} 學分`, row.teacher].filter(Boolean).join(' · '))}</span>
                ${rowWarnings(row).length ? `<div class="compare-row-flags">${eligibilityBadgeHTML(el)}${el.firstStageClosed ? '<span class="tf-badge tf-badge-warning">第一階段不受理</span>' : ''}</div>` : ''}
                ${reasons ? `<span class="master-muted">${escapeHTML(reasons)}</span>` : ''}
            </div>
        </li>`;
}

function renderEnrollList() {
    const body = document.getElementById('enrollListBody');
    if (!body) return;
    const list = enrollList = buildEnrollList();
    const title = document.getElementById('enrollListTitle');
    if (title) title.textContent = `選課清單 · ${list.sem}`;

    const section = (name, kind, rows) => rows.length ? `
        <section class="tf-enroll-section">
            <div class="tf-enroll-head">
                <h4>${name}<span class="master-muted">${rows.length} 門</span></h4>
                ${rows.some(r => r.deptSeq) ? `<button type="button" class="tf-btn tf-btn-sm tf-btn-secondary" data-onclick="copyEnrollList('${kind}')">複製序號</button>` : ''}
            </div>
            <ul class="tf-enroll-list">${rows.map(enrollRowHTML).join('')}</ul>
        </section>` : '';
    const isEmpty = !list.planned.length && !list.wishes.length;
    body.innerHTML = `
        ${list.otherSemester ? `<div class="master-callout warning">${escapeHTML(list.sem)}是 ${escapeHTML(list.otherSemester)}，但目前的開課資料是 ${escapeHTML(list.label)}。序號每學期都會變，這份清單只能參考。</div>` : ''}
        ${isEmpty ? `<div class="master-muted">${escapeHTML(list.sem)}還沒有要選的課。先到「找課」加入候選或排入課表。</div>` : ''}
        ${section('已排課程', 'planned', list.planned)}
        ${section('候選課', 'wishes', list.wishes)}`;
    const copyBtn = document.getElementById('btnCopyEnrollList');
    if (copyBtn) copyBtn.disabled = isEmpty;
}

async function copyText(text, message) {
    try {
        await navigator.clipboard.writeText(text);
        showToast(message, { type: 'success' });
    } catch (e) {
        showToast('瀏覽器不允許自動複製，請手動選取清單文字。', { type: 'warning' });
    }
}

function copyEnrollSeq(seq) {
    return copyText(seq, `已複製 ${seq}`);
}

/** kind：planned／wishes 只複製該區的序號（一行一個），all 複製整份清單 */
function copyEnrollList(kind) {
    if (!enrollList) return;
    if (kind === 'all') return copyText(enrollListText(enrollList), '已複製整份選課清單');
    const seqs = (kind === 'wishes' ? enrollList.wishes : enrollList.planned).map(r => r.deptSeq).filter(Boolean);
    return copyText(seqs.join('\n'), `已複製 ${seqs.length} 個序號`);
}

// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('enrollList', {
    buildEnrollList, enrollListText, openEnrollList, closeEnrollList, copyEnrollSeq, copyEnrollList
});
})();
