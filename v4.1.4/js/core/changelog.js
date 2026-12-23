// ============================================================
// 📝 TimeFlow — 更新日誌 (changelog.js)
// ------------------------------------------------------------
// 發布新版前，在 CHANGELOG 最前面加一筆；第一筆會標示「最新」並顯示為目前版本。
// 內容以純文字撰寫，用 `反引號` 包住的部分會顯示成程式碼樣式。
// 設定頁第一次展開更新日誌時才產生畫面。
// ============================================================

(function () {
const CHANGELOG = [
    {
        version: 'v4.1.4', date: '2026.12.23',
        items: [
            '新增限修條件檢查：依你的科系與年級，在找課、候選課、排入視窗標出「可能不能選」的課，找課可勾選「只看我能選的」；通識推薦不再列出限修不符的課。',
            '新增選課清單：列出這學期已排與候選課的系號-序號、時段與限修提醒，可一鍵複製。',
            '規劃頁新增選課倒數，顯示下一個選課階段還有幾天，點一下看完整時程。',
            '電腦版課表的衝堂課程改為上下堆疊，課名不再被切成一個字。'
        ]
    },
    {
        version: 'v4.1.3', date: '2026.12.23',
        items: [
            '手機課表的重疊課程改為上下堆疊，課名與教室不再被擠成一字一行或切掉。',
            '修正多個單位合開的課被誤標為外系（例如電機系「電路學（一）」、企管系「管理學」）。'
        ]
    },
    {
        version: 'v4.1.2', date: '2026.12.23',
        items: [
            '更新 115-2 通識課資料，修正 10 門課顯示相反的限修條件（例如「限非文學院」誤為「限文學院」）。',
            '補回過長而被截斷的備註、先修科目與限修條件，115-2 與歷年資料皆已更新。'
        ]
    },
    {
        version: 'v4.1.1', date: '2026.12.22',
        items: [
            '智慧排課可將候選課標為「必排」優先排入，已修過的課會標示並預設不勾選，暫定課預設不佔時段。',
            '智慧排課不再列出只少一兩門課的重複建議，並說明課程無法排入的原因。',
            '課表方案的草稿在關閉視窗後會保留，捨棄未儲存的修改前會先詢問。',
            '「今天的課」加入個人行程，手機與平板可從課表上方開啟排課工具。'
        ]
    },
    {
        version: 'v4.1.0', date: '2026.12.21',
        items: [
            '規劃頁新增課表方案 A／B／C、智慧排課與個人行程，可比較方案並避開衝堂。',
            '修課統計移至課表側欄，左側導覽列可收合，候選課可點選預覽。',
            '新增成績頁，設定頁改為分類收合，畢業檢核提示改用中性色彩。'
        ]
    },
    {
        version: 'v4.0.8', date: '2026.12.21',
        items: [
            '設定頁新增可收合的「更新日誌」區域，完整回溯自 `v1.0.0` 至今的演進紀錄。',
            '介面色彩主題與更新日誌改為關閉設定頁後自動收起，避免每次開啟時頁面過長。',
            '新增「115-2 選課時程」彈窗（可由「找課」頁與「設定」頁開啟）。'
        ]
    },
    {
        version: 'v4.0.7', date: '2026.12.20',
        items: [
            '修正 PWA `start_url` 與離線導覽 fallback，確保離線或從主畫面開啟時正常載入。'
        ]
    },
    {
        version: 'v4.0.6', date: '2026.12.17',
        items: [
            '修正各系必選修規則判斷。',
            '找課功能支援自動辨識「選修－必選」，並還原歷年資料的必選標記。'
        ]
    },
    {
        version: 'v4.0.5', date: '2026.12.16',
        items: [
            '更新 115-2 開課資料，並將 115-1 納入歷年查詢資料庫。',
            '修正課程資料解析規則。'
        ]
    },
    {
        version: 'v4.0.4', date: '2026.12.15',
        items: [
            '修正各學系必選修與畢業學分計算規則，並補齊自動化回歸測試。'
        ]
    },
    {
        version: 'v4.0.3', date: '2026.12.09',
        items: [
            '全新推出 12 款漸層色彩主題（6 款深色、6 款淺色）與漸層介面風格。',
            '保留舊版主題名稱自動相容對應，並支援「跟隨系統」深淺色切換。'
        ]
    },
    {
        version: 'v4.0.2', date: '2026.12.07',
        items: [
            '新增跨網域資料搬家工具（`github.io` ⇄ `arstwu.com`），可安全移轉課表與設定。'
        ]
    },
    {
        version: 'v4.0.1', date: '2026.11.25',
        items: [
            '新增課表分享連結功能與行動版課表顯示最佳化。',
            '整理模組相依性與 store 統一存檔重繪機制，提升穩定度。'
        ]
    },
    {
        version: 'v3.6.7', date: '2026.11.16',
        items: [
            '排程檢查支援衝堂換班與開課資料校正，並加入備份提醒。',
            '課程地圖列出校定必修與通識缺口。'
        ]
    },
    {
        version: 'v3.6.5 – v3.6.6', date: '2026.11.16',
        items: [
            '課程地圖新增一鍵排入未排必修功能與新手引導流程。',
            '簡化新手引導介面，移除多餘 Emoji。'
        ]
    },
    {
        version: 'v3.6.4', date: '2026.11.14',
        items: [
            '找課頁面新增學分學程搜尋與篩選功能。'
        ]
    },
    {
        version: 'v3.6.3', date: '2026.11.14',
        items: [
            '成績報表重做列印／存為 PDF 版面，並新增匯出 Excel 功能。'
        ]
    },
    {
        version: 'v3.6.0 – v3.6.2', date: '2026.11.11–13',
        items: [
            '新增選課志願序模擬、通識選課推薦，先修預警支援手動忽略。',
            '所有腳本改用 `defer` 平行下載並依序執行，加速首次載入。',
            '加強資安防護：事件處理白名單化、收緊 CSP、補齊表單正規化與外連檢查。'
        ]
    },
    {
        version: 'v3.5.3', date: '2026.11.11',
        items: [
            '移除 CSP `script-src` 與 `style-src` 的 `unsafe-inline`，並補完無障礙操作支援。',
            '新增 GitHub Actions 自動化測試流程、發布腳本 `tools/release.py` 與匯入匯出／轉系測試。'
        ]
    },
    {
        version: 'v3.5.2', date: '2026.11.11',
        items: [
            'Service Worker 安裝時不預先快取大型課程資料，補上彈窗焦點管理與鍵盤操作。',
            '新增自動化測試，並修正藥學系學分與衝堂合併顯示。'
        ]
    },
    {
        version: 'v3.5.1', date: '2026.10.29',
        items: [
            '找課補足改為就地找課視窗，不再需要切換頁面。'
        ]
    },
    {
        version: 'v3.5.0', date: '2026.10.29',
        items: [
            '新增學分學程檢核、刪除課程可復原、新版本提示與「跟隨系統」主題切換。'
        ]
    },
    {
        version: 'v3.4.3', date: '2026.10.27',
        items: [
            '地圖彈窗找課後自動關閉，先修地圖支援雙擊跳至對應學期。',
            '補齊完整 `README` 功能介紹、使用方式與資料維護說明。'
        ]
    },
    {
        version: 'v3.4.2', date: '2026.10.27',
        items: [
            '課程地圖全面改用成大 9 大學院各學系官方必修科目表，並排除該屆已非必修課程（可自行隱藏）。',
            '歷年課程依班別分開列出，避免不同教師與時段的同名課程混在一起。'
        ]
    },
    {
        version: 'v3.4.1', date: '2026.10.27',
        items: [
            '新增先修課程地圖與課程地圖檢視。'
        ]
    },
    {
        version: 'v3.4.0', date: '2026.10.27',
        items: [
            '新增轉系／雙主修試算與轉系套用功能。',
            '新增候選課程比較與課程資料一鍵更新流程。'
        ]
    },
    {
        version: 'v3.3.6', date: '2026.10.27',
        items: [
            '改版找課補足、排程檢查、研究所修業時程與匯出課表圖片。',
            '候選清單顯示課程來源，找課類別篩選依學制切換選項。'
        ]
    },
    {
        version: 'v3.3.4 – v3.3.5', date: '2026.10.26',
        items: [
            '研究所畢業檢核擴充至全校所別，並區分本所必修／本所選修與修正找課判斷。'
        ]
    },
    {
        version: 'v3.3.2 – v3.3.3', date: '2026.10.25',
        items: [
            '碩士班畢業檢核新增自訂所別，並更新設定中的「資料來源與法規依據」。',
            '找課接上 111-1～114-2 歷年開課資料，排入學期依入學學年自動對應學年期。'
        ]
    },
    {
        version: 'v3.3.0', date: '2026.10.24',
        items: [
            '新增碩士班畢業檢核與碩班檢核報表。',
            '找課接上 115-1 真實課程資料，新增系所、年級、節次篩選與排除衝堂，並自動產生先修規則。'
        ]
    },
    {
        version: 'v3.2.8', date: '2026.10.24',
        items: [
            '統一使用 `security.js` 的 `escapeHTML` 防護 XSS，正式納入 Git 版本管理。'
        ]
    },
    {
        version: 'v3.2.7', date: '2026.09.04',
        items: [
            '將 `chart.min.js` 與 `html2canvas.min.js` 改為本機內建，降低外部 CDN 依賴並提升離線穩定度。'
        ]
    },
    {
        version: 'v3.2.3 – v3.2.4', date: '2026.09.01',
        items: [
            '新增 `security.js` 安全防護層與惡意資料測試集。'
        ]
    },
    {
        version: 'v3.2.2', date: '2026.09.01',
        items: [
            '支援 PWA 離線安裝（新增 `manifest.webmanifest`、`sw.js` 與圖示）。',
            '設定頁新增「常見問題 (FAQ)」彈窗與頁尾版本號顯示。'
        ]
    },
    {
        version: 'v3.2.1', date: '2026.08.30',
        items: [
            '新增 `store.js` 狀態管理基礎模組。'
        ]
    },
    {
        version: 'v3.2.0', date: '2026.08.30',
        items: [
            '將畢業檢核規則模組化拆分至 9 大學院專屬檔案（`rules-data/`）。'
        ]
    },
    {
        version: 'v3.1.0 – v3.1.5', date: '2026.08.24',
        items: [
            '新增先修／擋修檢核引擎（`prerequisite.js`、`prerequisite-rules.js`）並持續修正細節。'
        ]
    },
    {
        version: 'v3.0.3', date: '2026.08.23',
        items: [
            '專案架構重構（拆分 `core/`、`course/`、`discover/`、`graduation/`、`schedule/`、`analytics/`）。',
            '新增系統設定彈窗、色彩主題切換、候選課程庫、圖片匯出與課程資料庫模組。'
        ]
    },
    {
        version: 'v3.0.0 – v3.0.2', date: '2026.08.22–23',
        items: [
            '轉型為「TimeFlow - 成大生修課與畢業規劃系統」，新增「找課」頁面，聚焦排課與畢業規劃。'
        ]
    },
    {
        version: 'v2.1.0', date: '2026.08.22',
        items: [
            '新增課表衝堂偵測引擎（`conflict.js`）。'
        ]
    },
    {
        version: 'v2.0.1 – v2.0.3', date: '2026.08.19',
        items: [
            '導入設計系統分層樣式（`tokens.css`、`components.css`）與向量圖示模組 `icons.js`。'
        ]
    },
    {
        version: 'v2.0.0', date: '2026.08.19',
        items: [
            '正式更名為「TimeFlow - 個人專屬課表與時間導航系統」，進行核心介面改版。'
        ]
    },
    {
        version: 'v1.0.0 – v1.1.0', date: '2026.08.17–18',
        items: [
            '專案初版上線（「個人專屬課表與畢業學分導航系統」），實作排課表、課程編輯、成績計算、報表與畢業學分檢核功能。'
        ]
    }
];

function renderChangelog() {
    const panel = document.getElementById('changelogPanel');
    if (!panel || panel.childElementCount) return;
    const text = item => escapeHTML(item).replace(/`([^`]+)`/g, '<code>$1</code>');
    panel.innerHTML = CHANGELOG.map((entry, i) => `
        <div class="changelog-entry${i ? '' : ' is-latest'}">
            <div class="changelog-entry-head">
                <div class="changelog-version-group">
                    <span class="changelog-version">${escapeHTML(entry.version)}</span>
                    ${i ? '' : '<span class="changelog-latest-tag">最新</span>'}
                </div>
                <span class="changelog-date">${escapeHTML(entry.date)}</span>
            </div>
            <ul class="changelog-list">${entry.items.map(item => `<li>${text(item)}</li>`).join('')}</ul>
        </div>`).join('');
}

window.addEventListener('DOMContentLoaded', () => {
    const badge = document.getElementById('changelogCurrent');
    if (badge) badge.textContent = '目前 ' + CHANGELOG[0].version;
});

TimeFlow.expose('changelog', { CHANGELOG, renderChangelog });
})();
