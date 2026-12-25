// ============================================================
// 🚚 TimeFlow v4.2.3 — 跨網域資料搬家 (js/core/migrate.js)
// ------------------------------------------------------------
// 協助從舊 GitHub Pages (mrfox1122-love.github.io/NCKU_schedule/)
// 無痛把 localStorage 中的課表、成績與設定搬到 timeflow.arstwu.com。
// 由新站開啟舊站分頁，確認雙方視窗與來源後以 postMessage 傳送資料。
// ============================================================

(function () {
const LEGACY_ORIGIN = 'https://mrfox1122-love.github.io';
const LEGACY_PATH = '/NCKU_schedule';
const LEGACY_URL = 'https://mrfox1122-love.github.io/NCKU_schedule/';
const NEW_ORIGIN = 'https://timeflow.arstwu.com';
const NEW_URL = 'https://timeflow.arstwu.com/';

const MIGRATE_VERSION = 1;
const MIGRATE_START_HASH = '#migrate-start';
const MIGRATE_TRANSFER_HASH = '#migrate-transfer=';
const MIGRATE_WAIT_MS = 15000;
const MAX_MIGRATE_TEXT_LENGTH = 5 * 1024 * 1024;
const MIGRATED_AT_KEY = 'timeflow_migrated_to_arstwu_at';

const VALID_THEMES = new Set([
    'auto', 'purple', 'neon', 'rose', 'lagoon', 'mint', 'ember',
    'sky', 'reef', 'opal', 'peach', 'marble', 'white'
]);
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
const BINARY_PREF_KEYS = ['timeflow_theme_collapsed', 'timeflow_privacy_mode', 'nckuee_grad_config_collapsed'];

let pendingMigrate = null;
let migrationRequest = null;
let legacyTransfer = null;

// ── 環境與網域判斷 ─────────────────────────────────────────────

function getLocationInfo(loc) {
    const target = loc || (typeof location !== 'undefined' ? location : null);
    if (!target) return { origin: '', pathname: '', hash: '', href: '' };
    let origin = target.origin || '';
    let pathname = typeof target.pathname === 'string' ? target.pathname : '';
    if ((!origin || !pathname) && target.href) {
        try {
            const parsed = new URL(target.href);
            if (!origin) origin = parsed.origin;
            if (!pathname) pathname = parsed.pathname;
        } catch (e) {}
    }
    return {
        origin,
        pathname,
        hash: typeof target.hash === 'string' ? target.hash : '',
        href: typeof target.href === 'string' ? target.href : ''
    };
}

function isLegacySite(loc) {
    const info = getLocationInfo(loc);
    return info.origin === LEGACY_ORIGIN && (info.pathname === LEGACY_PATH || info.pathname.startsWith(LEGACY_PATH + '/'));
}

function isNewSite(loc) {
    return getLocationInfo(loc).origin === NEW_ORIGIN;
}

function countAllCourses(data) {
    if (!data || !data.semesters || typeof data.semesters !== 'object') return 0;
    return Object.values(data.semesters).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
}

function hasMeaningfulAppData(data, storage) {
    if (data && typeof data === 'object') {
        if (countAllCourses(data) > 0) return true;
        if (Array.isArray(data.wishlist) && data.wishlist.length > 0) return true;
        if (Array.isArray(data.programs) && data.programs.length > 0) return true;
        if (Array.isArray(data.enrollPlans) && data.enrollPlans.length > 0) return true;
        if (data.onboardingDone === true) return true;
        if (typeof data.deptName === 'string' && data.deptName && data.deptName !== '電機工程學系') return true;
        if (data.entryYear !== undefined && Number(data.entryYear) !== 118) return true;
        if (data.degree === 'master') return true;
    }
    if (storage) {
        try {
            const theme = storage.getItem('timeflow_theme');
            if (theme && theme !== 'purple') return true;
            if (storage.getItem('timeflow_privacy_mode') === '1') return true;
        } catch (e) {}
    }
    return false;
}

// ── 偏好設定與 payload 打包／驗證 ────────────────────────────

function sanitizePrefs(rawPrefs) {
    const prefs = {};
    if (!rawPrefs || typeof rawPrefs !== 'object' || Array.isArray(rawPrefs)) return prefs;

    if (typeof rawPrefs.timeflow_theme === 'string') {
        const mappedTheme = LEGACY_THEME_MAP[rawPrefs.timeflow_theme] || rawPrefs.timeflow_theme;
        if (VALID_THEMES.has(mappedTheme)) {
            prefs.timeflow_theme = mappedTheme;
        }
    }
    BINARY_PREF_KEYS.forEach(key => {
        if (rawPrefs[key] === '0' || rawPrefs[key] === '1') prefs[key] = rawPrefs[key];
    });
    if (rawPrefs.timeflow_persist_asked === '1') {
        prefs.timeflow_persist_asked = '1';
    }
    return prefs;
}

function readLocalAppData(storage) {
    if (storage) {
        for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
            try {
                const raw = storage.getItem(key);
                if (!raw) continue;
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
            } catch (e) {}
        }
    }
    return (typeof appData !== 'undefined' && appData && typeof appData === 'object') ? appData : null;
}

function readLocalPrefs(storage) {
    if (!storage) return {};
    const raw = {};
    try {
        const theme = storage.getItem('timeflow_theme');
        if (theme !== null) raw.timeflow_theme = theme;
        BINARY_PREF_KEYS.forEach(key => {
            const val = storage.getItem(key);
            if (val !== null) raw[key] = val;
        });
        const persistAsked = storage.getItem('timeflow_persist_asked');
        if (persistAsked !== null) raw.timeflow_persist_asked = persistAsked;
    } catch (e) {}
    return sanitizePrefs(raw);
}

/**
 * 從目前瀏覽器的 localStorage 打包可搬家的資料；沒有實質資料時回傳 null。
 */
function buildMigratePayload(storage) {
    const ls = storage !== undefined ? storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    const rawApp = readLocalAppData(ls);
    if (!hasMeaningfulAppData(rawApp, ls)) return null;

    return {
        v: MIGRATE_VERSION,
        ts: Date.now(),
        appData: normalizeImportedAppData(rawApp),
        prefs: readLocalPrefs(ls)
    };
}

/**
 * 驗證並正規化收到的搬家 payload；不合法時丟出明確錯誤。
 */
function parseMigratePayload(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.v !== MIGRATE_VERSION) {
        throw new Error('搬家資料格式不正確或版本不相容。');
    }
    const normalizedApp = normalizeImportedAppData(obj.appData);
    return {
        v: MIGRATE_VERSION,
        ts: Number.isFinite(Number(obj.ts)) ? Number(obj.ts) : Date.now(),
        appData: normalizedApp,
        prefs: sanitizePrefs(obj.prefs)
    };
}

