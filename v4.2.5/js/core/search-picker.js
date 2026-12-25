// ============================================================
// 🔽 TimeFlow — 全站共用的選單 (search-picker.js)
// ------------------------------------------------------------
// 一、用於找課的系所／學程、換系試算的學系、校園地圖的地點，取代瀏覽器內建的 <datalist>：
// 它會用欄位現有的文字過濾清單（選過一個系所就看不到其他系所），在手機上只會變成鍵盤上方的建議字，iPhone 只列 3 個而且不能滑。
//
// 欄位本身（<input readonly data-picker="清單 id">）只負責顯示與保存目前的值，點一下才開啟選單；
// 選項仍從同一個 <datalist> 讀取，所以清除篩選、帶入條件等既有程式照常設定 input.value 即可。
// 欄位屬性：data-picker-title 名稱；data-picker-all 空值那一列的文字（沒設時，有選值才列出「清除選擇」）；
// data-picker-keyword 允許直接使用輸入的文字，{q} 會換成該文字；<option data-search> 可補充別名（以 | 分隔）。
// 手機開啟時不會自動叫出鍵盤，點搜尋框才會。
//
// 二、全站的 <select> 也由這裡接管（事件委派，動態產生的也適用）：欄位、選項與 onchange 照原本的寫法，
// 只是攔下瀏覽器內建的選單，改開同一個面板。選項超過 SEARCH_MIN 個才顯示搜尋框。
// ============================================================

