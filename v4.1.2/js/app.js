// ============================================================
// 🧭 TimeFlow 主應用程式控制器與頁面路由 (Clean)
// ============================================================

(function () {
function updateAppUI() {
    renderSchedule();
    renderGradeOverview();

    // 碩士班與大學部使用各自獨立的規則、計算與畫面
    const isMaster = typeof isMasterMode === 'function' && isMasterMode(appData);
    if (typeof applyDegreeLayout === 'function') applyDegreeLayout(isMaster);

    if (isMaster) {
        renderMasterGraduationUI(calculateMasterGraduation(appData), appData);
        updateMasterCourseTypeOptions();
    } else {
        const gradResult = calculateGraduation(appData);
        renderGraduationUI(gradResult, appData);
        if (typeof updateBachelorFindButtons === 'function') updateBachelorFindButtons(gradResult);
    }
    if (typeof renderProgramCheck === 'function') renderProgramCheck();
    if (typeof renderScheduleCheck === 'function') renderScheduleCheck();
}

function toggleSidebar(forceState) {
    const body = document.body;
    if (forceState !== undefined) {
        body.classList.toggle('sidebar-open', forceState);
    } else {
        body.classList.toggle('sidebar-open');
    }
}

function switchSemester(semester = document.getElementById('semSelect').value) {
    appData.currentSemester = semester;
    cancelEdit();
    TimeFlowStore.commit();
}

function switchView(viewId) {
    if (viewId !== 'plan') clearWishlistPreview();
    document.querySelectorAll('.app-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const targetView = document.getElementById(`view-${viewId}`);
    const targetNav = document.getElementById(`nav-${viewId}`);

    if (targetView) targetView.classList.add('active');
    if (targetNav) targetNav.classList.add('active');

    // 離開規劃視圖時關閉側邊欄
    if (document.body.classList.contains('sidebar-open') && viewId !== 'plan') {
        toggleSidebar(false);
    }

    if (viewId === 'discover' && typeof openDiscoverView === 'function') {
        openDiscoverView();
    } else if (viewId === 'graduation' && typeof renderScheduleCheck === 'function') {
        renderScheduleCheck();
    }
}

// 所有模組透過 TimeFlowStore.commit() / refresh() 觸發重繪，不直接呼叫 updateAppUI()
TimeFlowStore.on('change', updateAppUI);

window.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('navCollapse');
    const nav = document.querySelector('.tf-global-sidebar');
    function setCollapsed(collapsed) {
        nav.classList.toggle('is-collapsed', collapsed);
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.title = collapsed ? '展開導覽列' : '收合導覽列';
        toggle.setAttribute('aria-label', toggle.title);
    }
    nav.querySelectorAll('.nav-item').forEach(item => {
        const label = item.querySelector('.nav-text').textContent;
        item.setAttribute('aria-label', label);
        item.title = label;
    });
    try { setCollapsed(localStorage.getItem('timeflow_nav_collapsed') === '1'); } catch {}
    toggle.addEventListener('click', () => {
        const collapsed = !nav.classList.contains('is-collapsed');
        setCollapsed(collapsed);
        try { localStorage.setItem('timeflow_nav_collapsed', collapsed ? '1' : '0'); } catch {}
    });
    document.querySelectorAll('#settingsModal .tf-setting-group').forEach(group => {
        group.addEventListener('toggle', () => {
            if (!group.open) return;
            collapseThemeAccordion();
            collapseChangelogAccordion();
        });
    });
    initTable();
    updateAppUI();
    switchView('plan');
});

function foldSettings() {
    document.querySelectorAll('#settingsModal .tf-setting-group').forEach(group => { group.open = false; });
}

function openSettingsModal() {
    foldSettings();
    document.querySelector('#settingsModal .settings-modal-body').scrollTop = 0;
    collapseThemeAccordion();
    collapseChangelogAccordion();
    updateThemeButtonsState();
    ModalManager.open('settingsModal');
}

TimeFlowStore.on('semester-cleared', closeSettingsModal);

function closeSettingsModal() {
    collapseThemeAccordion();
    collapseChangelogAccordion();
    ModalManager.close('settingsModal');
}

// 「跟隨系統」對應的深淺色主題與新舊主題相容對照
const AUTO_THEME = { dark: 'purple', light: 'sky' };
const LEGACY_THEME_MAP = {
    blue: 'lagoon',
    forest: 'mint',
    neutral: 'ember',
    sunset: 'ember',
    aurora: 'mint',
    glacier: 'sky',
    mist: 'marble',
    latte: 'marble',
    macaron: 'opal',
    sakura: 'peach',
    light: 'sky'
};
const VALID_APP_THEMES = new Set([
    'auto', 'purple', 'neon', 'rose', 'lagoon', 'mint', 'ember',
    'sky', 'reef', 'opal', 'peach', 'marble', 'white'
]);
const systemLightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

function normalizeThemeName(name) {
    if (typeof name !== 'string') return 'purple';
    const mapped = LEGACY_THEME_MAP[name] || name;
    return VALID_APP_THEMES.has(mapped) ? mapped : 'purple';
}

function getSavedThemePreference() {
    try {
        return normalizeThemeName(localStorage.getItem('timeflow_theme') || 'purple');
    } catch (e) {
        return 'purple';
    }
}

function resolveTheme(pref) {
    const normalized = normalizeThemeName(pref);
    if (normalized !== 'auto') return normalized;
    return (systemLightQuery && systemLightQuery.matches) ? AUTO_THEME.light : AUTO_THEME.dark;
}

function setAppTheme(themeName) {
    const pref = normalizeThemeName(themeName);
    document.documentElement.dataset.theme = resolveTheme(pref);
    try {
        localStorage.setItem('timeflow_theme', pref);
    } catch (e) { /* 無法儲存時本次仍套用 */ }
    try {
        if (typeof getComputedStyle === 'function') {
            const bgApp = getComputedStyle(document.documentElement).getPropertyValue('--tf-bg-app').trim();
            const meta = document.querySelector('meta[name="theme-color"]');
            if (bgApp && meta && typeof meta.setAttribute === 'function') {
                meta.setAttribute('content', bgApp);
            }
        }
    } catch (e) {}
    updateThemeButtonsState();
}

// 系統深淺色切換時，「跟隨系統」立即同步
if (systemLightQuery) {
    const onSystemThemeChange = () => {
        if (getSavedThemePreference() === 'auto') setAppTheme('auto');
    };
    if (typeof systemLightQuery.addEventListener === 'function') {
        systemLightQuery.addEventListener('change', onSystemThemeChange);
    } else if (typeof systemLightQuery.addListener === 'function') {
        systemLightQuery.addListener(onSystemThemeChange);
    }
}

// 🎨 主題選單摺疊控制
function collapseThemeAccordion() {
    const body = document.getElementById('themeAccordionBody');
    const arrow = document.getElementById('themeAccordionArrow');
    if (body) body.classList.add('collapsed');
    if (arrow) arrow.classList.remove('open');
    try {
        localStorage.setItem('timeflow_theme_collapsed', '1');
    } catch (e) { /* 無法存取儲存空間時本次仍套用 */ }
}

function toggleThemeAccordion() {
    foldSettings();
    collapseChangelogAccordion();
    const body = document.getElementById('themeAccordionBody');
    const arrow = document.getElementById('themeAccordionArrow');
    if (!body) return;

    const isCollapsed = body.classList.toggle('collapsed');
    if (arrow) {
        arrow.classList.toggle('open', !isCollapsed);
    }
    try {
        localStorage.setItem('timeflow_theme_collapsed', isCollapsed ? '1' : '0');
    } catch (e) { /* 無法存取儲存空間時本次仍套用 */ }
}

function updateThemeButtonsState() {
    const currentTheme = getSavedThemePreference();
    let currentThemeName = '夜幕紫';

    document.querySelectorAll('.theme-opt-btn').forEach(btn => {
        if (btn.getAttribute('data-theme-val') === currentTheme) {
            btn.classList.add('active');
            const textEl = btn.querySelector('.theme-opt-text');
            if (textEl) {
                // 取括號前的主題中文名稱
                currentThemeName = textEl.innerText.split(' ')[0];
            }
        } else {
            btn.classList.remove('active');
        }
    });

    const badge = document.getElementById('currentThemeBadge');
    if (badge) {
        badge.innerText = currentThemeName;
    }
}

// 📜 更新日誌摺疊控制
function collapseChangelogAccordion() {
    const body = document.getElementById('changelogAccordionBody');
    const arrow = document.getElementById('changelogAccordionArrow');
    if (body) body.classList.add('collapsed');
    if (arrow) arrow.classList.remove('open');
}

function toggleChangelogAccordion() {
    foldSettings();
    collapseThemeAccordion();
    renderChangelog();
    const body = document.getElementById('changelogAccordionBody');
    const arrow = document.getElementById('changelogAccordionArrow');
    if (!body) return;

    const isCollapsed = body.classList.toggle('collapsed');
    if (arrow) {
        arrow.classList.toggle('open', !isCollapsed);
    }
}

// 初始化時主題選單與更新日誌一律預設收合，避免設定頁過長
window.addEventListener('DOMContentLoaded', () => {
    collapseThemeAccordion();
    collapseChangelogAccordion();
    updateThemeButtonsState();
});

// ============================================================
// FAQ、資料來源、使用者條款彈窗與手風琴控制器
// ============================================================

function openFaqModal() {
    ModalManager.open('faqModal');
}

function closeFaqModal(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) {
        return;
    }
    ModalManager.close('faqModal');
}

function toggleFaqAccordion(element) {
    if (!element) return;
    const item = typeof element.closest === 'function' ? element.closest('.tf-accordion-item') : null;
    (item || element).classList.toggle('open');
}

function openDataSourceModal() {
    ModalManager.open('dataSourceModal');
}

function closeDataSourceModal(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) {
        return;
    }
    ModalManager.close('dataSourceModal');
}

function openTermsModal() {
    ModalManager.open('termsModal');
}

function closeTermsModal(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) {
        return;
    }
    ModalManager.close('termsModal');
}

function openEnrollScheduleModal() {
    ModalManager.open('enrollScheduleModal');
}

function closeEnrollScheduleModal(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) {
        return;
    }
    ModalManager.close('enrollScheduleModal');
}


// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('app', {
    updateAppUI, toggleSidebar, switchSemester, switchView, openSettingsModal, closeSettingsModal,
    setAppTheme, toggleThemeAccordion, toggleChangelogAccordion, openFaqModal, closeFaqModal, toggleFaqAccordion,
    openDataSourceModal, closeDataSourceModal, openTermsModal, closeTermsModal,
    openEnrollScheduleModal, closeEnrollScheduleModal
});
})();