// ── 套用到本機儲存與畫面 ───────────────────────────────────────

function applyMigratedPayload(parsed) {
    const ls = localStorage;
    const priorData = readLocalAppData(ls);
    const priorBackup = ls.getItem(MIGRATION_BACKUP_KEY);
    ls.setItem(MIGRATION_BACKUP_KEY, JSON.stringify({ appData: priorData, prefs: readLocalPrefs(ls) }));
    if (!applyImportedAppData({ ...parsed.appData, onboardingDone: true })) {
        if (priorBackup === null) ls.removeItem(MIGRATION_BACKUP_KEY);
        else ls.setItem(MIGRATION_BACKUP_KEY, priorBackup);
        throw new Error('無法儲存搬家資料。');
    }

    const prefs = parsed.prefs || {};
    if (ls) {
        try {
            if (prefs.timeflow_theme) ls.setItem('timeflow_theme', prefs.timeflow_theme);
            BINARY_PREF_KEYS.forEach(key => {
                if (key === 'timeflow_privacy_mode' && prefs[key] !== '1') return;
                if (prefs[key] !== undefined) ls.setItem(key, prefs[key]);
            });
            if (prefs.timeflow_persist_asked) ls.setItem('timeflow_persist_asked', prefs.timeflow_persist_asked);
        } catch (e) {}
    }

    if (prefs.timeflow_theme && typeof setAppTheme === 'function') {
        setAppTheme(prefs.timeflow_theme);
    }
    if (prefs.timeflow_privacy_mode === '1' && !isGradePrivacyEnabled()) togglePrivacyMode();
    if (prefs.timeflow_theme_collapsed !== undefined && typeof document !== 'undefined') {
        const collapsed = prefs.timeflow_theme_collapsed !== '0';
        const body = document.getElementById('themeAccordionBody');
        const arrow = document.getElementById('themeAccordionArrow');
        if (body && body.classList) body.classList.toggle('collapsed', collapsed);
        if (arrow && arrow.classList) arrow.classList.toggle('open', !collapsed);
    }
    if (typeof renderSemesterSelect === 'function') {
        renderSemesterSelect();
    }
}

