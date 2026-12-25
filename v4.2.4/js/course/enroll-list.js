// ============================================================
// 🧾 TimeFlow v4.2.4 — 選課清單 (enroll-list.js)
// ------------------------------------------------------------
// 把目前學期已排的課與候選課整理成一張表：系號-序號、課名、時段、限修提醒，
// 選課當天對著清單操作，也可以複製序號或整份清單。
// ============================================================

(function () {
const LIST_DONE_STATUS = new Set(['已取得', '未取得', '已抵免']);
const RESULT_LABELS = { pending: '待確認', selected: '已選上', rejected: '未選上' };
const normalizeSubject = value => String(value || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

/**
 * 網路選課每學期限修科數（體育、國文、英文模組、二外各 1 科，國防 2 科），規則在 enroll-schedule-data.js。
 * 依系號-序號判斷，體育校隊（A2-500 起）、華語中心的國文（AH）等不在限制內；沒有序號時才看類別。
 */
function enrollLimitOf(course) {
    // 課號開頭就是開課單位；只有校課程（A 開頭）才需要查開課資料
    const seq = course.deptSeq || (/^A\d/i.test(course.code || '') && findCurrentSection(course).record?.deptSeq) || '';
    const [, unit, no] = /^([A-Z]\w)-(\d+)/.exec(seq) || [];
    const limit = ENROLL_SCHEDULE.limits.find(l => unit
        ? l.unit === unit && Number(no) >= l.from && Number(no) <= l.to
        : l.types.includes(course.type) || (l.key === 'pe' && normalizeSubject(course.name) === '體育'));
    return limit && !(limit.bachelorOnly && isMasterMode(appData)) ? limit : null;
}

/** 兩門課屬於同一個限 1 科的類別時，回傳該限制 */
function sharedSingleLimit(a, b) {
    const limit = enrollLimitOf(a);
    return limit && limit.max === 1 && enrollLimitOf(b) === limit ? limit : null;
}

function sameEnrollSubject(a, b) {
    return !!((a.code && normalizeSubject(a.code) === normalizeSubject(b.code))
        || (a.name && normalizeSubject(a.name) === normalizeSubject(b.name))
        || sharedSingleLimit(a, b));
}

/** 只有課號、還沒選班別的課（例如從必修清單一鍵排入）：本學期剛好只開一班時直接對到那一班 */
function findCurrentSection(course) {
    const stored = course.catalogId ? findCatalogCourse(course.catalogId) : null;
    if (stored && !stored.isHistory) return { record: stored, sections: 1 };
    const code = String(course.code || '').trim().toUpperCase();
    if (!code) return { record: null, sections: 0 };
    const sections = getCourseCatalog().filter(c => String(c.code || '').toUpperCase() === code);
    return { record: sections.length === 1 ? sections[0] : null, sections: sections.length };
}

function enrollResultKey(course, kind, record = findCurrentSection(course).record) {
    const catalogId = course.catalogId || (record && record.id);
    return catalogId ? `catalog:${catalogId}` : `${kind}:${course.id}`;
}

function buildEnrollRow(course, ctx, kind, results) {
    const { record, sections } = findCurrentSection(course);
    const deptSeq = record ? (record.deptSeq || '') : '';
    let missing = '';
    if (!deptSeq) {
        if (sections > 1) missing = `有 ${sections} 個班別，還沒選`;
        else missing = course.catalogId || course.code ? '本學期查無開課' : '手動新增，沒有序號';
    }
    const key = enrollResultKey(course, kind, record);
    return {
        course, key, result: results[key] || 'pending',
        name: course.name, credits: course.credits, teacher: course.teacher || (record && record.teacher) || '',
        slots: course.slots || [], tentative: !!course.isTentative, deptSeq, missing,
        eligibility: record ? checkEligibility(record, ctx) : null
    };
}

/** 目前學期的選課清單；已結算、抵免的課不用再選，不列入 */
function buildEnrollList(sem = appData.currentSemester, data = appData) {
    const label = window.COURSE_CATALOG_META ? window.COURSE_CATALOG_META.semester : '';
    const acad = semesterToAcademic(sem, getEntryAcademicYear());
    const ctx = getEligibilityContext();
    const bySeq = (a, b) => (a.deptSeq ? 0 : 1) - (b.deptSeq ? 0 : 1) || a.deptSeq.localeCompare(b.deptSeq, 'en', { numeric: true });

    const results = data.enrollPlans?.[sem]?.results || {};
    const planned = ((data.semesters && data.semesters[sem]) || [])
        .filter(c => !LIST_DONE_STATUS.has(c.status) && c.score == null)
        .map(c => buildEnrollRow(c, ctx, 'p', results)).sort(bySeq);
    const plannedKeys = new Set(planned.map(r => r.key));
    const wishes = (data.wishlist || []).filter(w => !w.semester || w.semester === sem)
        .map(c => buildEnrollRow(c, ctx, 'w', results))
        .filter(r => !plannedKeys.has(r.key) && (r.key.startsWith('catalog:') || !planned.some(p => p.key.startsWith('p:')
            && r.course.code && normalizeSubject(r.course.code) === normalizeSubject(p.course.code)
            && normalizeSubject(r.name) === normalizeSubject(p.name))))
        .sort(bySeq);
    return {
        sem, label,
        // 清單的序號只屬於 label 這個學期；規劃的是別的學期時要提醒
        otherSemester: acad && label && acad.label !== label ? acad.label : '',
        planned, wishes
    };
}

/** 用實際選課結果當底，保留個人行程與已結算課；其餘班別交由原有志願組計算。 */
function getEnrollReconciliation(sem = appData.currentSemester) {
    const list = buildEnrollList(sem);
    const selected = [...new Map([...list.planned, ...list.wishes]
        .filter(row => row.result === 'selected').map(row => [row.key, row])).values()];
    const confirmed = selected.map(row => row.course);
    const recorded = (appData.semesters[sem] || []).filter(c => LIST_DONE_STATUS.has(c.status) || c.score != null);
    const fixed = [...recorded, ...confirmed].concat(getPersonalEvents(sem));
    const results = appData.enrollPlans?.[sem]?.results || {};
    const locked = [...recorded, ...confirmed];
    const pending = list.planned.filter(row => row.result === 'pending' && !row.tentative
        && !locked.some(c => sameEnrollSubject(c, row.course))).map(row => row.course);
    // 限 2 科以上的類別（國防）：已確認的科數到上限後，其他課也不用再選
    const isFull = course => {
        const limit = enrollLimitOf(course);
        return limit && locked.filter(c => enrollLimitOf(c) === limit).length >= limit.max;
    };
    const fulfilled = new Set();
    const rejected = new Set();
    for (const w of (appData.wishlist || []).filter(w => !w.semester || w.semester === sem)) {
        const result = results[enrollResultKey(w, 'w')];
        if (result === 'selected' || locked.some(c => sameEnrollSubject(c, w)) || isFull(w)) fulfilled.add(String(w.id));
        if (result === 'rejected') rejected.add(String(w.id));
    }
    // 沒有 catalogId 的課，志願組記的是課表上的 id，兩種寫法都要對得到
    const confirmedKeys = new Set(selected.flatMap(row => [row.key, `p:${row.course.id}`]));
    return { fixed, fulfilled, rejected, pending, confirmedKeys };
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
let reconciling = false;

function openEnrollList() {
    enrollList = null;
    reconciling = false;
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
                ${reconciling ? `<select class="modern-select tf-enroll-result" aria-label="${escapeHTML(row.name)}${row.deptSeq ? ` ${escapeHTML(row.deptSeq)}` : ''}的選課結果" data-key="${escapeHTML(row.key)}" data-onchange="setEnrollResult(this.dataset.key, this.value)">
                    ${Object.entries(RESULT_LABELS).map(([key, label]) => `<option value="${key}" ${key === row.result ? 'selected' : ''}>${label}</option>`).join('')}
                </select>` : ''}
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
        ${!isEmpty ? `<div class="tf-enroll-reconcile">
            <button type="button" class="tf-btn tf-btn-sm tf-btn-secondary" id="btnEnrollReconcile" aria-pressed="${reconciling}" data-onclick="toggleEnrollReconciliation()">${reconciling ? '返回選課清單' : '對帳選課結果'}</button>
            ${reconciling ? `<div class="master-muted">依學校公布的結果標記。按「更新課表」會排入已選上的班，並把課表上的落選課移回候選。</div>
                <div id="enrollResultSummary" aria-live="polite"></div>
                <div class="tf-enroll-result-actions">
                    <button type="button" class="tf-btn tf-btn-sm tf-btn-secondary" id="btnMarkPlannedSelected" data-onclick="markPlannedSelected()">確認其餘已排課程</button>
                    <button type="button" class="tf-btn tf-btn-sm tf-btn-primary" id="btnApplyEnrollResults" data-onclick="applyEnrollResults()">更新課表</button>
                    <button type="button" class="tf-btn tf-btn-sm tf-btn-secondary" id="btnSimulateEnrollResults" data-onclick="openEnrollSim(true)">重算備案</button>
                </div>` : ''}
        </div>` : ''}
        ${section('已排課程', 'planned', list.planned)}
        ${section('候選課', 'wishes', list.wishes)}`;
    const copyBtn = document.getElementById('btnCopyEnrollList');
    if (copyBtn) copyBtn.disabled = isEmpty;
    if (reconciling && !isEmpty) renderEnrollResultSummary(list);
}

function toggleEnrollReconciliation() {
    reconciling = !reconciling;
    renderEnrollList();
    document.getElementById('btnEnrollReconcile')?.focus();
}

function renderEnrollResultSummary(list) {
    const rows = [...list.planned, ...list.wishes];
    const selected = [...new Map(rows.filter(r => r.result === 'selected').map(r => [r.key, r])).values()];
    const credits = courses => Number(courses.reduce((sum, r) => sum + (Number(r.credits) || 0), 0).toFixed(4));
    const planned = credits(list.planned.filter(r => !r.tentative));
    const confirmed = credits(selected);
    const diff = Number((confirmed - planned).toFixed(4));
    document.getElementById('enrollResultSummary').textContent = `已選上 ${selected.length} 門、${confirmed} 學分 · 原課表 ${planned} 學分 · 差 ${diff > 0 ? '+' : ''}${diff} 學分`;
    document.getElementById('btnApplyEnrollResults').disabled = !list.planned.some(r => r.result === 'rejected' || (r.result === 'selected' && r.tentative))
        && !list.wishes.some(r => r.result === 'selected');
    document.getElementById('btnSimulateEnrollResults').disabled = !rows.some(r => r.result !== 'pending');
    const bulk = document.getElementById('btnMarkPlannedSelected');
    if (bulk) bulk.disabled = !list.planned.some(row => !row.tentative && row.result === 'pending');
}

/** 限 1 科的類別選上一門後，同類別其他課改為未選上；keep 內的類別不動。回傳各類別一併改動的門數 */
function rejectRivals(changes, keep = new Set()) {
    const rows = [...enrollList.planned, ...enrollList.wishes].map(row => ({ row, limit: enrollLimitOf(row.course) }));
    const moved = new Map();
    for (const picked of rows.filter(r => changes[r.row.key] === 'selected' && r.limit?.max === 1 && !keep.has(r.limit))) {
        for (const { row, limit } of rows) {
            if (limit !== picked.limit || changes[row.key] || row.result === 'rejected') continue;
            changes[row.key] = 'rejected';
            moved.set(limit, (moved.get(limit) || 0) + 1);
        }
    }
    return moved;
}

function setEnrollResult(key, result) {
    if (!enrollList) return;
    const rows = [...enrollList.planned, ...enrollList.wishes];
    const target = rows.find(row => row.key === key);
    if (!target) return;
    const changes = { [key]: result };
    const keep = new Set();
    const limit = result === 'selected' ? enrollLimitOf(target.course) : null;
    if (limit?.max === 1 && !limit.strict) {
        const other = rows.find(row => row.key !== key && row.result === 'selected' && enrollLimitOf(row.course) === limit);
        if (other && confirm(`「${other.name}」已標記選上，但網路選課的${limit.label}每學期限 1 科。\n\n其中一門是加簽上的：按「確定」兩門都保留。\n只選上「${target.name}」：按「取消」。`)) keep.add(limit);
    }
    const moved = rejectRivals(changes, keep);
    if (!saveEnrollResults(changes) || !moved.size) return;
    renderEnrollList();
    [...document.querySelectorAll('.tf-enroll-result')].find(el => el.dataset.key === key)?.focus();
    const [[movedLimit, count]] = moved;
    showToast(`${movedLimit.label}每學期限 1 科，其他 ${count} 門已標為「未選上」。`);
}

function markPlannedSelected() {
    if (!enrollList) return;
    const pending = enrollList.planned.filter(row => !row.tentative && row.result === 'pending');
    const taken = [...enrollList.planned, ...enrollList.wishes].filter(row => row.result === 'selected');
    // 同類別限 1 科卻有好幾門時，無法判斷選上哪一門，留給使用者自己標記
    const unclear = pending.filter(row => [...pending, ...taken].some(other => other.key !== row.key && sharedSingleLimit(row.course, other.course)));
    const targets = pending.filter(row => !unclear.includes(row));
    const labels = [...new Set(unclear.map(row => enrollLimitOf(row.course).label))].join('、');
    const note = `${labels}每學期限 1 科，請自行標記選上的那一門。`;
    if (!targets.length) {
        if (unclear.length) showToast(note);
        return;
    }
    if (!confirm(`將其餘 ${targets.length} 門待確認的已排課程標記為「已選上」？${unclear.length ? `\n${note}` : ''}`)) return;
    const changes = Object.fromEntries(targets.map(row => [row.key, 'selected']));
    rejectRivals(changes);
    if (saveEnrollResults(changes)) {
        renderEnrollList();
        document.getElementById('btnEnrollReconcile')?.focus();
    }
}

/** changes：{ 課程 key: pending／selected／rejected } */
function saveEnrollResults(changes) {
    const sem = appData.currentSemester;
    if (!Object.values(changes).every(result => Object.hasOwn(RESULT_LABELS, result)) || enrollList?.sem !== sem) return;
    const rows = [...enrollList.planned, ...enrollList.wishes];
    const targets = rows.filter(row => Object.hasOwn(changes, row.key));
    if (!targets.length) return;
    const plans = (appData.enrollPlans ||= {});
    const plan = (plans[sem] ||= { groups: [] });
    const previous = plan.results;
    // 已移除的課程無法再標記；在寫入時順便清掉失效的舊結果。
    const results = Object.fromEntries(rows.filter(row => previous?.[row.key]).map(row => [row.key, previous[row.key]]));
    for (const row of targets) {
        if (changes[row.key] === 'pending') delete results[row.key];
        else results[row.key] = changes[row.key];
    }
    plan.results = results;
    if (!TimeFlowStore.save()) {
        if (previous) plan.results = previous;
        else delete plan.results;
        renderEnrollList();
        return;
    }
    targets.forEach(row => { row.result = changes[row.key]; });
    renderEnrollResultSummary(enrollList);
    return true;
}

function applyEnrollResults() {
    const list = buildEnrollList();
    const { sem } = list;
    const before = appData.semesters[sem] || [];
    const wishes = appData.wishlist || [];
    const rejected = list.planned.filter(r => r.result === 'rejected');
    const promoted = list.planned.filter(r => r.result === 'selected' && r.tentative);
    const added = list.wishes.filter(r => r.result === 'selected');
    if (!rejected.length && !promoted.length && !added.length) return;

    const rejectedCourses = new Set(rejected.map(row => row.course));
    const promotedCourses = new Set(promoted.map(row => row.course));
    const addedCourses = new Set(added.map(row => row.course));
    const confirmed = new Set(list.planned.filter(r => r.result === 'selected' && !r.tentative).map(r => r.course));
    const after = before.filter(c => !rejectedCourses.has(c)).map(c => {
        if (!promotedCourses.has(c)) return c;
        const entry = { ...c, isTentative: false };
        confirmed.add(entry);
        return entry;
    });
    const remainingWishes = wishes.filter(w => !addedCourses.has(w));
    const plan = appData.enrollPlans[sem];
    const previous = plan.results;
    const results = { ...previous };
    const previousGroups = plan.groups;
    const addedKeys = new Map();
    const usedIds = new Set([...before, ...wishes].map(c => String(c.id)));
    let id = Date.now();
    const nextId = () => {
        while (usedIds.has(String(id))) id++;
        return id++;
    };
    const moveResult = (row, key) => {
        if (row.key === key) return;
        delete results[row.key];
        results[key] = row.result;
    };
    for (const row of added) {
        const { semester, mustTake, ...course } = row.course;
        const entry = { ...course, id: nextId(), status: '修讀中', score: null, passed: true, isTentative: false };
        after.push(entry);
        confirmed.add(entry);
        const key = enrollResultKey(entry, 'p');
        moveResult(row, key);
        addedKeys.set(String(row.course.id), key);
    }
    for (const row of rejected) {
        const existing = remainingWishes.find(w => (!w.semester || w.semester === sem) && enrollResultKey(w, 'w') === row.key);
        if (existing) continue;
        const entry = { ...row.course, id: nextId(), semester: sem, isTentative: false };
        remainingWishes.push(entry);
        moveResult(row, enrollResultKey(entry, 'w'));
    }

    // 其他未確認的班別仍留在課表。遇到同課不同班時，請使用者明確標記原班的結果。
    const changed = after.filter(c => !before.includes(c));
    // 學校確認兩門都選上、課號也不同時，只是課名相同，或其中一門是加簽上的；體育例外，每學期只會有一門。
    const bothConfirmed = (a, b) => confirmed.has(a) && confirmed.has(b) && a.code && b.code
        && normalizeSubject(a.code) !== normalizeSubject(b.code) && !sharedSingleLimit(a, b)?.strict;
    const findDuplicate = c => after.find(other => other !== c && !other.isTentative && sameEnrollSubject(c, other) && !bothConfirmed(c, other));
    const duplicate = changed.find(findDuplicate);
    const shared = duplicate && sharedSingleLimit(duplicate, findDuplicate(duplicate));
    if (shared) {
        return alert(`${shared.label}每學期限 1 科，但課表會同時有「${duplicate.name}」和「${findDuplicate(duplicate).name}」。請把沒選上的標為「未選上」後再更新。`);
    }
    if (duplicate) return alert(`課表已有「${duplicate.name}」的其他班別。請確認各班的選課結果後再更新。`);
    if (after.length > IMPORT_MAX_COURSES_PER_SEM) return alert('每學期最多 40 門課。');
    if (remainingWishes.length > IMPORT_MAX_WISHLIST) return alert('候選課已達 60 門上限，請先移除不需要的候選課。');

    const summary = [`確定更新「${sem}」的課表？`];
    if (added.length || promoted.length) summary.push('確認排入：' + [...added, ...promoted].map(r => r.name).join('、'));
    if (rejected.length) summary.push('移回候選：' + rejected.map(r => r.name).join('、'));
    if (!confirm(summary.join('\n'))) return;

    const groups = previousGroups.map(group => {
        const selections = group.options.map(option => addedKeys.get(String(option))).filter(Boolean);
        if (!selections.length) return group;
        return {
            ...group, options: group.options.filter(option => !addedKeys.has(String(option))),
            selections: [...new Set([...selections, ...(group.selections || [])])].slice(0, ENROLL_MAX_OPTIONS)
        };
    });

    appData.semesters[sem] = after;
    appData.wishlist = remainingWishes;
    plan.results = results;
    plan.groups = groups;
    if (!TimeFlowStore.save()) {
        appData.semesters[sem] = before;
        appData.wishlist = wishes;
        plan.results = previous;
        plan.groups = previousGroups;
        return;
    }
    if (rejected.length) TimeFlowStore.emit('courses-removed');
    TimeFlowStore.refresh();
    renderEnrollList();
    document.getElementById('btnEnrollReconcile')?.focus();
    const snapshot = JSON.stringify([after, remainingWishes, results, groups]);
    showToast(`已更新「${sem}」課表`, {
        actionLabel: '復原', duration: 10000,
        onAction: () => {
            if (appData.semesters[sem] !== after || appData.wishlist !== remainingWishes || plan.results !== results || plan.groups !== groups
                || JSON.stringify([after, remainingWishes, results, groups]) !== snapshot) {
                return showToast('課表、候選課或選課結果已變動，無法直接復原。');
            }
            appData.semesters[sem] = before;
            appData.wishlist = wishes;
            plan.results = previous;
            plan.groups = previousGroups;
            if (!TimeFlowStore.save()) {
                appData.semesters[sem] = after;
                appData.wishlist = remainingWishes;
                plan.results = results;
                plan.groups = groups;
                return;
            }
            TimeFlowStore.emit('courses-removed');
            TimeFlowStore.refresh();
            if (appData.currentSemester === sem) renderEnrollList();
        }
    });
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
    buildEnrollList, enrollListText, openEnrollList, closeEnrollList, copyEnrollSeq, copyEnrollList,
    enrollLimitOf, sharedSingleLimit, getEnrollReconciliation, toggleEnrollReconciliation, setEnrollResult, markPlannedSelected, applyEnrollResults
});
})();
