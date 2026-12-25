// ============================================================
// 🔽 TimeFlow — 可搜尋的選單 (search-picker.js)
// ------------------------------------------------------------
// 用於找課的系所／學程、換系試算的學系、校園地圖的地點，取代瀏覽器內建的 <datalist>：它會用欄位現有的文字過濾清單（選過一個系所就看不到其他系所），
// 在手機上只會變成鍵盤上方的建議字，iPhone 只列 3 個而且不能滑。
//
// 欄位本身（<input readonly data-picker="清單 id">）只負責顯示與保存目前的值，點一下才開啟選單；
// 選項仍從同一個 <datalist> 讀取，所以清除篩選、帶入條件等既有程式照常設定 input.value 即可。
// 欄位屬性：data-picker-title 名稱；data-picker-all 空值那一列的文字（沒設時，有選值才列出「清除選擇」）；
// data-picker-keyword 允許直接使用輸入的文字，{q} 會換成該文字；<option data-search> 可補充別名（以 | 分隔）。
// 手機開啟時不會自動叫出鍵盤，點搜尋框才會。
// ============================================================

(function () {
let picker = null; // 開啟中的選單：{ input, root, panel, search, list, rows, active, observer }

/**
 * 依搜尋字產生選單列（純函式）
 * 沒有搜尋字：空值列＋所有選項；有搜尋字：符合的選項，allowKeyword 時最後可直接用這段文字（例如「電機」同時包含電機系與電機所）
 */
function buildPickerRows(options, keyword, { showEmpty = true, allowKeyword = true } = {}) {
    const raw = String(keyword || '').trim();
    const squash = s => String(s || '').toLowerCase().replace(/\s/g, '');
    const key = squash(raw);
    if (!key) return [...(showEmpty ? [{ kind: 'all', value: '' }] : []), ...options.map(o => ({ kind: 'option', ...o }))];
    // 名稱、代碼與每個別名分開比對；完全相符的（例如「資工」）排在部分相符的前面
    const terms = o => [o.value, o.code, ...String(o.search || '').split('|')].map(squash);
    const found = options.filter(o => terms(o).some(t => t.includes(key)));
    const exact = found.filter(o => terms(o).includes(key));
    const matched = [...exact, ...found.filter(o => !exact.includes(o))];
    const rows = matched.map(o => ({ kind: 'option', ...o }));
    if (allowKeyword && !matched.some(o => squash(o.value) === key)) rows.push({ kind: 'keyword', value: raw });
    return rows;
}

function readPickerOptions(input) {
    const source = document.getElementById(input.dataset.picker);
    return source ? [...source.options].map(o => ({ value: o.value, code: o.textContent.trim(), search: o.dataset.search || '' })) : [];
}

function renderPickerRows() {
    const { input, search, list } = picker;
    const { pickerAll, pickerKeyword } = input.dataset;
    const options = readPickerOptions(input);
    picker.rows = buildPickerRows(options, search.value, { showEmpty: !!(pickerAll || input.value), allowKeyword: !!pickerKeyword });
    list.innerHTML = picker.rows.map((row, i) => {
        const selected = row.value === input.value;
        const label = row.kind === 'all' ? (pickerAll || '清除選擇') : row.kind === 'keyword' ? pickerKeyword.split('{q}').join(row.value) : row.value;
        return `<div class="tf-picker-option${selected ? ' is-selected' : ''}" role="option" id="tfPickerOption${i}" data-index="${i}" aria-selected="${selected}">
            <span>${escapeHTML(label)}</span>${row.code ? `<span class="tf-picker-code">${escapeHTML(row.code)}</span>` : ''}
        </div>`;
    }).join('') + (options.length && picker.rows.length ? '' : `<div class="tf-picker-empty">${options.length ? '找不到符合的項目' : '清單載入中…'}</div>`);
    const selectedIndex = picker.rows.findIndex(row => row.value === input.value);
    setActivePickerRow(search.value.trim() ? 0 : Math.max(0, selectedIndex));
}

function setActivePickerRow(index) {
    const { list, rows, search } = picker;
    picker.active = Math.max(0, Math.min(index, rows.length - 1));
    list.querySelector('.is-active')?.classList.remove('is-active');
    const el = rows.length ? list.children[picker.active] : null;
    if (!el) { search.removeAttribute('aria-activedescendant'); return; }
    el.classList.add('is-active');
    search.setAttribute('aria-activedescendant', el.id);
    // 只捲動清單本身，不用 scrollIntoView，避免連帶捲動頁面
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
    }
}

function choosePickerRow(index) {
    const row = picker.rows[index];
    if (!row) return;
    const { input } = picker;
    closeSearchPicker();
    input.value = row.value;
    input.dispatchEvent(new Event('input', { bubbles: true })); // 觸發各頁面原本的處理
    input.dispatchEvent(new Event('change', { bubbles: true }));
}

function isSheetLayout() {
    return window.matchMedia('(max-width: 768px)').matches;
}

/** 桌機貼在欄位下方（空間不足時改到上方）；手機佔滿鍵盤以外的可見範圍 */
function positionPicker() {
    if (!picker) return;
    const { panel, input } = picker;
    if (isSheetLayout()) {
        const vv = window.visualViewport;
        const height = vv ? vv.height : window.innerHeight;
        panel.style.left = `${(vv ? vv.offsetLeft : 0) + 8}px`;
        panel.style.width = `${(vv ? vv.width : window.innerWidth) - 16}px`;
        panel.style.top = `${(vv ? vv.offsetTop : 0) + 8}px`;
        panel.style.height = `${height - 16}px`;
        panel.style.maxHeight = 'none';
        return;
    }
    const rect = input.getBoundingClientRect();
    const width = 300;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const maxHeight = Math.min(380, Math.max(below, above));
    const openUp = below < 240 && above > below;
    panel.style.width = `${width}px`;
    panel.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
    panel.style.height = `${maxHeight}px`;
    panel.style.maxHeight = '';
    panel.style.top = `${openUp ? rect.top - 4 - maxHeight : rect.bottom + 4}px`;
}

function onPickerKeydown(e) {
    // 不讓按鍵傳到頁面：Esc 只關選單，不會連篩選抽屜一起關
    e.stopPropagation();
    if (e.isComposing) return; // 注音選字中的 Enter、方向鍵
    if (e.key === 'Escape') { e.preventDefault(); closeSearchPicker(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActivePickerRow(picker.active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivePickerRow(picker.active - 1); }
    else if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); choosePickerRow(picker.active); }
    else if (e.key === 'Tab') {
        // 焦點留在選單內：搜尋框 ↔ 關閉鈕
        e.preventDefault();
        const close = picker.panel.querySelector('.tf-picker-close');
        (document.activeElement === picker.search ? close : picker.search).focus();
    }
}

function openSearchPicker(input) {
    if (picker) closeSearchPicker();
    const title = input.dataset.pickerTitle || '';
    const root = document.createElement('div');
    root.className = 'tf-picker-root';
    root.innerHTML = `
        <div class="tf-picker-panel" role="dialog" aria-modal="true" aria-label="選擇${escapeHTML(title)}" tabindex="-1">
            <div class="tf-picker-head">
                <input type="text" class="tf-picker-search" role="combobox" aria-expanded="true" aria-controls="tfPickerList" aria-autocomplete="list"
                    aria-label="搜尋${escapeHTML(title)}" placeholder="搜尋${escapeHTML(title)}" maxlength="40" autocomplete="off" spellcheck="false">
                <button type="button" class="tf-picker-close" aria-label="關閉">✕</button>
            </div>
            <div class="tf-picker-list" id="tfPickerList" role="listbox" aria-label="${escapeHTML(title)}"></div>
        </div>`;
    document.body.appendChild(root);
    const panel = root.querySelector('.tf-picker-panel');
    const search = root.querySelector('.tf-picker-search');
    const list = root.querySelector('.tf-picker-list');
    picker = { input, root, panel, search, list, rows: [], active: 0, observer: null };

    positionPicker();
    renderPickerRows();
    input.setAttribute('aria-expanded', 'true');

    root.addEventListener('click', e => {
        // 選單在 body 底下，點擊不必再傳給頁面上「點外面就關閉」的處理
        e.stopPropagation();
        const option = e.target.closest('.tf-picker-option');
        if (option) choosePickerRow(Number(option.dataset.index));
        else if (e.target === root || e.target.closest('.tf-picker-close')) closeSearchPicker();
    });
    root.addEventListener('keydown', onPickerKeydown);
    search.addEventListener('input', renderPickerRows);
    window.addEventListener('resize', positionPicker);
    window.visualViewport?.addEventListener('resize', positionPicker);
    window.visualViewport?.addEventListener('scroll', positionPicker);

    // 課程資料還在下載時就打開：清單填好後自動更新
    const source = document.getElementById(input.dataset.picker);
    if (source) {
        picker.observer = new MutationObserver(renderPickerRows);
        picker.observer.observe(source, { childList: true });
    }

    // 觸控裝置先讓人滑清單，不主動叫出鍵盤
    (window.matchMedia('(pointer: coarse)').matches ? panel : search).focus({ preventScroll: true });
}

function closeSearchPicker() {
    if (!picker) return;
    const { input, root, observer } = picker;
    observer?.disconnect();
    window.removeEventListener('resize', positionPicker);
    window.visualViewport?.removeEventListener('resize', positionPicker);
    window.visualViewport?.removeEventListener('scroll', positionPicker);
    picker = null;
    root.remove();
    input.setAttribute('aria-expanded', 'false');
    input.focus({ preventScroll: true });
}

function initSearchPickers() {
    document.querySelectorAll('input[data-picker]').forEach(input => {
        input.addEventListener('click', () => openSearchPicker(input));
        input.addEventListener('keydown', e => {
            if (!['Enter', ' ', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            openSearchPicker(input);
        });
    });
}

document.addEventListener('DOMContentLoaded', initSearchPickers);

// ── 對外公開（測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('searchPicker', { buildPickerRows });
})();