// ── 網址與視窗輔助 ─────────────────────────────────────────────

function clearMigrateHash() {
    history.replaceState(history.state, '', location.href.split('#')[0]);
}

function markLegacyMigrated() {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(MIGRATED_AT_KEY, String(Date.now()));
    } catch (e) {}
}

function getLegacyMigratedAt() {
    try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(MIGRATED_AT_KEY) : null;
    } catch (e) {
        return null;
    }
}

function getMigrateBackup() {
    try {
        const backup = JSON.parse(localStorage.getItem(MIGRATION_BACKUP_KEY));
        return backup?.appData?.semesters && Array.isArray(backup.appData.semesterOrder) ? backup : null;
    } catch {
        return null;
    }
}

function restoreMigrateBackup() {
    if (!isNewSite()) return;
    const backup = getMigrateBackup();
    if (!backup || !confirm('要復原到最近一次搬家前的狀態？這會取代目前的課表與設定。')) return;
    if (!applyImportedAppData(backup.appData)) {
        showToast('無法儲存搬家前的備份。', { type: 'danger' });
        return;
    }
    const prefs = sanitizePrefs(backup.prefs);
    try {
        for (const key of ['timeflow_theme', ...BINARY_PREF_KEYS, 'timeflow_persist_asked']) {
            if (prefs[key] === undefined) localStorage.removeItem(key);
            else localStorage.setItem(key, prefs[key]);
        }
        localStorage.removeItem(MIGRATION_BACKUP_KEY);
    } catch {
        // 課表已寫入，保留備份讓使用者需要時可以再試。
    }
    location.reload();
}

// ── 彈窗渲染與操作 ─────────────────────────────────────────────

function summarizeAppData(data) {
    const courseCount = countAllCourses(data);
    const wishlistCount = Array.isArray(data.wishlist) ? data.wishlist.length : 0;
    const isMaster = typeof isMasterMode === 'function' && isMasterMode(data);
    const label = isMaster
        ? (data.masterProgram || '研究所')
        : `${data.deptName || '電機工程學系'}（${Number(data.entryYear || 118) - 4} 學年入學）`;
    return { courseCount, wishlistCount, label };
}

