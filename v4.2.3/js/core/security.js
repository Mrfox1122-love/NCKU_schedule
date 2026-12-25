// ============================================================
// 🛡️ Security Utils: XSS 防禦與字串清洗
// ============================================================

/**
 * HTML 字元實體編碼（僅用於字串要插入 HTML 內容或屬性時）
 */
function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function isGradePrivacyEnabled() {
    return document.body?.classList.contains('tf-privacy-mode') === true;
}

/**
 * 安全 URL 驗證（僅回傳乾淨合法的原始 URL，不混用 HTML escape）
 */
function sanitizeURL(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    try {
        const parsed = new URL(trimmed);
        // 嚴格限制僅允許 http: 與 https: 協定
        if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password) {
            return parsed.href;
        }
    } catch (e) {
        return '';
    }
    return '';
}

function renderCourseLink(rawUrl, label) {
    const safe = sanitizeURL(rawUrl);
    if (!safe) return '';
    const url = new URL(safe);
    const isOfficial = url.protocol === 'https:' && !url.port &&
        (url.hostname === 'ncku.edu.tw' || url.hostname.endsWith('.ncku.edu.tw'));
    const text = `${escapeHTML(label)}（${escapeHTML(url.host)}）↗`;
    const style = 'tf-btn tf-btn-sm tf-btn-secondary detail-url-btn';
    if (isOfficial) {
        return `<a class="${style}" href="${escapeHTML(safe)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    }
    return `<button type="button" class="${style}" data-url="${escapeHTML(safe)}" data-onclick="openCourseLink(this.dataset.url)">${text}</button>`;
}

function openCourseLink(rawUrl) {
    const safe = sanitizeURL(rawUrl);
    if (!safe) return;
    if (confirm(`即將開啟外部課程連結：\n${safe}\n\n請確認網域，再決定是否繼續。`)) {
        window.open(safe, '_blank', 'noopener,noreferrer');
    }
}

if (typeof window !== 'undefined') {
    window.escapeHTML = escapeHTML;
    window.sanitizeURL = sanitizeURL;
    window.renderCourseLink = renderCourseLink;
    window.openCourseLink = openCourseLink;
}