(function () {
const SEARCH_MIN = 20;
let picker = null; // 開啟中的選單：{ input, isSelect, compact（沒有搜尋框）, byTouch, root, panel, search, list, rows, active, observer }

/**
 * 依搜尋字產生選單列（純函式）
 * 沒有搜尋字：空值列＋所有選項；有搜尋字：符合的選項，allowKeyword 時最後可直接用這段文字（例如「電機」同時包含電機系與電機所）
 */
function buildPickerRows(options, keyword, { showEmpty = true, allowKeyword = true } = {}) {
    const raw = String(keyword || '').trim();
    const squash = s => String(s || '').toLowerCase().replace(/\s/g, '');
    const key = squash(raw);
    if (!key) return [...(showEmpty ? [{ kind: 'all', value: '' }] : []), ...options.map(o => ({ kind: 'option', ...o }))];
    // 名稱、代碼與每個別名分開比對；依序列出完全相符（例如「資工」）、名稱相符、只有別名或學院相符的
    const terms = o => [o.label ?? o.value, o.code, ...String(o.search || '').split('|')].map(squash);
    const found = options.filter(o => terms(o).some(t => t.includes(key)));
    const rank = o => (terms(o).includes(key) ? 0 : terms(o)[0].includes(key) ? 1 : 2);
    const matched = found.map(o => [rank(o), o]).sort((a, b) => a[0] - b[0]).map(([, o]) => o);
    const rows = matched.map(o => ({ kind: 'option', ...o }));
    if (allowKeyword && !matched.some(o => squash(o.value) === key)) rows.push({ kind: 'keyword', value: raw });
    return rows;
}

function readPickerOptions(input) {
    if (input.tagName === 'SELECT') {
        return [...input.options].filter(o => !o.disabled && !o.hidden).map(o => {
            const group = o.parentElement.tagName === 'OPTGROUP' ? o.parentElement.label : '';
            return { value: o.value, label: o.text, index: o.index, code: '', search: group, group };
        });
    }
    const source = document.getElementById(input.dataset.picker);
    return source ? [...source.options].map(o => ({ value: o.value, code: o.textContent.trim(), search: o.dataset.search || '' })) : [];
}

function renderPickerRows() {
    const { input, isSelect, search, list } = picker;
    const { pickerAll, pickerKeyword } = input.dataset;
    const options = readPickerOptions(input);
    picker.rows = buildPickerRows(options, search.value, { showEmpty: !isSelect && !!(pickerAll || input.value), allowKeyword: !!pickerKeyword });
    const isSelected = row => (isSelect ? row.index === input.selectedIndex : row.value === input.value);
    list.innerHTML = picker.rows.map((row, i) => {
        const selected = isSelected(row);
        const heading = row.group && row.group !== picker.rows[i - 1]?.group ? `<div class="tf-picker-group" role="presentation">${escapeHTML(row.group)}</div>` : '';
        const label = row.kind === 'all' ? (pickerAll || '清除選擇') : row.kind === 'keyword' ? pickerKeyword.split('{q}').join(row.value) : (row.label ?? row.value);
        return `${heading}<div class="tf-picker-option${selected ? ' is-selected' : ''}" role="option" id="tfPickerOption${i}" data-index="${i}" aria-selected="${selected}">
            <span>${escapeHTML(label)}</span>${row.code ? `<span class="tf-picker-code">${escapeHTML(row.code)}</span>` : ''}
        </div>`;
    }).join('') + (options.length && picker.rows.length ? '' : `<div class="tf-picker-empty">${options.length ? '找不到符合的項目' : isSelect ? '目前沒有可選的項目' : '清單載入中…'}</div>`);
    const selectedIndex = picker.rows.findIndex(isSelected);
    setActivePickerRow(search.value.trim() ? 0 : Math.max(0, selectedIndex));
}

function setActivePickerRow(index) {
    const { list, rows, search } = picker;
    picker.active = Math.max(0, Math.min(index, rows.length - 1));
    list.querySelector('.is-active')?.classList.remove('is-active');
    const el = list.querySelector(`[data-index="${picker.active}"]`);
    if (!el) { search.removeAttribute('aria-activedescendant'); list.removeAttribute('aria-activedescendant'); return; }
    el.classList.add('is-active');
    search.setAttribute('aria-activedescendant', el.id);
    list.setAttribute('aria-activedescendant', el.id);
    // 只捲動清單本身，不用 scrollIntoView，避免連帶捲動頁面
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
    }
}

function choosePickerRow(index) {
    const row = picker.rows[index];
    if (!row) return;
    const { input, isSelect } = picker;
    closeSearchPicker();
    if (isSelect) {
        if (input.selectedIndex === row.index) return; // 和內建選單一樣，沒有改變就不觸發
        input.selectedIndex = row.index;
    } else {
        input.value = row.value;
    }
    input.dispatchEvent(new Event('input', { bubbles: true })); // 觸發各頁面原本的處理
    input.dispatchEvent(new Event('change', { bubbles: true }));
}

function isSheetLayout() {
    return window.matchMedia('(max-width: 768px)').matches;
}

/** 桌機貼在欄位下方（空間不足時改到上方）；手機佔滿鍵盤以外的可見範圍，選項少的貼在畫面底部 */
function positionPicker() {
    if (!picker) return;
    const { panel, input, compact } = picker;
    panel.style.bottom = 'auto';
    if (isSheetLayout() && compact) {
        Object.assign(panel.style, {
            left: '8px', top: 'auto', width: 'calc(100% - 16px)', height: 'auto', maxHeight: '75%',
            bottom: 'calc(8px + env(safe-area-inset-bottom, 0px))'
        });
        return;
    }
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
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const maxHeight = Math.min(380, Math.max(below, above));
    const openUp = below < 240 && above > below;
    if (compact) {
        // 寬度至少和欄位一樣，高度依選項數量
        Object.assign(panel.style, { width: 'max-content', minWidth: `${Math.max(rect.width, 120)}px`, maxWidth: '340px', height: 'auto', maxHeight: `${maxHeight}px` });
    } else {
        Object.assign(panel.style, { width: '300px', minWidth: '', maxWidth: '', height: `${maxHeight}px`, maxHeight: '' });
    }
    panel.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - panel.offsetWidth - 8))}px`;
    panel.style.top = `${openUp ? rect.top - 4 - panel.offsetHeight : rect.bottom + 4}px`;
}

function onPickerKeydown(e) {
    // 不讓按鍵傳到頁面：Esc 只關選單，不會連篩選抽屜一起關
    e.stopPropagation();
    if (e.isComposing) return; // 注音選字中的 Enter、方向鍵
    if (e.key === 'Escape') { e.preventDefault(); closeSearchPicker(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActivePickerRow(picker.active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivePickerRow(picker.active - 1); }
    else if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); choosePickerRow(picker.active); }
    else if (picker.compact && e.key === ' ') { e.preventDefault(); choosePickerRow(picker.active); }
    else if (picker.compact && e.key === 'Tab') closeSearchPicker(); // 焦點回到欄位後，由瀏覽器移到下一個
    else if (picker.compact && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // 沒有搜尋框時，打第一個字跳到符合的選項
        const { rows, active } = picker;
        const order = [...rows.keys()].map(i => (active + 1 + i) % rows.length);
        const hit = order.find(i => String(rows[i].label).toLowerCase().startsWith(e.key.toLowerCase()));
        if (hit !== undefined) setActivePickerRow(hit);
    }
    else if (e.key === 'Tab') {
        // 焦點留在選單內：搜尋框 ↔ 關閉鈕
        e.preventDefault();
        const close = picker.panel.querySelector('.tf-picker-close');
        (document.activeElement === picker.search ? close : picker.search).focus();
    }
}

/** 選單標題：取欄位的 aria-label 或 <label> 文字（label 可能包住欄位，要先去掉欄位本身） */
function getPickerTitle(input) {
    const named = input.dataset.pickerTitle || input.getAttribute('aria-label');
    if (named) return named;
    const label = input.labels?.[0]?.cloneNode(true);
    label?.querySelectorAll('select, input, button').forEach(n => n.remove());
    return (label?.textContent || '').replace(/\s+/g, ' ').trim().replace(/[：:*]+$/, '') || input.title || '選項';
}

function openSearchPicker(input, { byTouch = false } = {}) {
    if (picker) closeSearchPicker();
    const isSelect = input.tagName === 'SELECT';
    const compact = isSelect && input.options.length <= SEARCH_MIN;
    const title = getPickerTitle(input);
    const root = document.createElement('div');
    root.className = 'tf-picker-root';
    root.innerHTML = `
        <div class="tf-picker-panel${compact ? ' is-compact' : ''}" role="dialog" aria-modal="true" aria-label="選擇${escapeHTML(title)}" tabindex="-1">
            <div class="tf-picker-head">
                <span class="tf-picker-title" aria-hidden="true">${escapeHTML(title)}</span>
                <input type="text" class="tf-picker-search" role="combobox" aria-expanded="true" aria-controls="tfPickerList" aria-autocomplete="list"
                    aria-label="搜尋${escapeHTML(title)}" placeholder="搜尋${escapeHTML(title)}" maxlength="40" autocomplete="off" spellcheck="false">
                <button type="button" class="tf-picker-close" aria-label="關閉">✕</button>
            </div>
            <div class="tf-picker-list" id="tfPickerList" role="listbox" tabindex="-1" aria-label="${escapeHTML(title)}"></div>
        </div>`;
    document.body.appendChild(root);
    const panel = root.querySelector('.tf-picker-panel');
    const search = root.querySelector('.tf-picker-search');
    const list = root.querySelector('.tf-picker-list');
    picker = { input, isSelect, compact, byTouch, root, panel, search, list, rows: [], active: 0, observer: null };

    renderPickerRows();
    positionPicker();
    setActivePickerRow(picker.active); // 高度確定後，再捲到目前的選項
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
    const source = isSelect ? input : document.getElementById(input.dataset.picker);
    if (source) {
        picker.observer = new MutationObserver(renderPickerRows);
        picker.observer.observe(source, { childList: true });
    }

    // 觸控裝置先讓人滑清單，不主動叫出鍵盤
    (compact ? list : window.matchMedia('(pointer: coarse)').matches ? panel : search).focus({ preventScroll: true });
}

function closeSearchPicker() {
    if (!picker) return;
    const { input, isSelect, byTouch, root, observer } = picker;
    observer?.disconnect();
    window.removeEventListener('resize', positionPicker);
    window.visualViewport?.removeEventListener('resize', positionPicker);
    window.visualViewport?.removeEventListener('scroll', positionPicker);
    picker = null;
    root.remove();
    input.setAttribute('aria-expanded', 'false');
    // iPhone 上用程式聚焦 <select> 可能又叫出內建選單，觸控開啟的就不還原焦點
    if (!(isSelect && byTouch)) input.focus({ preventScroll: true });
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

// ── 接管 <select> ──

/** 事件發生在哪個單選下拉欄位（含點到它的 <label> 文字）；不是就回傳 null */
function selectFromEvent(e, includeLabel) {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return null;
    let select = target.closest('select');
    if (!select && includeLabel && !target.closest('button, a, input, textarea')) select = target.closest('label')?.control;
    if (!select || select.tagName !== 'SELECT' || select.disabled || select.multiple || select.size > 1) return null;
    return select;
}

function initSelectPickers() {
    // 滑鼠：在 mousedown 擋下內建選單，click 時開自己的
    document.addEventListener('mousedown', e => {
        if (e.button === 0 && selectFromEvent(e)) e.preventDefault();
    }, true);
    document.addEventListener('click', e => {
        const select = selectFromEvent(e, true);
        if (!select) return;
        e.preventDefault(); // 點到 label 時，不讓瀏覽器再去聚焦／點擊欄位
        openSearchPicker(select);
    }, true);

    // 觸控：手機的內建選單由輕觸產生的點擊叫出，在 touchend 取消就不會出現；手指有移動代表在捲動，不處理
    let start = null;
    document.addEventListener('touchstart', e => {
        const t = e.touches[0];
        start = e.touches.length === 1 && selectFromEvent(e) ? { x: t.clientX, y: t.clientY } : null;
    }, { capture: true, passive: true });
    document.addEventListener('touchend', e => {
        const from = start;
        start = null;
        const select = from && e.cancelable && selectFromEvent(e);
        if (!select) return;
        const t = e.changedTouches[0];
        if (Math.hypot(t.clientX - from.x, t.clientY - from.y) > 10) return;
        e.preventDefault();
        openSearchPicker(select, { byTouch: true });
    }, { capture: true, passive: false });

    document.addEventListener('keydown', e => {
        if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key) || e.ctrlKey || e.metaKey) return;
        const select = selectFromEvent(e);
        if (!select) return;
        e.preventDefault();
        openSearchPicker(select);
    }, true);
}

document.addEventListener('DOMContentLoaded', () => {
    initSearchPickers();
    initSelectPickers();
});

// ── 對外公開（測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('searchPicker', { buildPickerRows });
})();