function renderMigrateModal() {
    const titleEl = document.getElementById('migrateModalTitle');
    const bodyEl = document.getElementById('migrateModalBody');
    const footerEl = document.getElementById('migrateModalFooter');
    if (!bodyEl || !footerEl) return;

    if (pendingMigrate && pendingMigrate.mode === 'confirm') {
        const { parsed } = pendingMigrate;
        const incoming = summarizeAppData(parsed.appData);
        const hasLocal = hasMeaningfulAppData(appData, localStorage);
        const currentCourses = countAllCourses(appData);
        const prefNotes = [];
        if (parsed.prefs.timeflow_theme) prefNotes.push('介面主題');
        if (parsed.prefs.timeflow_privacy_mode === '1') prefNotes.push('隱私模式');
        const prefText = prefNotes.length ? `（含 ${prefNotes.join('、')}）` : '';

        if (titleEl) titleEl.textContent = '匯入舊網址的課表資料';
        bodyEl.innerHTML = `
            <div class="master-callout info">
                找到你在舊網址的規劃：<b>${escapeHTML(incoming.label)}</b><br>
                共 <b>${incoming.courseCount}</b> 門已排課程、<b>${incoming.wishlistCount}</b> 門候選課${escapeHTML(prefText)}。
            </div>
            ${hasLocal ? `
                <div class="master-callout warning">
                    目前這個網址已經有 <b>${currentCourses}</b> 門課或個人設定。匯入前會保留一份本機備份，可從「資料搬家」復原。
                    <div data-style="margin-top:8px;">
                        <button type="button" class="tf-btn tf-btn-sm tf-btn-secondary" data-onclick="exportData()">先匯出目前備份</button>
                    </div>
                </div>` : '<p class="onboarding-text">確認後就會寫入這個網址的瀏覽器空間，原本舊網址的資料仍會保留。</p>'}`;
        footerEl.innerHTML = `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="closeMigrateModal()">取消</button>
            <button type="button" class="tf-btn tf-btn-sm tf-btn-primary" data-onclick="confirmMigrateImport()">確認匯入到這個網址</button>`;
        return;
    }

    if (pendingMigrate?.mode === 'waiting') {
        if (titleEl) titleEl.textContent = '正在讀取舊站資料';
        bodyEl.textContent = '請讓舊站分頁保持開啟。收到資料後可在這裡確認。';
        footerEl.innerHTML = `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="closeMigrateModal()">取消</button>`;
        return;
    }

    if (isLegacySite()) {
        const local = summarizeAppData(appData);
        const hasData = hasMeaningfulAppData(appData, typeof localStorage !== 'undefined' ? localStorage : null);
        if (titleEl) titleEl.textContent = '搬移資料到 timeflow.arstwu.com';
        bodyEl.innerHTML = hasData ? `
            <p class="onboarding-text">TimeFlow 已經啟用新網址 <b>timeflow.arstwu.com</b>。</p>
            <div class="master-callout info">
                目前這個瀏覽器存有：<b>${escapeHTML(local.label)}</b>，共 <b>${local.courseCount}</b> 門課、<b>${local.wishlistCount}</b> 門候選課。
            </div>
            <p class="onboarding-hint">前往新站後，從資料搬家視窗開始匯入。</p>` : `
            <p class="onboarding-text">TimeFlow 已經搬到新網址 <b>timeflow.arstwu.com</b>，目前這個瀏覽器在舊網址還沒有課表資料，可以直接前往新站使用。</p>`;
        footerEl.innerHTML = hasData ? `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="exportData()">下載 JSON 備份</button>
            <a href="${NEW_URL}${MIGRATE_START_HASH}" class="tf-btn tf-btn-sm tf-btn-primary">前往新站搬家 ↗</a>` : `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="closeMigrateModal()">關閉</button>
            <a href="${NEW_URL}" class="tf-btn tf-btn-sm tf-btn-primary">前往 timeflow.arstwu.com ↗</a>`;
        return;
    }

    const backup = isNewSite() && getMigrateBackup();
    const message = pendingMigrate?.mode === 'empty' ? '這個瀏覽器在舊站沒有可匯入的課表資料。' :
        '無法直接讀取舊站資料。可以到舊站下載 JSON 備份，再回來匯入。';
    if (titleEl) titleEl.textContent = '從舊網址（github.io）匯入資料';
    bodyEl.innerHTML = `
        ${pendingMigrate ? `<p class="master-callout warning">${message}</p>` :
            '<p class="onboarding-text">新站會開啟舊站分頁讀取這個瀏覽器的課表。確認後才會寫入新站。</p>'}
        <p><a href="${LEGACY_URL}" target="_blank" rel="noopener noreferrer">開啟舊站下載備份 ↗</a></p>`;
    footerEl.innerHTML = `
        ${backup ? '<button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="restoreMigrateBackup()">復原搬家前資料</button>' : ''}
        <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="closeMigrateModal(); document.getElementById('importFile').click()">改用 JSON 備份檔匯入</button>
        ${isNewSite() ? '<button type="button" class="tf-btn tf-btn-sm tf-btn-primary" data-onclick="startImportFromLegacy()">讀取舊站資料</button>' :
            `<a href="${NEW_URL}${MIGRATE_START_HASH}" class="tf-btn tf-btn-sm tf-btn-primary">前往新站搬家 ↗</a>`}`;
}

function showMigrateModal() {
    if (typeof closeOnboarding === 'function' && document.getElementById('onboardingModal')?.classList.contains('show')) {
        closeOnboarding();
    }
    if (typeof closeSettingsModal === 'function' && document.getElementById('settingsModal')?.classList.contains('show')) {
        closeSettingsModal();
    }
    renderMigrateModal();
    ModalManager.open('migrateModal');
}

