// ============================================================
// 🧭 TimeFlow v4.1.4 — 畢業檢核與找課的串接 (planning-assist.js)
// ------------------------------------------------------------
// 1. 找課補足：畢業檢核未達標的項目，一鍵跳到找課並帶入對應篩選
// 2. 排程檢查：掃描尚未修完的課程，檢查開課學期與先修順序
// 大學部與研究所共用。
// ============================================================

// ── 找課補足 ──

(function () {
/**
 * 找課補足：在目前頁面開啟就地找課（quick-find.js），不切換頁面
 * @param {{ type?: string, keyword?: string }} query type 為找課「類別」篩選值，keyword 為搜尋字
 * @param {string} [label] 按鈕文字，作為彈窗標題
 */
function findCoursesFor(query = {}, label = '') {
    if (typeof openQuickFind === 'function') {
        openQuickFind(query, label);
    } else {
        openDiscoverWithQuery(query);
    }
}

/**
 * 跳到找課頁並套用篩選（就地找課的「完整篩選」使用）
 */
function openDiscoverWithQuery(query = {}) {
    // 從課程地圖、先修地圖等彈窗按下時，先關掉彈窗才看得到找課頁
    if (typeof ModalManager !== 'undefined') ModalManager.closeAll();
    if (typeof switchView === 'function') switchView('discover');
    if (typeof loadCourseCatalog !== 'function') return;

    loadCourseCatalog().then(() => {
        const setValue = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.value = value;
        };
        setValue('discoverSearchInput', query.keyword || '');
        setValue('filterDiscoverDept', '');
        ['filterDiscoverGrade', 'filterDiscoverCredits', 'filterDiscoverDay', 'filterDiscoverPeriod', 'filterDiscoverTerm']
            .forEach(id => setValue(id, 'all'));

        const typeSelect = document.getElementById('filterDiscoverType');
        if (typeSelect) {
            // 找課頁的類別選單把國文、英文、體育等合成一項
            const grouped = ['國文', '英文', '體育', '軍訓', '服務學習', '踏溯台南'].includes(query.type) ? '國文/英文/體育/軍訓' : query.type;
            const hasType = grouped && [...typeSelect.options].some(o => o.value === grouped);
            typeSelect.value = hasType ? grouped : 'all';
        }
        ['filterDiscoverNoConflict', 'filterDiscoverEligible'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.checked = false;
        });

        handleDiscoverSearch();
        document.getElementById('view-discover')?.scrollIntoView({ block: 'start' });
    }).catch(() => { /* 載入失敗時找課頁本身會顯示錯誤 */ });
}

/**
 * 「找課補足」按鈕 HTML；查詢條件以 data 屬性傳遞，避免在 onclick 中拼接字串
 */
function findCoursesButtonHTML(query, label = '找課補足') {
    return `<button type="button" class="tf-find-btn" data-find="${escapeHTML(JSON.stringify(query))}" data-label="${escapeHTML(label)}"
        data-onclick="event.stopPropagation(); findCoursesFor(JSON.parse(this.dataset.find), this.dataset.label)">${escapeHTML(label)} ›</button>`;
}

/**
 * 大學部檢核卡片（寫在 index.html 的固定卡片）：未達標時在卡片底部顯示找課按鈕
 */
function setCardFindButton(cardId, query, label) {
    const card = document.getElementById(cardId);
    if (!card) return;
    let slot = card.querySelector('.tf-find-slot');
    if (!slot) {
        slot = document.createElement('div');
        slot.className = 'tf-find-slot';
        card.appendChild(slot);
    }
    const show = !!query && !card.classList.contains('passed-status');
    slot.innerHTML = show ? findCoursesButtonHTML(query, label) : '';
    slot.style.display = show ? '' : 'none';
}

/**
 * 依大學部檢核結果更新各卡片的找課按鈕
 */
