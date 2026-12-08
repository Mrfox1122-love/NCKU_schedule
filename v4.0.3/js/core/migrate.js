// ============================================================
// 🚚 TimeFlow v4.0.3 — 跨網域資料搬家 (js/core/migrate.js)
// ------------------------------------------------------------
// 協助從舊 GitHub Pages (mrfox1122-love.github.io/NCKU_schedule/)
// 無痛把 localStorage 中的課表、成績與設定搬到 timeflow.arstwu.com。
// 全程只在兩個指定網域的頂層分頁之間透過 URL #hash 或 postMessage 傳遞，
// 不經第三方伺服器，也不使用 iframe（避免瀏覽器儲存空間隔離）。
// ============================================================

(function () {
const LEGACY_ORIGIN = 'https://mrfox1122-love.github.io';
const LEGACY_PATH_PREFIX = '/NCKU_schedule';
const LEGACY_URL = 'https://mrfox1122-love.github.io/NCKU_schedule/';
const NEW_ORIGIN = 'https://timeflow.arstwu.com';
const NEW_URL = 'https://timeflow.arstwu.com/';

const MIGRATE_VERSION = 1;
const MIGRATE_HASH_PREFIX = '#migrate=';
const MIGRATE_EXPORT_HASH = '#migrate-export=1';
const MIGRATE_EMPTY_HASH = '#migrate-empty=1';
const MIGRATE_BRIDGE_HASH = '#migrate-bridge=1';

const MAX_MIGRATE_HASH_TEXT = 24000;
const MAX_MIGRATE_DECOMPRESSED_BYTES = 512 * 1024;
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

let pendingMigrate = null; // { parsed, mode }
let bridgeListenerBound = false;
let hadMigrateHashAtBoot = false;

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
    return info.origin === LEGACY_ORIGIN && info.pathname.startsWith(LEGACY_PATH_PREFIX);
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

    let normalized;
    try {
        normalized = normalizeImportedAppData(rawApp);
    } catch (e) {
        return null;
    }
    return {
        v: MIGRATE_VERSION,
        ts: Date.now(),
        appData: normalized,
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

// ── base64url + deflate 編解碼（比照 share.js）────────────────

function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(text) {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('搬家連結含有不允許的字元。');
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function hasCompression() {
    return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

async function pipeThrough(bytes, stream, maxBytes) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const chunks = [];
    let total = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value || !value.byteLength) continue;
            total += value.byteLength;
            if (total > maxBytes) {
                await reader.cancel().catch(() => {});
                throw new Error('搬家資料超過容量上限。');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
        out.set(c, offset);
        offset += c.byteLength;
    }
    return out;
}

async function encodeMigratePayload(payload) {
    const raw = new TextEncoder().encode(JSON.stringify(payload));
    if (hasCompression()) {
        return 'z' + bytesToBase64Url(await pipeThrough(raw, new CompressionStream('deflate-raw'), Infinity));
    }
    return 'j' + bytesToBase64Url(raw);
}

async function decodeMigratePayload(text) {
    if (typeof text !== 'string' || text.length < 2 || text.length > MAX_MIGRATE_HASH_TEXT) {
        throw new Error('搬家連結不完整或太長。');
    }
    let bytes = base64UrlToBytes(text.slice(1));
    if (text[0] === 'z') {
        if (!hasCompression()) throw new Error('這個瀏覽器太舊，無法自動解壓縮搬家資料，請改用 JSON 匯入。');
        bytes = await pipeThrough(bytes, new DecompressionStream('deflate-raw'), MAX_MIGRATE_DECOMPRESSED_BYTES);
    } else if (text[0] !== 'j') {
        throw new Error('無法辨識的搬家資料格式。');
    }
    let obj;
    try {
        obj = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
        throw new Error('搬家資料已損毀，請重新搬移或改用 JSON 備份。');
    }
    return parseMigratePayload(obj);
}

// ── 套用到本機儲存與畫面 ───────────────────────────────────────

function applyMigratedPayload(parsed, storage) {
    const ls = storage !== undefined ? storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    const nextData = parsed.appData;
    nextData.onboardingDone = true;

    applyImportedAppData(nextData);

    const prefs = parsed.prefs || {};
    if (ls) {
        try {
            if (prefs.timeflow_theme) ls.setItem('timeflow_theme', prefs.timeflow_theme);
            BINARY_PREF_KEYS.forEach(key => {
                if (prefs[key] !== undefined) ls.setItem(key, prefs[key]);
            });
            if (prefs.timeflow_persist_asked) ls.setItem('timeflow_persist_asked', prefs.timeflow_persist_asked);
        } catch (e) {}
    }

    if (prefs.timeflow_theme && typeof setAppTheme === 'function') {
        setAppTheme(prefs.timeflow_theme);
    }
    if (prefs.timeflow_privacy_mode !== undefined && typeof document !== 'undefined' && document.body && document.body.classList) {
        const wantPrivate = prefs.timeflow_privacy_mode === '1';
        const isPrivate = document.body.classList.contains('tf-privacy-mode');
        if (isPrivate !== wantPrivate && typeof togglePrivacyMode === 'function') {
            togglePrivacyMode();
        }
    }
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

function getBaseUrl() {
    return typeof location !== 'undefined' ? String(location.href || '').split('#')[0] : '';
}

function clearMigrateHash() {
    if (typeof location === 'undefined' || !String(location.hash || '').startsWith('#migrate')) return;
    if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
        history.replaceState(null, '', getBaseUrl());
    }
}

function navigateReplace(url) {
    if (typeof location === 'undefined') return;
    if (typeof location.replace === 'function') location.replace(url);
    else location.href = url;
}

function navigateAssign(url) {
    if (typeof location === 'undefined') return;
    if (typeof location.assign === 'function') location.assign(url);
    else location.href = url;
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
        const hasLocal = hasMeaningfulAppData(appData, typeof localStorage !== 'undefined' ? localStorage : null);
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
                    目前這個網址已經有 <b>${currentCourses}</b> 門課或個人設定，確認匯入將會覆蓋現有資料。
                    <div data-style="margin-top:8px;">
                        <button type="button" class="tf-btn tf-btn-sm tf-btn-secondary" data-onclick="exportData()">先匯出目前備份</button>
                    </div>
                </div>` : '<p class="onboarding-text">確認後就會寫入這個網址的瀏覽器空間，原本舊網址的資料仍會保留。</p>'}`;
        footerEl.innerHTML = `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="closeMigrateModal()">取消</button>
            <button type="button" class="tf-btn tf-btn-sm tf-btn-primary" data-onclick="confirmMigrateImport()">確認匯入到這個網址</button>`;
        return;
    }

    if (pendingMigrate && pendingMigrate.mode === 'large-fallback') {
        if (titleEl) titleEl.textContent = '資料較大，請改用檔案匯入';
        bodyEl.innerHTML = `
            <div class="master-callout warning">
                你的課表與設定資料量較大，無法直接放進網址列帶過去。請先下載 JSON 備份檔，再到新網址匯入即可完整還原。
            </div>`;
        footerEl.innerHTML = `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-secondary" data-onclick="exportData()">下載 JSON 備份</button>
            <a href="${NEW_URL}" class="tf-btn tf-btn-sm tf-btn-primary">前往 timeflow.arstwu.com ↗</a>`;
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
            <p class="onboarding-hint">點擊下方按鈕會把這份課表與外觀設定打包帶去新網址，過程中不經過任何伺服器，舊網址的資料也不會被刪除。</p>` : `
            <p class="onboarding-text">TimeFlow 已經搬到新網址 <b>timeflow.arstwu.com</b>，目前這個瀏覽器在舊網址還沒有課表資料，可以直接前往新站使用。</p>`;
        footerEl.innerHTML = hasData ? `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="exportData()">下載 JSON 備份</button>
            <button type="button" class="tf-btn tf-btn-sm tf-btn-primary" data-onclick="startExportToNewOrigin()">一鍵帶資料前往新站</button>` : `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="closeMigrateModal()">關閉</button>
            <a href="${NEW_URL}" class="tf-btn tf-btn-sm tf-btn-primary">前往 timeflow.arstwu.com ↗</a>`;
        return;
    }

    if (titleEl) titleEl.textContent = '從舊網址（github.io）匯入資料';
    bodyEl.innerHTML = `
        <p class="onboarding-text">如果你之前是在舊網址 <b>mrfox1122-love.github.io/NCKU_schedule</b> 排課，因為瀏覽器會依網域分開保存資料，需要把舊課表從那邊帶過來。</p>
        <div class="master-callout info">
            點下方按鈕會跳去舊網址讀取資料，再自動帶回 <b>timeflow.arstwu.com</b>。<br>
            <span class="master-muted">※ 若舊網址跳出「已更新到新版本」，按一下「重新整理」就會自動接續搬家。</span>
        </div>`;
    footerEl.innerHTML = `
        <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="closeMigrateModal(); document.getElementById('importFile').click()">改用 JSON 備份檔匯入</button>
        <button type="button" class="tf-btn tf-btn-sm tf-btn-primary" data-onclick="startImportFromLegacy()">前往舊網址讀取資料</button>`;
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
    pendingMigrate = null;
    showMigrateModal();
}

function openMigrateConfirm(parsed) {
    pendingMigrate = { mode: 'confirm', parsed };
    showMigrateModal();
}

function closeMigrateModal(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
    pendingMigrate = null;
    ModalManager.close('migrateModal');
    clearMigrateHash();
}

function confirmMigrateImport() {
    if (!pendingMigrate || pendingMigrate.mode !== 'confirm') return;
    const { parsed } = pendingMigrate;
    try {
        applyMigratedPayload(parsed);
    } catch (err) {
        console.error('[TimeFlow Migrate] Apply Error:', err);
        showToast('匯入失敗，請改用 JSON 備份檔匯入。', { type: 'danger' });
        return;
    }
    const count = countAllCourses(parsed.appData);
    pendingMigrate = null;
    ModalManager.close('migrateModal');
    clearMigrateHash();
    if (typeof switchView === 'function') switchView('plan');
    showToast(`已成功從舊網址匯入 ${count} 門課與個人設定！`, { type: 'success' });
}

function startImportFromLegacy() {
    navigateAssign(LEGACY_URL + MIGRATE_EXPORT_HASH);
}

async function startExportToNewOrigin() {
    const payload = buildMigratePayload();
    if (!payload) {
        navigateAssign(NEW_URL);
        return;
    }
    try {
        const encoded = await encodeMigratePayload(payload);
        if (encoded.length <= MAX_MIGRATE_HASH_TEXT) {
            markLegacyMigrated();
            navigateAssign(NEW_URL + MIGRATE_HASH_PREFIX + encoded);
            return;
        }
    } catch (e) {
        console.warn('[TimeFlow Migrate] Hash encode fallback:', e);
    }

    // 超過網址長度上限時，改用頂層新分頁 + postMessage 橋接
    const bridgeWin = typeof window !== 'undefined' && typeof window.open === 'function'
        ? window.open(NEW_URL + MIGRATE_BRIDGE_HASH, '_blank')
        : null;
    if (bridgeWin && typeof window !== 'undefined') {
        const onMsg = event => {
            if (event.origin !== NEW_ORIGIN || event.source !== bridgeWin || !event.data) return;
            if (event.data.type === 'tf-migrate-ready') {
                bridgeWin.postMessage({ type: 'tf-migrate-payload', payload }, NEW_ORIGIN);
            } else if (event.data.type === 'tf-migrate-ack') {
                window.removeEventListener('message', onMsg);
                markLegacyMigrated();
                showToast('已把課表與設定傳送到新分頁，請在新分頁確認匯入。', { type: 'success' });
            }
        };
        window.addEventListener('message', onMsg);
        return;
    }

    pendingMigrate = { mode: 'large-fallback' };
    showMigrateModal();
}

// ── 啟動時偵測與自動橋接 ──────────────────────────────────────

async function handleLegacyAutoExport() {
    const payload = buildMigratePayload();
    if (!payload) {
        navigateReplace(NEW_URL + MIGRATE_EMPTY_HASH);
        return;
    }
    try {
        const encoded = await encodeMigratePayload(payload);
        if (encoded.length <= MAX_MIGRATE_HASH_TEXT) {
            markLegacyMigrated();
            navigateReplace(NEW_URL + MIGRATE_HASH_PREFIX + encoded);
            return;
        }
    } catch (e) {
        console.warn('[TimeFlow Migrate] Auto export encode failed:', e);
    }
    pendingMigrate = { mode: 'large-fallback' };
    showMigrateModal();
}

async function checkMigrateHash() {
    const info = getLocationInfo();
    const h = info.hash;
    if (!h || !h.startsWith('#migrate')) return;

    if (isLegacySite() && h === MIGRATE_EXPORT_HASH) {
        await handleLegacyAutoExport();
        return;
    }

    if (h.startsWith(MIGRATE_HASH_PREFIX)) {
        const rawEncoded = h.slice(MIGRATE_HASH_PREFIX.length);
        clearMigrateHash();
        try {
            const parsed = await decodeMigratePayload(rawEncoded);
            setTimeout(() => openMigrateConfirm(parsed), 150);
        } catch (err) {
            showToast(`無法讀取搬家資料：${err.message || err}`, { type: 'danger' });
        }
        return;
    }

    if (h === MIGRATE_EMPTY_HASH) {
        clearMigrateHash();
        showToast('這個瀏覽器在舊網址沒有找到已存的課表資料（可能已清空，或存在別的瀏覽器）。', { type: 'info', duration: 7000 });
        return;
    }

    if (h === MIGRATE_BRIDGE_HASH && typeof window !== 'undefined' && window.opener && !bridgeListenerBound) {
        bridgeListenerBound = true;
        const onMsg = event => {
            if (event.origin !== LEGACY_ORIGIN || event.source !== window.opener || !event.data) return;
            if (event.data.type !== 'tf-migrate-payload') return;
            window.removeEventListener('message', onMsg);
            clearMigrateHash();
            try {
                const parsed = parseMigratePayload(event.data.payload);
                event.source.postMessage({ type: 'tf-migrate-ack' }, LEGACY_ORIGIN);
                openMigrateConfirm(parsed);
            } catch (err) {
                showToast(`無法讀取搬家資料：${err.message || err}`, { type: 'danger' });
            }
        };
        window.addEventListener('message', onMsg);
        try {
            window.opener.postMessage({ type: 'tf-migrate-ready' }, LEGACY_ORIGIN);
        } catch (e) {}
    }
}

function showDomainMigrateBanners() {
    if (!window.TimeFlowNotify || hadMigrateHashAtBoot) return;
    const h = getLocationInfo().hash;
    if (h.startsWith('#migrate') || h.startsWith('#share=')) return;

    if (isLegacySite()) {
        const hasData = hasMeaningfulAppData(appData, typeof localStorage !== 'undefined' ? localStorage : null);
        const alreadyMigrated = !!getLegacyMigratedAt();
        if (hasData && !alreadyMigrated) {
            TimeFlowNotify.showBanner(
                'domain-migrate',
                'TimeFlow 已搬到新網域 timeflow.arstwu.com，可一鍵把課表和設定帶過去。',
                { type: 'warning', actionLabel: '一鍵搬到新站', onAction: startExportToNewOrigin }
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
                    onAction: () => navigateAssign(NEW_URL)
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
        hadMigrateHashAtBoot = getLocationInfo().hash.startsWith('#migrate');
        checkMigrateHash();
        setTimeout(showDomainMigrateBanners, 0);
    });
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('hashchange', () => { checkMigrateHash(); });
}

// ── 對外公開（其他模組、HTML data-action、測試使用）──────────────
TimeFlow.expose('migrate', {
    isLegacySite, isNewSite, hasMeaningfulAppData, buildMigratePayload, parseMigratePayload,
    encodeMigratePayload, decodeMigratePayload, applyMigratedPayload,
    openMigrateModal, closeMigrateModal, confirmMigrateImport,
    startImportFromLegacy, startExportToNewOrigin, checkMigrateHash
});
})();