function openMigrateModal() {
    finishMigrationRequest();
    pendingMigrate = null;
    showMigrateModal();
}

function openMigrateConfirm(parsed) {
    pendingMigrate = { mode: 'confirm', parsed };
    showMigrateModal();
}

function closeMigrateModal(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
    finishMigrationRequest();
    pendingMigrate = null;
    ModalManager.close('migrateModal');
}

function confirmMigrateImport() {
    if (!migrationRequest || pendingMigrate?.mode !== 'confirm' ||
        !document.getElementById('migrateModal')?.classList.contains('show')) return;
    const { parsed } = pendingMigrate;
    try {
        applyMigratedPayload(parsed);
    } catch (err) {
        console.error('[TimeFlow Migrate] Apply Error:', err);
        showToast('無法儲存搬家資料。請確認瀏覽器的儲存空間後再試。', { type: 'danger' });
        return;
    }
    const count = countAllCourses(parsed.appData);
    const { popup, token, observer } = migrationRequest;
    observer.disconnect();
    migrationRequest = null;
    pendingMigrate = null;
    popup.postMessage({ type: 'tf-migrate-saved', token }, LEGACY_ORIGIN);
    ModalManager.close('migrateModal');
    if (typeof switchView === 'function') switchView('plan');
    showToast(`已成功從舊網址匯入 ${count} 門課與個人設定！`, { type: 'success' });
}

function finishMigrationRequest() {
    if (!migrationRequest) return;
    const { popup, timer, observer } = migrationRequest;
    migrationRequest = null;
    clearTimeout(timer);
    observer.disconnect();
    popup.close();
}

function startImportFromLegacy() {
    if (!isNewSite() || window.self !== window.top) return;
    finishMigrationRequest();
    const token = window.crypto?.randomUUID?.();
    const popup = token && window.open(LEGACY_URL + MIGRATE_TRANSFER_HASH + token, '_blank');
    if (!popup) {
        pendingMigrate = { mode: 'fallback' };
        showMigrateModal();
        return;
    }

    const timer = setTimeout(() => {
        finishMigrationRequest();
        if (!document.getElementById('migrateModal')?.classList.contains('show')) return;
        pendingMigrate = { mode: 'fallback' };
        showMigrateModal();
    }, MIGRATE_WAIT_MS);
    const modal = document.getElementById('migrateModal');
    const observer = new MutationObserver(() => {
        if (!modal.classList.contains('show')) {
            pendingMigrate = null;
            finishMigrationRequest();
        }
    });
    observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
    migrationRequest = { token, popup, timer, observer, requested: false };
    pendingMigrate = { mode: 'waiting' };
    showMigrateModal();
}

function handleMigrationMessage(event) {
    const message = event.data;
    if (!message || typeof message !== 'object') return;

    const request = migrationRequest;
    if (isNewSite() && request && event.origin === LEGACY_ORIGIN && event.source === request.popup &&
        message.token === request.token && document.getElementById('migrateModal')?.classList.contains('show')) {
        if (message.type === 'tf-migrate-ready' && !request.requested) {
            request.requested = true;
            request.popup.postMessage({ type: 'tf-migrate-request', token: request.token }, LEGACY_ORIGIN);
        } else if (message.type === 'tf-migrate-result' && request.requested && pendingMigrate?.mode === 'waiting') {
            clearTimeout(request.timer);
            if (message.empty === true) {
                finishMigrationRequest();
                pendingMigrate = { mode: 'empty' };
                showMigrateModal();
                return;
            }
            try {
                if (typeof message.text !== 'string' || message.text.length > MAX_MIGRATE_TEXT_LENGTH) {
                    throw new Error('搬家資料無法讀取或超過上限。');
                }
                openMigrateConfirm(parseMigratePayload(JSON.parse(message.text)));
            } catch {
                finishMigrationRequest();
                pendingMigrate = { mode: 'fallback' };
                showMigrateModal();
            }
        }
        return;
    }

    if (!legacyTransfer || !isLegacySite() || event.origin !== NEW_ORIGIN ||
        event.source !== legacyTransfer.opener || message.token !== legacyTransfer.token) return;
    if (message.type === 'tf-migrate-request' && !legacyTransfer.replied) {
        legacyTransfer.replied = true;
        const result = { type: 'tf-migrate-result', token: legacyTransfer.token };
        try {
            const payload = buildMigratePayload();
            if (payload) {
                const text = JSON.stringify(payload);
                if (text.length <= MAX_MIGRATE_TEXT_LENGTH) result.text = text;
            } else {
                result.empty = true;
            }
        } catch {
            // 沿用新站的 JSON 備份提示處理不相容的來源資料。
        }
        legacyTransfer.opener.postMessage(result, NEW_ORIGIN);
    } else if (message.type === 'tf-migrate-saved' && legacyTransfer.replied) {
        legacyTransfer = null;
        markLegacyMigrated();
        window.close();
    }
}