function updateBachelorFindButtons(res) {
    if (!res) return;
    const isCCEP = !!res.isInterdisciplinary;
    setCardFindButton('card-req', isCCEP ? null : { type: '系定必修' }, '找系定必修');
    setCardFindButton('card-elec', isCCEP ? null : { type: '選修-本系' }, '找本系選修');

    // 通識：領域通識未達標找通識，融合通識未達標找融通
    const gen = res.generalEducation || {};
    const genQuery = gen.domain && !gen.domain.isPassed ? { type: '通識' }
        : (gen.rong && !gen.rong.isPassed ? { type: '融通' } : null);
    setCardFindButton('card-gen-combined', genQuery, genQuery && genQuery.type === '融通' ? '找融合通識' : '找通識');

    // 依課程類別找（體育課名多半不含「體育」，用關鍵字會找不到）
    setCardFindButton('card-chinese', { type: '國文' }, '找國文');
    setCardFindButton('card-english', { type: '英文' }, '找英文');
    setCardFindButton('card-pe', { type: '體育' }, '找體育');
    setCardFindButton('card-tainan', { type: '踏溯台南' }, '找踏溯台南');
}

// ── 排程檢查 ──

/**
 * 掃描尚未修完（修讀中、暫定）的課程：
 * - 開課學期：歷年只在上（下）學期開，卻排在另一個學期
 * - 先修順序：先修課沒有排在之前的學期
 */
function collectScheduleIssues(data) {
    const order = data.semesterOrder || Object.keys(data.semesters || {});
    const requiredTypes = new Set(['系定必修', '本所必修']);
    const issues = [];

    order.forEach(sem => {
        (data.semesters[sem] || []).forEach(course => {
            if (course.status === '已取得' || course.status === '已抵免') return;
            const base = { semester: sem, name: course.name, required: requiredTypes.has(course.type), tentative: !!course.isTentative };

            const offering = (course.code && typeof checkOfferingForSemester === 'function')
                ? checkOfferingForSemester(course.code, sem) : null;
            if (offering) issues.push({ ...base, kind: '開課學期', text: offering });

            // 使用者關閉了先修順序檢查時，整個略過；已手動忽略的課在 PrerequisiteEngine.check 內就不會回報
            if (window.PrerequisiteEngine && !data.hidePrereqCheck) {
                const result = PrerequisiteEngine.check(course, sem, data.semesters, order);
                if (result.overallStatus === 'blocked') {
                    issues.push({ ...base, kind: '先修順序', text: result.message, key: PrerequisiteEngine.courseKey(course) });
                }
            }
        });
    });

    // 必修排在前面，其次依學期順序
    return issues.sort((a, b) => (b.required - a.required) || (order.indexOf(a.semester) - order.indexOf(b.semester)));
}

// ── 手動忽略先修預警（名稱相近造成誤判時） ──

/** 忽略這門課的先修檢查（之後所有顯示先修狀態的地方都不再報這門課） */
function ignorePrereqCourse(key, name) {
    if (!key) return;
    appData.ignoredPrereqs = normalizeIgnoredPrereqs([...(appData.ignoredPrereqs || []), { key, name }]);
    TimeFlowStore.commit();
    // 沒有主畫面訂閱重繪時（例如單獨測試此模組），直接更新排程檢查面板
    if (!TimeFlowStore.hasListeners('change')) renderScheduleCheck();
}

function ignorePrereqFromButton(btn) {
    ignorePrereqCourse(btn.dataset.key, btn.dataset.name);
}

function restorePrereqFromButton(btn) {
    appData.ignoredPrereqs = (appData.ignoredPrereqs || []).filter(item => item.key !== btn.dataset.key);
    TimeFlowStore.commit();
    // 沒有主畫面訂閱重繪時（例如單獨測試此模組），直接更新排程檢查面板
    if (!TimeFlowStore.hasListeners('change')) renderScheduleCheck();
}

/** 整個關閉（或重新開啟）排程檢查裡的「先修順序」 */
function setHidePrereqCheck(hidden) {
    appData.hidePrereqCheck = !!hidden;
    TimeFlowStore.commit();
    // 沒有主畫面訂閱重繪時（例如單獨測試此模組），直接更新排程檢查面板
    if (!TimeFlowStore.hasListeners('change')) renderScheduleCheck();
}

let scheduleCheckLoading = false;

