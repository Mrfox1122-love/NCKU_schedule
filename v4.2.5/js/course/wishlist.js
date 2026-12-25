// ============================================================
// 🌟 Wishlist 課程候選庫管理模組 (TimeFlow v4.2.5 - Fully XSS Secured)
// ============================================================

(function () {
let currentWishlistFilter = 'current';

function saveToWishlistFromForm() {
    const name = document.getElementById('courseName').value.trim();
    if (!name) {
        alert('請先填寫課程名稱再存入候選庫！');
        return;
    }

    const credits = parseFloat(document.getElementById('courseCredits').value) || 0;
    const type = document.getElementById('courseType').value;
    const teacher = document.getElementById('courseTeacher').value.trim();
    const room = document.getElementById('courseRoom').value.trim();
    const rawColor = document.getElementById('courseColor').value || '#2563eb';
    const color = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : '#2563eb';
    const textColor = (typeof getContrastTextColor === 'function') ? getContrastTextColor(color) : '#ffffff';
    const notes = document.getElementById('courseNotes').value.trim();
    const frequency = document.getElementById('courseFrequency') ? document.getElementById('courseFrequency').value : 'weekly';
    const isNoSchedule = document.getElementById('courseNoSchedule') ? document.getElementById('courseNoSchedule').checked : false;

    const finalSlots = isNoSchedule ? [] : (formSlotsState || []).map(item => ({
        day: parseInt(item.day, 10) || 1,
        periods: (typeof expandPeriods === 'function')
            ? expandPeriods(item.startPeriod, item.endPeriod)
            : [String(item.startPeriod)]
    }));

    const existingCourse = currentEditingId
        ? (appData.semesters[appData.currentSemester]?.find(c => String(c.id) === String(currentEditingId)) || null)
        : null;

    const rawWishItem = {
        id: Date.now(),
        code: existingCourse?.code || '',
        name: name,
        credits: credits,
        type: type,
        teacher: teacher,
        room: room,
        color: color,
        textColor: textColor,
        isNoSchedule: isNoSchedule,
        slots: finalSlots,
        notes: notes,
        semester: appData.currentSemester,
        frequency: frequency,
        overrides: {}
    };
    if (existingCourse) {
        if (existingCourse.catalogId) rawWishItem.catalogId = existingCourse.catalogId;
        if (existingCourse.dept) rawWishItem.dept = existingCourse.dept;
        if (existingCourse.deptSeq) rawWishItem.deptSeq = existingCourse.deptSeq;
        if (existingCourse.source) rawWishItem.source = existingCourse.source;
    }
    const wishItem = (typeof normalizeCourseData === 'function')
        ? { ...normalizeCourseData(rawWishItem), semester: appData.currentSemester }
        : rawWishItem;

    if (!appData.wishlist) appData.wishlist = [];
    appData.wishlist.push(wishItem);
    TimeFlowStore.save();
    if (typeof cancelEdit === 'function') cancelEdit();
    renderWishlist();
    alert('已成功加入課程候選庫！');
}

// 用獨立識別碼比對，避免候選與已排課程的原始 ID 相同。
function analyzeWishlistPreview(item) {
    const scheduled = (appData.semesters[appData.currentSemester] || []).concat(getPersonalEvents());
    const course = { ...item, id: 'wishlist-preview', isTentative: false };
    const result = ConflictEngine.detect([...scheduled, course], 'semester');
    const conflicts = result.allConflicts.filter(c => c.courses.some(other => other.id === course.id));
    const credits = scheduled.reduce((sum, c) => sum + (c.isTentative ? 0 : Number(c.credits) || 0), 0);
    const duplicate = isCourseAlreadyInSemester(item, appData.currentSemester);
    return { course, conflicts, credits, duplicate, projected: credits + (duplicate ? 0 : Number(item.credits) || 0) };
}

let activePreviewButton = null;

function clearWishlistPreview(redraw = true) {
    if (!activePreviewButton) return;
    activePreviewButton.setAttribute('aria-pressed', 'false');
    activePreviewButton = null;
    const summary = document.getElementById('wishlistPreview');
    summary.hidden = true;
    summary.replaceChildren();
    if (redraw) renderScheduleGrids();
}

function toggleWishlistPreview(item, button) {
    if (activePreviewButton === button) {
        clearWishlistPreview();
        return;
    }
    clearWishlistPreview(false);
    const preview = analyzeWishlistPreview(item);
    const { course, credits, projected, conflicts, duplicate } = preview;
    const summary = document.getElementById('wishlistPreview');
    const names = new Set(conflicts.flatMap(c => c.courses.filter(o => o.id !== course.id).map(o => o.name)));
    const timed = course.slots?.some(s => s.periods?.length);
    const status = duplicate ? '已在本學期課表' : !timed ? '無固定時段'
        : names.size ? (conflicts.some(c => c.severity === 'hard') ? '衝堂：' : '暫定時段重疊：') + [...names].join('、')
        : '無衝堂';
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = '預覽 · ' + item.name;
    const detail = document.createElement('span');
    detail.textContent = status + (duplicate ? '' : ' ｜ ' + credits + ' → ' + projected + ' 學分');
    info.append(title, detail);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'tf-btn-action tf-btn-tool';
    close.textContent = '結束預覽';
    close.onclick = () => {
        clearWishlistPreview();
        button.focus();
    };
    summary.append(info);
    if (!duplicate && !conflicts.some(c => c.severity === 'hard')) {
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'tf-btn-action tf-btn-grade';
        add.textContent = '＋ 排入';
        add.onclick = () => addWishlistToSchedule(item.id);
        summary.append(add);
    }
    summary.append(close);
    summary.classList.toggle('is-conflict', names.size > 0 && !duplicate);
    summary.hidden = false;
    activePreviewButton = button;
    button.setAttribute('aria-pressed', 'true');
    if (timed && !duplicate) setScheduleViewType('grid');
    renderScheduleGrids(duplicate ? null : preview);
    if (window.matchMedia('(max-width: 1024px)').matches) summary.scrollIntoView({ block: 'start' });
}

function renderWishlist() {
    clearWishlistPreview();
    const container = document.getElementById('wishlistContainer');
    const countBadge = document.getElementById('wishlistCount');
    if (!container) return;

    let list = appData.wishlist || [];

    if (currentWishlistFilter === 'current') {
        list = list.filter(w => !w.semester || w.semester === appData.currentSemester);
    }

    if (countBadge) countBadge.innerText = list.length;
    if (list.length === 0) {
        container.innerHTML = `<div class="wishlist-empty">尚無候選課程
            <button type="button" class="tf-btn-action tf-btn-grade" data-onclick="switchView('discover')">前往找課</button></div>`;
        return;
    }

    container.innerHTML = list.map(item => {
        // 🛡️ 時段字串安全轉義（防止惡意 period 標籤注入）
        const slotText = (item.slots || []).map(s => {
            const dayName = (dayNames && dayNames[s.day]) ? escapeHTML(dayNames[s.day]) : escapeHTML(String(s.day));
            const periodsStr = (s.periods || []).map(p => escapeHTML(String(p))).join('-');
            return `週${dayName} ${periodsStr}`;
        }).join('、');

        const semTag = escapeHTML(item.semester || '通用');
        const origin = getWishlistOrigin(item);
        const originText = [origin.dept, origin.deptSeq || item.code].filter(Boolean).map(escapeHTML).join(' · ');
        const safeName = escapeHTML(item.name);
        const safeTeacher = escapeHTML(item.teacher);
        const safeType = escapeHTML(item.type);
        const safeRoom = escapeHTML(item.room);
        const cleanId = (typeof item.id === 'number' || /^\d+$/.test(item.id)) ? Number(item.id) : Date.now();

        return `
            <div class="tf-wishlist-card">
                <button type="button" class="tf-wish-preview" aria-pressed="false" aria-controls="wishlistPreview">
                    <span class="wishlist-course-name">${safeName}</span>
                    <span class="wishlist-meta-text">${safeTeacher ? safeTeacher + ' · ' : ''}${safeType} · ${escapeHTML(item.credits)} 學分</span>
                    <span class="wishlist-meta-text">${semTag} · ${slotText || '無固定時段'}${safeRoom ? ' · ' + safeRoom : ''}</span>
                    ${wishlistEligibilityHTML(item)}
                    ${originText ? `<span class="wishlist-meta-text" title="${escapeHTML(origin.source)}">${originText}</span>` : ''}
                </button>
                <div class="wishlist-sub-row">
                    <button type="button" class="btn-wishlist-add-mini" data-onclick="addWishlistToSchedule('${cleanId}')">${Icons.get('plus', { size: 11 })} 排入課表</button>
                    <button type="button" class="btn-wishlist-add-mini" data-onclick="showWishlistDetail('${cleanId}')">詳情</button>
                    <button type="button" class="btn-wishlist-del-icon" data-onclick="deleteWishlistItem('${cleanId}')" title="移除候選">✕</button>
                </div>
            </div>
        `;
    }).join('');
    container.querySelectorAll('.tf-wish-preview').forEach((button, i) => {
        button.addEventListener('click', () => toggleWishlistPreview(list[i], button));
    });
}

function wishlistEligibilityHTML(item) {
    const result = checkStoredEligibility(item);
    if (!result) return '';
    const badges = eligibilityBadgeHTML(result) + (result.firstStageClosed ? '<span class="tf-badge tf-badge-warning">第一階段不受理</span>' : '');
    return badges ? `<span class="tf-wish-flags">${badges}</span>` : '';
}

/**
 * 候選課程的來源；舊資料沒有存來源時，用 catalogId 回查課程資料補上
 */
function getWishlistOrigin(item) {
    if (item.source || item.dept) return { dept: item.dept || '', deptSeq: item.deptSeq || '', source: item.source || '' };
    const catalogItem = (item.catalogId && typeof findCatalogCourse === 'function') ? findCatalogCourse(item.catalogId) : null;
    if (catalogItem && typeof describeCatalogSource === 'function') return describeCatalogSource(catalogItem);
    return { dept: '', deptSeq: '', source: item.catalogId ? '找課' : '' };
}

function showWishlistDetail(id) {
    const list = appData.wishlist || [];
    const item = list.find(w => String(w.id) === String(id));
    if (!item) return;

    const modal = document.getElementById('courseDetailModal');
    if (!modal) return;

    // 原生 innerText 賦值安全設定標題
    document.getElementById('modalCourseName').innerText = item.name || '未命名課程';
    
    const rawColor = typeof item.color === 'string' ? item.color.trim() : '';
    const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : '#2563eb';
    document.getElementById('modalCourseColorBar').style.backgroundColor = safeColor;

    // 🛡️ 時段安全轉義
    const baseSlotTexts = (item.slots || []).map(s => {
        const dayName = (dayNames && dayNames[s.day]) ? escapeHTML(dayNames[s.day]) : escapeHTML(String(s.day));
        const periodsStr = (s.periods || []).map(p => escapeHTML(String(p))).join(',');
        return `週${dayName} 第 ${periodsStr} 節`;
    }).join(' ｜ ');

    const freqLabelMap = { 'weekly': '每週固定', 'odd': '單週', 'even': '雙週' };
    const freqText = escapeHTML(freqLabelMap[item.frequency || 'weekly'] || '每週固定');

    const safeType = escapeHTML(item.type);
    const safeRoom = escapeHTML(item.room);
    const safeTeacher = escapeHTML(item.teacher);
    const safeNotes = escapeHTML(item.notes);
    const cleanId = (typeof item.id === 'number' || /^\d+$/.test(item.id)) ? Number(item.id) : Date.now();
    const origin = getWishlistOrigin(item);
    const codeText = [origin.deptSeq, item.code].filter(Boolean).map(escapeHTML).join(' ｜ ');

    document.getElementById('modalCourseContent').innerHTML = `
        <div class="detail-row"><span class="detail-label">加入來源：</span><span class="detail-val">${escapeHTML(origin.source || '手動新增')}</span></div>
        ${origin.dept ? `<div class="detail-row"><span class="detail-label">開課系所：</span><span class="detail-val">${escapeHTML(origin.dept)}</span></div>` : ''}
        ${codeText ? `<div class="detail-row"><span class="detail-label">系號 ｜ 課號：</span><span class="detail-val">${codeText}</span></div>` : ''}
        <div class="detail-row"><span class="detail-label">課程類別：</span><span class="detail-badge">${safeType}</span> ｜ <span data-style="font-weight:bold;">${escapeHTML(item.credits)} 學分</span> ｜ <span data-style="color:var(--tf-color-primary-light); font-weight:bold; font-size:0.8rem;">${Icons.get('clock', { size: 12 })} ${freqText}</span></div>
        <div class="detail-row"><span class="detail-label">排定時間：</span><span class="detail-val">${baseSlotTexts || '未指定'}</span></div>
        <div class="detail-row"><span class="detail-label">上課教室：</span><span class="detail-val">${safeRoom ? Icons.get('location', { size: 12 }) + ' ' + safeRoom : '未填寫'}</span></div>
        <div class="detail-row"><span class="detail-label">授課教師：</span><span class="detail-val">${safeTeacher ? Icons.get('user', { size: 12 }) + ' ' + safeTeacher : '未填寫'}</span></div>
        ${eligibilityNoticeHTML(checkStoredEligibility(item))}
        ${safeNotes ? `<div class="detail-notes-box">${safeNotes}</div>` : ''}
    `;

    const moveBox = modal.querySelector('.modal-move-semester-box');
    if (moveBox) moveBox.style.display = 'none';

    const footer = modal.querySelector('.course-detail-footer');
    if (footer) {
        footer.innerHTML = `
            <button type="button" class="tf-btn tf-btn-sm tf-btn-danger" id="btnWishlistModalDelete">移除候選</button>
            <button type="button" class="tf-btn tf-btn-sm tf-btn-primary" id="btnWishlistModalAdd">${Icons.get('plus', { size: 12 })} 排入課表</button>
            <button type="button" class="tf-btn tf-btn-sm tf-btn-ghost" data-onclick="ModalManager.close('courseDetailModal')">關閉</button>
        `;

        document.getElementById('btnWishlistModalDelete').onclick = () => {
            deleteWishlistItem(cleanId);
            ModalManager.close('courseDetailModal');
        };

        document.getElementById('btnWishlistModalAdd').onclick = () => {
            addWishlistToSchedule(cleanId);
        };
    }

    ModalManager.open('courseDetailModal');
}

function setWishlistFilter(mode) {
    currentWishlistFilter = mode;
    const btnCurrent = document.getElementById('btnFilterCurrent');
    const btnAll = document.getElementById('btnFilterAll');
    if (btnCurrent) btnCurrent.classList.toggle('active', mode === 'current');
    if (btnAll) btnAll.classList.toggle('active', mode === 'all');
    renderWishlist();
}

function addWishlistToSchedule(id) {
    const list = appData.wishlist || [];
    const idx = list.findIndex(w => String(w.id) === String(id));
    if (idx === -1) {
        alert('找不到該候選課程！');
        return;
    }

    const item = list[idx];
    const targetSem = appData.currentSemester;

    if (typeof isCourseAlreadyInSemester === 'function' && isCourseAlreadyInSemester(item, targetSem)) {
        alert(`課程已存在！\n「${item.name}」已經排在【${targetSem}】，無法重複排入。`);
        return;
    }

    const newCourse = {
        ...item,
        code: item.code || '',
        id: Date.now(),
        status: '修讀中',
        score: null,
        passed: true,
        isTentative: false,
        recurring: true,
        frequency: item.frequency || 'weekly',
        overrides: {}
    };

    if (!appData.semesters[targetSem]) {
        appData.semesters[targetSem] = [];
    }
    appData.semesters[targetSem].push(newCourse);
    recordEnrollPlacement(targetSem, item.id, newCourse);
    appData.wishlist.splice(idx, 1);

    TimeFlowStore.commit();

    if (typeof ModalManager !== 'undefined') {
        ModalManager.close('courseDetailModal');
    }

    alert(`已成功將「${item.name}」排入【${targetSem}】課表！`);
}

function deleteWishlistItem(id) {
    const list = appData.wishlist || [];
    const idx = list.findIndex(w => String(w.id) === String(id));
    if (idx === -1) return;

    const [removed] = list.splice(idx, 1);
    TimeFlowStore.save();
    renderWishlist();
    if (typeof ModalManager !== 'undefined') {
        ModalManager.close('courseDetailModal');
    }

    showToast(`已從候選庫移除「${removed.name}」`, {
        actionLabel: '復原',
        onAction: () => {
            if (appData.wishlist.some(w => String(w.id) === String(removed.id))) return;
            appData.wishlist.splice(Math.min(idx, appData.wishlist.length), 0, removed);
            TimeFlowStore.save();
            renderWishlist();
        }
    });
}


// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('wishlist', {
    analyzeWishlistPreview, clearWishlistPreview,
    saveToWishlistFromForm, renderWishlist, getWishlistOrigin, showWishlistDetail, setWishlistFilter,
    addWishlistToSchedule, deleteWishlistItem
});
TimeFlow.exposeState('wishlist', {
    currentWishlistFilter: { get: () => currentWishlistFilter, set: v => { currentWishlistFilter = v; } }
});
})();