function checkMigrateHash() {
    const hash = getLocationInfo().hash;
    if (!hash.startsWith('#migrate')) return;
    clearMigrateHash();
    if (window.self !== window.top) return;

    if (isNewSite() && hash === MIGRATE_START_HASH) {
        openMigrateModal();
    } else if (isLegacySite() && hash.startsWith(MIGRATE_TRANSFER_HASH) && window.opener) {
        const token = hash.slice(MIGRATE_TRANSFER_HASH.length);
        if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(token)) return;
        legacyTransfer = { token, opener: window.opener, replied: false };
        window.opener.postMessage({ type: 'tf-migrate-ready', token }, NEW_ORIGIN);
    }
}

function showDomainMigrateBanners() {
    if (!window.TimeFlowNotify) return;
    const h = getLocationInfo().hash;
    if (h.startsWith('#migrate') || h.startsWith('#share=')) return;

    if (isLegacySite()) {
        const hasData = hasMeaningfulAppData(appData, typeof localStorage !== 'undefined' ? localStorage : null);
        const alreadyMigrated = !!getLegacyMigratedAt();
        if (hasData && !alreadyMigrated) {
            TimeFlowNotify.showBanner(
                'domain-migrate',
                'TimeFlow 已搬到新網域 timeflow.arstwu.com，可從新站匯入舊課表和設定。',
                { type: 'warning', actionLabel: '前往新站搬家', onAction: () => location.assign(NEW_URL + MIGRATE_START_HASH) }
            );
        } else {
            TimeFlowNotify.showBanner(
                'domain-migrate',
                alreadyMigrated
                    ? 'TimeFlow 已搬到新網域 timeflow.arstwu.com（這個瀏覽器的資料已搬移過，仍可再次同步）。'
                    : 'TimeFlow 已搬到新網域 timeflow.arstwu.com。',
                {
                    type: 'info',
                    actionLabel: alreadyMigrated ? '再次前往新站' : '前往新站',
                    onAction: () => location.assign(NEW_URL)
                }
            );
        }
        return;
    }

    if (isNewSite()) {
        const hasData = hasMeaningfulAppData(appData, typeof localStorage !== 'undefined' ? localStorage : null);
        // 新手引導會直接顯示「從舊網址匯入」，只有已略過引導且還沒有課表時才補底部提示
        if (!hasData && appData && appData.onboardingDone === true) {
            TimeFlowNotify.showBanner(
                'domain-migrate-import',
                '以前在 github.io 舊網址用過 TimeFlow 嗎？點此可把舊課表帶過來。',
                { type: 'info', actionLabel: '從舊網址匯入', onAction: openMigrateModal }
            );
        }
    }
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => {
            if (getLocationInfo().hash.startsWith('#migrate')) checkMigrateHash();
            else showDomainMigrateBanners();
        }, 0);
    });
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('hashchange', checkMigrateHash);
    window.addEventListener('message', handleMigrationMessage);
    window.addEventListener('pagehide', finishMigrationRequest);
}

// ── 對外公開（其他模組、HTML data-action、測試使用）──────────────
TimeFlow.expose('migrate', {
    parseMigratePayload, checkMigrateHash,
    openMigrateModal, closeMigrateModal, confirmMigrateImport,
    startImportFromLegacy, restoreMigrateBackup
});
})();