function renderScheduleCheck() {
    const panel = document.getElementById('scheduleCheckPanel');
    if (!panel) return;

    // 開課學期需要歷年課程資料；僅在使用者進入畢業頁（或找不到視圖容器時）才背景載入，避免首頁看課表時預載 6MB 資料庫
    const historyReady = !!window.COURSE_HISTORY && typeof getOfferingInfo === 'function';
    const gradView = document.getElementById('view-graduation');
    const isGradVisible = !gradView || gradView.classList.contains('active');
    if (!historyReady && isGradVisible && typeof loadCourseCatalog === 'function' && !scheduleCheckLoading) {
        scheduleCheckLoading = true;
        loadCourseCatalog()
            .then(() => { scheduleCheckLoading = false; renderScheduleCheck(); })
            .catch(() => { scheduleCheckLoading = false; });
    }

    // 衝堂與開課資料校正（schedule-sync.js）排在最前面，其次是開課學期與先修順序
    const issues = [
        ...(typeof collectConflictIssues === 'function' ? collectConflictIssues(appData) : []),
        ...(typeof collectCatalogSyncIssues === 'function' ? collectCatalogSyncIssues(appData) : []),
        ...collectScheduleIssues(appData)
    ];
    const badgeClass = { '先修順序': 'tf-badge-danger', '衝堂': 'tf-badge-danger', '開課資料': 'tf-badge-accent' };
    const ignored = appData.ignoredPrereqs || [];
    const body = issues.length
        ? `<ul class="schedule-check-list">${issues.map(i => `
            <li>
                <div class="schedule-check-head">
                    <span class="tf-badge ${badgeClass[i.kind] || 'tf-badge-warning'}">${escapeHTML(i.kind)}</span>
                    ${i.required ? '<span class="tf-badge tf-badge-accent">必修</span>' : ''}
                    <b>${escapeHTML(i.semester)}｜${escapeHTML(i.name)}</b>${i.tentative ? '<span class="master-muted">（暫定）</span>' : ''}
                </div>
                <div class="schedule-check-text">${escapeHTML(i.text)}</div>
                ${typeof scheduleIssueActionsHTML === 'function' ? scheduleIssueActionsHTML(i) : ''}
                ${i.kind === '先修順序' && i.key ? `<button type="button" class="enroll-link" data-key="${escapeHTML(i.key)}" data-name="${escapeHTML(i.name)}" data-onclick="ignorePrereqFromButton(this)" title="如果這是名稱相近造成的誤判，可以忽略這門課的先修檢查">這是誤判，忽略這門課的先修檢查</button>` : ''}
            </li>`).join('')}</ul>`
        : `<div class="master-muted">${historyReady ? `目前排定的課程沒有發現衝堂、開課學期${appData.hidePrereqCheck ? '' : '或先修順序'}的問題。` : '正在載入開課資料，完成後會檢查開課學期與班別…'}</div>`;

    const ignoredHtml = ignored.length ? `
        <details class="schedule-check-ignored">
            <summary>已忽略先修檢查的課程（${ignored.length}）</summary>
            <ul class="schedule-check-list">${ignored.map(item => `
                <li><span>${escapeHTML(item.name)}</span>
                    <button type="button" class="enroll-link" data-key="${escapeHTML(item.key)}" data-onclick="restorePrereqFromButton(this)">還原檢查</button></li>`).join('')}</ul>
        </details>` : '';

    panel.innerHTML = `
        <div class="master-section">
            <div class="master-section-title">排程檢查（衝堂・開課資料・開課學期・先修順序）${issues.length ? `<span class="tf-badge tf-badge-warning" data-style="margin-left:6px;">${issues.length} 項</span>` : ''}</div>
            <label class="enroll-assume"><input type="checkbox" ${appData.hidePrereqCheck ? 'checked' : ''} data-onchange="setHidePrereqCheck(this.checked)"> 不顯示先修順序檢查（遇到誤判時可關閉）</label>
            ${body}
            ${ignoredHtml}
            <div class="master-muted">只檢查尚未修完的課程（衝堂不含暫定與隔週上課的課）；換班建議只列出換過去不會再衝堂的班別。開課學期依 ${escapeHTML(window.COURSE_HISTORY_META ? `${window.COURSE_HISTORY_META.from}～${window.COURSE_HISTORY_META.to}` : '歷年')} 開課紀錄推估，實際以學校當學期公告為準。</div>
        </div>`;

    // 本學期開課資料公布後，有可校正的課就提醒一次
    if (historyReady && typeof notifyCatalogSyncIfNeeded === 'function') notifyCatalogSyncIfNeeded();
}


// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('planningAssist', {
    findCoursesFor, openDiscoverWithQuery, findCoursesButtonHTML, updateBachelorFindButtons,
    collectScheduleIssues, ignorePrereqCourse, ignorePrereqFromButton, restorePrereqFromButton,
    setHidePrereqCheck, renderScheduleCheck
});
})();
