// ============================================================
// 📚 Schedule 多學期排課工作台引擎 (TimeFlow v4.2.3 - AddEventListener & Safe Escaped)
// ============================================================

(function () {
function safeGetIcon(name, options = {}) {
    if (typeof Icons !== 'undefined' && Icons && Icons.get) {
        return Icons.get(name, options);
    }
    if (typeof window.Icons !== 'undefined' && window.Icons && window.Icons.get) {
        return window.Icons.get(name, options);
    }
    return '';
}

let currentScheduleViewType = 'grid';

function getActiveTimeSlots() {
    return timeSlots.filter(slot => {
        if (slot.period === 'N' && !appData.showNoon) return false;
        if (['A', 'B', 'C', 'D'].includes(slot.period) && !appData.showNight) return false;
        return true;
    });
}

function getActiveDays() {
    return appData.showWeekend ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5];
}

function toggleViewOption(key) {
    const cbMap = {
        showNoon: 'toggleNoonCB',
        showNight: 'toggleNightCB',
        showWeekend: 'toggleWeekendCB'
    };
    const cb = document.getElementById(cbMap[key]);
    if (cb) {
        appData[key] = cb.checked;
        initTable();
        TimeFlowStore.commit();
    }
}

function renderSemesterSelect() {
    const semSelect = document.getElementById('semSelect');
    if (!semSelect) return;
    semSelect.innerHTML = '';
    
    const isMaster = typeof isMasterMode === 'function' && isMasterMode(appData);
    const isPhd = isMaster && /博士/.test(String(appData.masterProgram || ''));
    const numLabelMap = isMaster
        ? {
            "一": isPhd ? "博一" : "碩一", "二": isPhd ? "博二" : "碩二",
            "三": isPhd ? "博三" : "碩三", "四": isPhd ? "博四" : "碩四",
            "五": isPhd ? "博五" : "碩五", "六": isPhd ? "博六" : "碩六",
            "七": isPhd ? "博七" : "碩七", "八": isPhd ? "博八" : "碩八"
        }
        : {
            "一": "大一", "二": "大二", "三": "大三", "四": "大四",
            "五": "大五", "六": "大六", "七": "大七", "八": "大八"
        };
    
    const order = appData.semesterOrder || [];
    order.forEach(sem => {
        const opt = document.createElement('option');
        opt.value = sem;
        const match = sem.match(/^([一二三四五六七八九十\d]+)(上|下|暑)$/);
        if (match) {
            const y = match[1];
            const t = match[2] === '上' ? '上學期' : (match[2] === '下' ? '下學期' : '暑修');
            const prefix = numLabelMap[y] || `第${y}年`;
            opt.innerText = `${prefix} ${t}`;
        } else {
            opt.innerText = sem;
        }
        semSelect.appendChild(opt);
    });

    if (!order.includes(appData.currentSemester)) {
        appData.currentSemester = order[0] || "一上";
    }
    semSelect.value = appData.currentSemester;
    const gradeSelect = document.getElementById('gradeSemester');
    if (gradeSelect) {
        gradeSelect.replaceChildren(...Array.from(semSelect.options, opt => opt.cloneNode(true)));
        gradeSelect.value = appData.currentSemester;
    }
    const clearLabel = document.getElementById('clearSemesterName');
    if (clearLabel) clearLabel.textContent = semSelect.selectedOptions[0]?.textContent || appData.currentSemester;

    const currentIdx = order.indexOf(appData.currentSemester);
    const btnPrev = document.getElementById('btnPrevSem');
    const btnNext = document.getElementById('btnNextSem');
    if (btnPrev) btnPrev.disabled = (currentIdx <= 0);
    if (btnNext) btnNext.disabled = (currentIdx >= order.length - 1);
}

function addNewSemester() {
    const curSem = appData.currentSemester || '一上';
    const match = curSem.match(/^([一二三四五六七八九十\d]+)/);
    const currentYearNum = match ? match[1] : '一';
    const summerSemName = `${currentYearNum}暑`;

    let targetSem = '';

    if (!appData.semesterOrder.includes(summerSemName)) {
        const yearPrefix = (typeof isMasterMode === 'function' && isMasterMode(appData))
            ? (/博士/.test(String(appData.masterProgram || '')) ? '博' : '碩')
            : '大';
        const wantSummer = confirm(`是否要為【${yearPrefix}${currentYearNum}】新增【${summerSemName}】(暑修)？\n\n• 點擊「確定」：新增【${summerSemName}】\n• 點擊「取消」：依序新增下一常規學期`);
        if (wantSummer) {
            targetSem = summerSemName;
        }
    }

    if (!targetSem) {
        targetSem = (typeof getNextSemesterName === 'function') 
            ? getNextSemesterName(appData.semesterOrder) 
            : '五上';
    }

    if (!appData.semesters[targetSem]) appData.semesters[targetSem] = [];
    if (!appData.semesterOrder.includes(targetSem)) {
        appData.semesterOrder.push(targetSem);
        if (typeof sortSemesterOrder === 'function') {
            sortSemesterOrder(appData.semesterOrder);
        }
    }

    appData.currentSemester = targetSem;
    renderSemesterSelect();
    TimeFlowStore.commit();
}

function deleteCurrentSemester() {
    const currentSem = appData.currentSemester;
    const isMaster = typeof isMasterMode === 'function' && isMasterMode(appData);
    const baseSems = isMaster
        ? ["一上", "一下", "二上", "二下"]
        : ["一上", "一下", "二上", "二下", "三上", "三下", "四上", "四下"];
    
    if (baseSems.includes(currentSem)) {
        const msg = isMaster
            ? `「${currentSem}」為碩／博一至二年級之基本修業學期，無法刪除！\n若為暑修（如一暑）或高年級加修學期方可刪除。`
            : `「${currentSem}」為大一至大四之基本修業學期，無法刪除！\n若為暑修（如一暑）或大五加修學期方可刪除。`;
        alert(msg);
        return;
    }

    const coursesInSem = appData.semesters[currentSem] || [];
    const savedPlanner = appData.planner?.[currentSem];
    const savedEnrollPlan = appData.enrollPlans?.[currentSem];
    if (savedPlanner && (savedPlanner.events.length || Object.keys(savedPlanner.plans).length)) {
        if (!confirm('這學期的課表方案和個人行程也會一起刪除。要繼續嗎？')) return;
    }
    if (coursesInSem.length > 0) {
        if (!confirm(`「${currentSem}」內尚有 ${coursesInSem.length} 門課程，刪除後課程資料將一併清除，確定要刪除嗎？`)) return;
    } else {
        if (!confirm(`確定要刪除「${currentSem}」嗎？`)) return;
    }

    const removedCourses = coursesInSem;
    delete appData.semesters[currentSem];
    if (savedPlanner) delete appData.planner[currentSem];
    if (savedEnrollPlan) delete appData.enrollPlans[currentSem];
    appData.semesterOrder = appData.semesterOrder.filter(s => s !== currentSem);
    appData.currentSemester = appData.semesterOrder[appData.semesterOrder.length - 1] || "一上";

    if (typeof cancelEdit === 'function') cancelEdit();
    renderSemesterSelect();
    TimeFlowStore.commit();

    showToast(`已刪除「${currentSem}」`, {
        actionLabel: '復原',
        duration: 8000,
        onAction: () => {
            if (appData.semesters[currentSem]) return;
            appData.semesters[currentSem] = removedCourses;
            if (savedPlanner) appData.planner[currentSem] = savedPlanner;
            if (savedEnrollPlan) appData.enrollPlans[currentSem] = savedEnrollPlan;
            appData.semesterOrder.push(currentSem);
            sortSemesterOrder(appData.semesterOrder);
            appData.currentSemester = currentSem;
            renderSemesterSelect();
            TimeFlowStore.commit();
            showToast(`已復原「${currentSem}」`, { type: 'success', duration: 2500 });
        }
    });
}

// 匯入資料後節次設定可能不同，重建課表格線
TimeFlowStore.on('data-replaced', () => initTable());

function initTable() {
    renderSemesterSelect();

    const cbNoon = document.getElementById('toggleNoonCB');
    if (cbNoon) cbNoon.checked = appData.showNoon !== false;

    const cbNight = document.getElementById('toggleNightCB');
    if (cbNight) cbNight.checked = !!appData.showNight;

    const cbWeekend = document.getElementById('toggleWeekendCB');
    if (cbWeekend) cbWeekend.checked = !!appData.showWeekend;

    const deptInput = document.getElementById('deptComboboxInput') || document.getElementById('deptNameInput');
    if (deptInput) deptInput.value = appData.deptName || "電機系";

    if (document.getElementById('entryYearSelect')) document.getElementById('entryYearSelect').value = String(appData.entryYear ?? 118);
    if (document.getElementById('gradTargetInput')) document.getElementById('gradTargetInput').value = appData.targetCredits ?? 138;
    if (document.getElementById('reqTargetInput')) document.getElementById('reqTargetInput').value = appData.targetRequired ?? 59;
    if (document.getElementById('reqElecTargetInput')) document.getElementById('reqElecTargetInput').value = appData.targetReqElective ?? 3;
    if (document.getElementById('elecTargetInput')) document.getElementById('elecTargetInput').value = appData.targetElective ?? 51;
    if (document.getElementById('outMaxInput')) document.getElementById('outMaxInput').value = appData.maxOutElective ?? 9;
    if (document.getElementById('englishWaivedSelect')) document.getElementById('englishWaivedSelect').value = String(appData.englishWaived ?? 0);
    if (document.getElementById('englishPassedCB')) document.getElementById('englishPassedCB').checked = !!appData.englishPassed;
    if (document.getElementById('crossTypeSelect')) document.getElementById('crossTypeSelect').value = (appData.crossMajor && appData.crossMajor.type) || "none";
}

function getEffectiveCoursesForContext(courses) {
    return courses || [];
}

function updateScheduleStats(currentCourses) {
    const statCourseCount = document.getElementById('statCourseCount');
    const statTotalCredits = document.getElementById('statTotalCredits');
    const statTotalPeriods = document.getElementById('statTotalPeriods');

    if (!statCourseCount) return;

    const activeDays = getActiveDays();
    const activeSlots = getActiveTimeSlots();
    const activePeriods = activeSlots.map(s => String(s.period));

    let totalCredits = 0;
    let totalPeriods = 0;
    let validCount = 0;

    (currentCourses || []).forEach(c => {
        const cred = parseFloat(c.credits) || 0;
        const isTentative = !!c.isTentative;

        if (!isTentative) {
            validCount++;
            totalCredits += cred;
        }

        (c.slots || []).forEach(s => {
            if (activeDays.includes(s.day)) {
                (s.periods || []).forEach(p => {
                    if (activePeriods.includes(String(p))) totalPeriods++;
                });
            }
        });
    });

    statCourseCount.innerText = `${validCount} 門`;
    statTotalCredits.innerText = `${totalCredits} 學分`;
    statTotalPeriods.innerText = `${totalPeriods} 節`;
}

function checkScheduleConflicts(courses) {
    const banner = document.getElementById('conflictBannerArea');
    if (!banner) return;

    if (typeof ConflictEngine !== 'undefined' && ConflictEngine.detect) {
        const result = ConflictEngine.detect(courses, 'semester');
        if (result.hasHardConflict) {
            const conflictText = result.hardConflicts.map(c => 
                `週${escapeHTML(c.dayName)} (${escapeHTML(c.overlapTimeDisplay)})：${c.courses.map(x => escapeHTML(x.name)).join(' 與 ')}`
            ).join('；');
            banner.style.display = 'block';
            banner.innerHTML = `<div class="tf-conflict-alert">${safeGetIcon('warning', { size: 15 })} <b>發現衝堂：</b>${conflictText}</div>`;
        } else if (result.hasTentativeWarning) {
            // 衝堂（紅色）不能關；暫定提醒可以，暫定課有變動時才再提醒
            const key = `tentative|${appData.currentSemester}|${JSON.stringify(courses.filter(c => c.isTentative).map(c => [c.name, (c.slots || []).map(s => [s.day, s.periods])]))}`;
            if (TimeFlowNotify.isDismissed(key)) { banner.style.display = 'none'; return; }
            banner.style.display = 'block';
            banner.innerHTML = `<div class="tf-conflict-warn">${safeGetIcon('info', { size: 15 })} <b>暫定時段提醒：</b>含有多時段候補排課，請留意正式選課結果。</div>`;
            banner.firstElementChild.appendChild(TimeFlowNotify.createCloseButton(() => {
                TimeFlowNotify.dismiss(key);
                banner.style.display = 'none';
            }));
        } else {
            banner.style.display = 'none';
        }
    } else {
        banner.style.display = 'none';
    }
}

function openQuickAddSlot(day, period) {
    if (typeof cancelEdit === 'function') {
        cancelEdit();
    }

    if (typeof toggleSidebar === 'function') {
        toggleSidebar(true);
    }

    const targetDay = parseInt(day, 10) || 1;
    const targetP = String(period).trim();

    if (typeof formSlotsState !== 'undefined') {
        formSlotsState.length = 0;
        formSlotsState.push({
            id: `slot_${Date.now()}`,
            day: targetDay,
            startPeriod: targetP,
            endPeriod: targetP
        });

        if (typeof renderSlotItemsList === 'function') {
            renderSlotItemsList();
        }
    }

    const nameInput = document.getElementById('courseName');
    if (nameInput) {
        nameInput.value = '';
        nameInput.focus();
    }
}

function renderSchedule() {
    renderSemesterSelect();

    const rawCourses = appData.semesters[appData.currentSemester] || [];
    const currentCourses = getEffectiveCoursesForContext(rawCourses);

    checkScheduleConflicts([...currentCourses, ...getPersonalEvents()]);
    renderPlannerTools();
    updateScheduleStats(currentCourses);

    clearWishlistPreview(false);
    renderScheduleGrids();
    renderAsyncCourseStrip(currentCourses);

    if (typeof renderWishlist === 'function') renderWishlist();

    if (currentScheduleViewType === 'list') {
        renderScheduleListView();
    }
}

function renderAsyncCourseStrip(currentCourses) {
    const container = document.getElementById('asyncCourseContainer');
    if (!container) return;

    const asyncCourses = (currentCourses || []).filter(c => c.isNoSchedule || !c.slots || c.slots.length === 0);

    if (asyncCourses.length === 0) {
        container.style.display = 'none';
        container.innerHTML = '';
        return;
    }

    container.style.display = 'block';

    const pillsHtml = asyncCourses.map(c => {
        const isTentative = !!c.isTentative;
        const isWaived = (c.status === '已抵免');
        const rawColor = typeof c.color === 'string' ? c.color.trim() : '';
        const borderColor = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : '#2563eb';
        const safeId = escapeHTML(String(c.id));

        let statusBadge = '';
        if (isWaived) {
            statusBadge = '<span data-style="color:var(--tf-color-primary-light); font-size:0.68rem; font-weight:600;">[已抵免]</span>';
        } else if (c.status === '已取得') {
            statusBadge = `<span class="tf-grade-private" data-style="color:var(--tf-status-success-light); font-size:0.68rem; font-weight:600;">[${c.score}分]</span>`;
        } else if (c.status === '未取得') {
            statusBadge = `<span class="tf-grade-private" data-style="color:var(--tf-status-danger-light); font-size:0.68rem; font-weight:600;">[${c.score}分 不及格]</span>`;
        } else if (isTentative) {
            statusBadge = '<span data-style="color:var(--tf-status-warning-light); font-size:0.68rem; font-weight:600;">[暫定]</span>';
        }

        return `
            <div data-style="background:var(--tf-surface-base); border:1px solid var(--tf-border-subtle); border-left:3px solid ${borderColor}; padding:4px 10px; border-radius:var(--tf-radius-sm); font-size:0.75rem; cursor:pointer; display:inline-flex; align-items:center; gap:6px; transition:background var(--tf-transition-fast);" 
                 data-onclick="showCourseDetail('${safeId}')" title="點擊查看詳細資訊">
                <span data-style="font-weight:600; color:var(--tf-text-primary); font-size:0.75rem;">${escapeHTML(c.name)}</span>
                <span data-style="color:var(--tf-text-muted); font-size:0.7rem;">${escapeHTML(c.credits)}學分 ｜ ${escapeHTML(c.type)}</span>
                ${statusBadge}
            </div>
        `;
    }).join('');

    container.innerHTML = `
        <div data-style="background:var(--tf-surface-sunken); border:1px solid var(--tf-border-default); border-radius:var(--tf-radius-md); padding:8px 12px; display:flex; flex-direction:column; gap:6px;">
            <div data-style="display:flex; justify-content:space-between; align-items:center; font-size:0.75rem; font-weight:600; color:var(--tf-text-secondary);">
                <span>非同步遠距 / 無固定時間 / 抵免課程 (${asyncCourses.length} 門)</span>
                <span data-style="font-size:0.68rem; color:var(--tf-text-muted);">正常計入本學期與畢業學分</span>
            </div>
            <div data-style="display:flex; flex-wrap:wrap; gap:6px;">
                ${pillsHtml}
            </div>
        </div>
    `;
}

// 預覽只影響網格，暫時展開候選課需要的時段，不改動偏好、學分或匯出內容。
function renderScheduleGrids(preview = null) {
    const courses = [...getEffectiveCoursesForContext(appData.semesters[appData.currentSemester]), ...getPersonalEvents()];
    const days = getActiveDays();
    let slots = getActiveTimeSlots();
    let visible = courses;
    if (preview) {
        const extra = new Set();
        for (const slot of preview.course.slots || []) {
            if (Number(slot.day) > 5 && days.length === 5) days.push(6, 7);
            for (const period of slot.periods || []) extra.add(String(period));
        }
        slots = timeSlots.filter(slot => slots.includes(slot) || extra.has(slot.period));
        visible = [...courses, preview.course];
    }
    renderDesktopGridSchedule(visible, days, slots, preview);
    renderMobileSchedule(visible, days, slots, preview);
}

function drawPreviewCard(card, preview, item, day, slots) {
    const conflict = preview.conflicts.some(c => c.day === day &&
        item.grp.some(i => c.periods.includes(slots[i].period)));
    card.classList.add('tf-preview-course');
    if (conflict) card.classList.add('is-conflict');
    const label = document.createElement('strong');
    label.textContent = conflict ? '衝堂' : '預覽';
    const name = document.createElement('span');
    name.textContent = item.course.name;
    card.append(label, name);
}

function renderDesktopGridSchedule(currentCourses, activeDays, activeSlots, preview) {
    const board = document.getElementById('desktopGridBoard');
    if (!board) return;

    const colCount = activeDays.length;
    const rowCount = activeSlots.length;

    board.style.gridTemplateColumns = `95px repeat(${colCount}, minmax(0, 1fr))`;
    board.style.gridTemplateRows = `46px repeat(${rowCount}, minmax(56px, 1fr))`;
    board.innerHTML = '';

    const corner = document.createElement('div');
    corner.className = 'tf-grid-header tf-grid-corner';
    corner.innerText = '節次 / 時間';
    board.appendChild(corner);

    activeDays.forEach((day, dIdx) => {
        const h = document.createElement('div');
        h.className = `tf-grid-header ${day >= 6 ? 'weekend' : ''}`;
        h.style.gridColumn = `${dIdx + 2}`;
        h.style.gridRow = '1';
        h.innerHTML = `<div class="th-content-box"><span class="th-day-name">星期${escapeHTML(dayNames[day])}</span></div>`;
        board.appendChild(h);
    });

    activeSlots.forEach((slot, sIdx) => {
        const rowNum = sIdx + 2;

        const t = document.createElement('div');
        t.className = 'tf-grid-time-cell';
        t.style.gridColumn = '1';
        t.style.gridRow = `${rowNum}`;
        t.innerHTML = `<strong>${escapeHTML(slot.label)}</strong><span class="time-sub">${escapeHTML(slot.time)}</span>`;
        board.appendChild(t);

        activeDays.forEach((day, dIdx) => {
            const bgCell = document.createElement('div');
            bgCell.className = `tf-grid-bg-cell`;
            bgCell.style.gridColumn = `${dIdx + 2}`;
            bgCell.style.gridRow = `${rowNum}`;
            bgCell.style.cursor = 'pointer';
            bgCell.title = `點擊快速排入：星期${dayNames[day]} 第 ${slot.period} 節（亦可拖曳課程至此）`;
            
            // 🛡️ 改為原生事件監聽，杜絕 JS 字串注入
            bgCell.onclick = () => openQuickAddSlot(day, slot.period);
            TimeFlowA11y.makeButton(bgCell, `快速排入：星期${dayNames[day]} 第 ${slot.period} 節`);
            bgCell.addEventListener('dragover', handleCellDragOver);
            bgCell.addEventListener('dragleave', handleCellDragLeave);
            bgCell.addEventListener('drop', (e) => handleCellDrop(e, day, slot.period));

            board.appendChild(bgCell);
        });
    });

    const periodKeys = activeSlots.map(s => String(s.period));
    const renderedItems = [];
    const stackedRows = new Set();

    currentCourses.forEach(course => {
        (course.slots || []).forEach((slotInfo, slotIdx) => {
            const dayIdx = activeDays.indexOf(Number(slotInfo.day));
            if (dayIdx === -1) return;

            const periodIndices = (slotInfo.periods || [])
                .map(p => periodKeys.indexOf(String(p)))
                .filter(idx => idx !== -1)
                .sort((a, b) => a - b);

            if (periodIndices.length === 0) return;

            let groups = [];
            let currentGroup = [periodIndices[0]];

            for (let i = 1; i < periodIndices.length; i++) {
                if (periodIndices[i] === periodIndices[i - 1] + 1) {
                    currentGroup.push(periodIndices[i]);
                } else {
                    groups.push(currentGroup);
                    currentGroup = [periodIndices[i]];
                }
            }
            groups.push(currentGroup);

            groups.forEach(grp => {
                const startRow = grp[0] + 2;
                const endRow = grp[grp.length - 1] + 3;
                renderedItems.push({
                    course,
                    slotIdx,
                    day: slotInfo.day,
                    dayIdx,
                    startRow,
                    endRow,
                    grp,
                    duration: grp.length
                });
            });
        });
    });

    activeDays.forEach((day, dayIdx) => {
        const dayItems = renderedItems.filter(item => item.dayIdx === dayIdx);
        if (dayItems.length === 0) return;

        dayItems.sort((a, b) => a.startRow - b.startRow || (b.endRow - b.startRow) - (a.endRow - a.startRow));

        const clusters = [];
        let currentCluster = [];
        let clusterMaxEnd = -1;

        dayItems.forEach(item => {
            if (currentCluster.length === 0) {
                currentCluster.push(item);
                clusterMaxEnd = item.endRow;
            } else {
                if (item.startRow < clusterMaxEnd) {
                    currentCluster.push(item);
                    clusterMaxEnd = Math.max(clusterMaxEnd, item.endRow);
                } else {
                    clusters.push(currentCluster);
                    currentCluster = [item];
                    clusterMaxEnd = item.endRow;
                }
            }
        });
        if (currentCluster.length > 0) clusters.push(currentCluster);

        clusters.forEach(cluster => {
            // 左右平分會把課名切到只剩一個字，重疊的課改在同一格內上下堆疊（各卡片已標示時間）
            const stacked = cluster.length > 1;
            let parent = board;
            if (stacked) {
                const startRow = cluster[0].startRow;
                const endRow = Math.max(...cluster.map(item => item.endRow));
                parent = document.createElement('div');
                parent.className = 'tf-overlap-stack';
                parent.style.gridColumn = `${dayIdx + 2}`;
                parent.style.gridRow = `${startRow} / ${endRow}`;
                board.appendChild(parent);
                for (let row = startRow; row < endRow; row++) stackedRows.add(row);
            }

            cluster.forEach(item => {
                const course = item.course;
                const isTentative = course.isTentative === true;
                const isFailed = (course.status === '未取得');
                const borderColor = course.color || '#2563eb';

                const firstSlotObj = activeSlots[item.grp[0]];
                const lastSlotObj = activeSlots[item.grp[item.grp.length - 1]];
                const timeRangeStr = (firstSlotObj && lastSlotObj)
                    ? `${firstSlotObj.time.split('~')[0]} - ${lastSlotObj.time.split('~')[1]}`
                    : '';

                const card = document.createElement('div');
                card.className = `tf-course-card ${isTentative ? 'tentative' : ''} ${isFailed ? 'failed' : ''}`;
                if (!stacked) {
                    card.style.gridColumn = `${dayIdx + 2}`;
                    card.style.gridRow = `${item.startRow} / ${item.endRow}`;
                }
                card.style.borderLeftColor = borderColor;
                parent.appendChild(card);

                if (course === preview?.course) {
                    drawPreviewCard(card, preview, item, day, activeSlots);
                    return;
                }

                if (course.isPersonal) {
                    bindPersonalEvent(card, course);
                    return;
                }

                // 🛡️ 拖曳改為原生監聽事件
                card.setAttribute('draggable', 'true');
                card.addEventListener('dragstart', (e) => handleCardDragStart(e, course.id, item.slotIdx, item.duration));
                card.addEventListener('dragend', handleCardDragEnd);
                card.onclick = () => showCourseDetail(course.id);
                TimeFlowA11y.makeButton(card, `查看課程：${course.name}${stacked ? '（時段重疊）' : ''}`);

                const roomHtml = course.room ? `<span>${safeGetIcon('location', { size: 11 })} ${escapeHTML(course.room)}</span>` : '';
                const teacherHtml = course.teacher ? `<span>${safeGetIcon('user', { size: 11 })} ${escapeHTML(course.teacher)}</span>` : '';

                card.innerHTML = `
                    <div class="card-name-row" data-style="display:flex; justify-content:space-between; align-items:center;">
                        <span class="card-name">${escapeHTML(course.name)}</span>
                        <div data-style="display:flex; gap:2px; align-items:center;">
                            ${isTentative ? '<span class="tf-card-tag tag-tentative">暫定</span>' : ''}
                        </div>
                    </div>
                    <div class="card-time">${escapeHTML(timeRangeStr)}</div>
                    <div class="card-meta">
                        ${roomHtml}
                        ${teacherHtml}
                    </div>
                `;
            });
        });
    });

    // 只讓有堆疊的列依內容長高，其他列維持等高
    if (stackedRows.size) {
        board.style.gridTemplateRows = '46px ' + activeSlots
            .map((_, i) => `minmax(56px, ${stackedRows.has(i + 2) ? 'auto' : '1fr'})`).join(' ');
    }
}

function renderMobileSchedule(currentCourses, activeDays, activeSlots, preview) {
    const board = document.getElementById('mobileGridBoard');
    if (!board) return;

    const colCount = activeDays.length;
    const rowCount = activeSlots.length;

    board.style.gridTemplateColumns = `28px repeat(${colCount}, minmax(0, 1fr))`;
    board.style.gridTemplateRows = `32px repeat(${rowCount}, minmax(46px, 1fr))`;
    board.innerHTML = '';

    const corner = document.createElement('div');
    corner.className = 'mobile-grid-header';
    corner.innerText = '節';
    board.appendChild(corner);

    activeDays.forEach((day, dIdx) => {
        const h = document.createElement('div');
        h.className = `mobile-grid-header ${day >= 6 ? 'weekend' : ''}`;
        h.style.gridColumn = `${dIdx + 2}`;
        h.style.gridRow = '1';
        h.innerHTML = `週${escapeHTML(dayNames[day])}`;
        board.appendChild(h);
    });

    activeSlots.forEach((slot, sIdx) => {
        const rowNum = sIdx + 2;

        const t = document.createElement('div');
        t.className = 'mobile-grid-time';
        t.style.gridColumn = '1';
        t.style.gridRow = `${rowNum}`;
        t.innerHTML = `<span>${escapeHTML(slot.period)}</span>`;
        board.appendChild(t);

        activeDays.forEach((day, dIdx) => {
            const bgCell = document.createElement('div');
            bgCell.className = `mobile-grid-cell`;
            bgCell.style.gridColumn = `${dIdx + 2}`;
            bgCell.style.gridRow = `${rowNum}`;
            bgCell.style.cursor = 'pointer';
            bgCell.onclick = () => openQuickAddSlot(day, slot.period);
            TimeFlowA11y.makeButton(bgCell, `快速排入：星期${dayNames[day]} 第 ${slot.period} 節`);
            board.appendChild(bgCell);
        });
    });

    const periodKeys = activeSlots.map(s => String(s.period));
    const renderedItems = [];
    const stackedRows = new Set();

    currentCourses.forEach(course => {
        (course.slots || []).forEach(slotInfo => {
            const dayIdx = activeDays.indexOf(Number(slotInfo.day));
            if (dayIdx === -1) return;

            const periodIndices = (slotInfo.periods || [])
                .map(p => periodKeys.indexOf(String(p)))
                .filter(idx => idx !== -1)
                .sort((a, b) => a - b);

            if (periodIndices.length === 0) return;

            const groups = [];
            let currentGroup = [periodIndices[0]];

            for (let i = 1; i < periodIndices.length; i++) {
                if (periodIndices[i] === periodIndices[i - 1] + 1) {
                    currentGroup.push(periodIndices[i]);
                } else {
                    groups.push(currentGroup);
                    currentGroup = [periodIndices[i]];
                }
            }
            groups.push(currentGroup);

            groups.forEach(grp => {
                renderedItems.push({
                    course,
                    dayIdx,
                    startRow: grp[0] + 2,
                    endRow: grp[grp.length - 1] + 3,
                    grp
                });
            });
        });
    });

    // 手機欄寬有限，候選課預覽不縮小原課，重疊的時段只加上外框。
    activeDays.forEach((day, dayIdx) => {
        const dayItems = renderedItems.filter(item => item.dayIdx === dayIdx && item.course !== preview?.course);
        for (const item of renderedItems.filter(i => i.dayIdx === dayIdx && i.course === preview?.course)) {
            const card = document.createElement('div');
            card.className = 'tf-mobile-preview';
            card.style.gridColumn = String(dayIdx + 2);
            card.style.gridRow = item.startRow + ' / ' + item.endRow;
            drawPreviewCard(card, preview, item, day, activeSlots);
            if (dayItems.some(i => i.startRow < item.endRow && item.startRow < i.endRow)) {
                card.classList.add('is-overlap');
            }
            board.appendChild(card);
        }
        if (dayItems.length === 0) return;

        dayItems.sort((a, b) => a.startRow - b.startRow || (b.endRow - b.startRow) - (a.endRow - a.startRow));

        const clusters = [];
        let currentCluster = [];
        let clusterMaxEnd = -1;

        dayItems.forEach(item => {
            if (currentCluster.length === 0) {
                currentCluster.push(item);
                clusterMaxEnd = item.endRow;
            } else if (item.startRow < clusterMaxEnd) {
                currentCluster.push(item);
                clusterMaxEnd = Math.max(clusterMaxEnd, item.endRow);
            } else {
                clusters.push(currentCluster);
                currentCluster = [item];
                clusterMaxEnd = item.endRow;
            }
        });
        if (currentCluster.length > 0) clusters.push(currentCluster);

        clusters.forEach(cluster => {
            // 手機一欄只有約 60px，重疊的課不能再左右平分，改成同一格內上下堆疊
            const stacked = cluster.length > 1;
            const startRow = cluster[0].startRow;
            const endRow = Math.max(...cluster.map(item => item.endRow));
            let parent = board;
            if (stacked) {
                parent = document.createElement('div');
                parent.className = 'mobile-overlap-stack';
                parent.style.gridColumn = `${dayIdx + 2}`;
                parent.style.gridRow = `${startRow} / ${endRow}`;
                board.appendChild(parent);
                for (let row = startRow; row < endRow; row++) stackedRows.add(row);
            }

            cluster.forEach(item => {
                const course = item.course;
                const isTentative = course.isTentative === true;

                const card = document.createElement('div');
                card.className = `mobile-course-card ${isTentative ? 'tentative' : ''}`;
                if (!stacked) {
                    card.style.gridColumn = `${dayIdx + 2}`;
                    card.style.gridRow = `${item.startRow} / ${item.endRow}`;
                }
                card.style.borderLeftColor = course.color || '#2563eb';
                parent.appendChild(card);

                // 堆疊後看不出各自的節次，時段和整組不同時才標出來
                const periods = item.grp.map(idx => periodKeys[idx]);
                const periodText = stacked && (item.startRow !== startRow || item.endRow !== endRow)
                    ? `<div class="mobile-course-period">第 ${escapeHTML(periods.length > 1 ? `${periods[0]}–${periods[periods.length - 1]}` : periods[0])} 節</div>` : '';

                if (course.isPersonal) {
                    bindPersonalEvent(card, course);
                    card.insertAdjacentHTML('beforeend', periodText);
                    return;
                }

                card.onclick = () => showCourseDetail(course.id);
                TimeFlowA11y.makeButton(card, `查看課程：${course.name}${stacked ? '（時段重疊）' : ''}`);

                const roomText = course.room ? `<div class="mobile-course-room">${safeGetIcon('location', { size: 10 })} ${escapeHTML(course.room)}</div>` : '';
                const teacherText = (!stacked && item.grp.length >= 2 && course.teacher) ? `<div class="mobile-course-teacher">${safeGetIcon('user', { size: 10 })} ${escapeHTML(course.teacher)}</div>` : '';
                const tentativeTag = isTentative ? `<span class="tf-card-tag tag-tentative" data-style="font-size:0.55rem; padding:0 3px;">暫定</span>` : '';

                card.innerHTML = `
                    <div class="mobile-course-name">${escapeHTML(course.name)} ${tentativeTag}</div>
                    ${periodText}
                    ${roomText}
                    ${teacherText}
                `;
            });
        });
    });

    // 只讓有堆疊的列依內容長高，其他列維持等高，避免整張課表一起被撐開
    if (stackedRows.size) {
        board.style.gridTemplateRows = '32px ' + activeSlots
            .map((_, i) => `minmax(46px, ${stackedRows.has(i + 2) ? 'auto' : '1fr'})`).join(' ');
    }
}

function renderScheduleListView() {
    const container = document.getElementById('listViewContainer');
    if (!container) return;
    container.innerHTML = '';

    const activeDays = getActiveDays().map(Number);
    const activeSlots = getActiveTimeSlots();
    const rawCourses = appData.semesters[appData.currentSemester] || [];
    const currentCourses = [...getEffectiveCoursesForContext(rawCourses), ...getPersonalEvents()];

    const dayClassesMap = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };

    currentCourses.forEach(course => {
        (course.slots || []).forEach(slotInfo => {
            const d = parseInt(slotInfo.day, 10);
            if (activeDays.includes(d) && dayClassesMap[d]) {
                if (!slotInfo.periods?.some(p => activeSlots.some(s => s.period === String(p)))) return;
                dayClassesMap[d].push({ course, slotInfo });
            }
        });
    });

    let hasAnyClass = false;

    activeDays.forEach(day => {
        const classesInDay = dayClassesMap[day] || [];
        if (classesInDay.length === 0) return;
        hasAnyClass = true;

        classesInDay.sort((a, b) => {
            const pA = timeSlots.findIndex(s => String(s.period) === String(a.slotInfo.periods[0]));
            const pB = timeSlots.findIndex(s => String(s.period) === String(b.slotInfo.periods[0]));
            return pA - pB;
        });

        const daySection = document.createElement('div');
        daySection.className = 'list-day-section';

        daySection.innerHTML = `
            <div class="list-day-header">星期${escapeHTML(dayNames[day])}</div>
            <div class="list-cards-group"></div>
        `;
        
        const cardsGroup = daySection.querySelector('.list-cards-group');

        classesInDay.forEach(item => {
            const c = item.course;
            const slot = item.slotInfo;
            
            const firstP = (slot.periods && slot.periods[0]) || '1';
            const lastP = (slot.periods && slot.periods[slot.periods.length - 1]) || firstP;
            const startSlot = timeSlots.find(s => String(s.period) === String(firstP));
            const endSlot = timeSlots.find(s => String(s.period) === String(lastP));
            
            const startTime = startSlot ? startSlot.time.split('~')[0] : '08:00';
            const endTime = endSlot ? endSlot.time.split('~')[1] : (startSlot ? startSlot.time.split('~')[1] : '09:00');
            const timeRangeStr = `${startTime} - ${endTime}`;

            const card = document.createElement('div');
            card.className = 'list-course-row-card';
            card.style.borderLeftColor = c.color || '#2563eb';
            card.onclick = () => c.isPersonal ? openPlanner('events', c.eventIndex) : showCourseDetail(c.id);
            TimeFlowA11y.makeButton(card, (c.isPersonal ? '編輯行程：' : '查看課程：') + c.name);

            const periodsDisplay = Array.isArray(slot.periods) ? slot.periods.map(escapeHTML).join(',') : escapeHTML(String(slot.periods));

            card.innerHTML = `
                <div class="list-card-time-box">
                    <span class="l-time">${escapeHTML(timeRangeStr)}</span>
                    <span class="l-period">第 ${periodsDisplay} 節</span>
                </div>
                <div class="list-card-main-box">
                    <div data-style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span class="l-name">${escapeHTML(c.name)}</span>
                        <span class="l-type-badge">${escapeHTML(c.type || '必修')}</span>
                    </div>
                    <div class="l-meta">
                        ${c.room ? `<span>${safeGetIcon('location', { size: 12 })} ${escapeHTML(c.room)}</span>` : ''} 
                        ${c.teacher ? `<span>${safeGetIcon('user', { size: 12 })} ${escapeHTML(c.teacher)}</span>` : ''}
                    </div>
                </div>
                <div class="list-card-arrow">${safeGetIcon('chevronRight', { size: 14 })}</div>
            `;
            if (cardsGroup) {
                cardsGroup.appendChild(card);
            }
        });

        container.appendChild(daySection);
    });

    if (!hasAnyClass) {
        container.innerHTML = `<div data-style="text-align:center; padding:50px 0; color:#64748b; font-size:0.9rem; font-weight:bold;">本學期此時段尚未排入任何課程。</div>`;
    }
}

function setScheduleViewType(type) {
    currentScheduleViewType = type;
    
    const btnGrid = document.getElementById('btnViewGrid');
    const btnList = document.getElementById('btnViewList');
    if (btnGrid) btnGrid.classList.toggle('active', type === 'grid');
    if (btnList) btnList.classList.toggle('active', type === 'list');

    const desktopGrid = document.getElementById('scheduleCaptureArea');
    const mobileGrid = document.getElementById('mobileScheduleArea');
    const listView = document.getElementById('scheduleListViewArea');

    if (type === 'list') {
        clearWishlistPreview();
        if (desktopGrid) desktopGrid.style.display = 'none';
        if (mobileGrid) mobileGrid.style.display = 'none';
        if (listView) listView.style.display = 'block';
        renderScheduleListView();
    } else {
        if (desktopGrid) desktopGrid.style.display = window.innerWidth > 768 ? 'block' : 'none';
        if (mobileGrid) mobileGrid.style.display = window.innerWidth <= 768 ? 'block' : 'none';
        if (listView) listView.style.display = 'none';
    }
}

function navigateSemester(direction) {
    const order = appData.semesterOrder || [];
    if (order.length === 0) return;
    const currentIndex = order.indexOf(appData.currentSemester);
    if (currentIndex === -1) return;

    const nextIndex = currentIndex + direction;
    if (nextIndex >= 0 && nextIndex < order.length) {
        appData.currentSemester = order[nextIndex];
        if (typeof cancelEdit === 'function') cancelEdit();
        renderSemesterSelect();
        TimeFlowStore.commit();
    }
}

let resizeDebounceTimer = null;
window.addEventListener('resize', () => {
    clearTimeout(resizeDebounceTimer);
    resizeDebounceTimer = setTimeout(() => {
        if (currentScheduleViewType === 'grid') {
            const desktopGrid = document.getElementById('scheduleCaptureArea');
            const mobileGrid = document.getElementById('mobileScheduleArea');
            if (desktopGrid && mobileGrid) {
                desktopGrid.style.display = window.innerWidth > 768 ? 'block' : 'none';
                mobileGrid.style.display = window.innerWidth <= 768 ? 'block' : 'none';
            }
        }
    }, 150);
});

let draggedCourseContext = null;

function handleCardDragStart(e, courseId, slotIndex, duration) {
    const curSem = appData.currentSemester;
    const courses = appData.semesters[curSem] || [];
    const course = courses.find(c => String(c.id) === String(courseId));
    if (!course) return;

    const targetSlot = (course.slots && course.slots[slotIndex]) ? course.slots[slotIndex] : null;
    const actualDuration = duration || (targetSlot ? targetSlot.periods.length : 1);

    draggedCourseContext = {
        courseId: course.id,
        slotIndex: slotIndex,
        slotCount: actualDuration
    };

    e.dataTransfer.setData('text/plain', course.id);
    e.dataTransfer.effectAllowed = 'move';
    e.target.style.opacity = '0.5';
}

function handleCardDragEnd(e) {
    e.target.style.opacity = '1';
    draggedCourseContext = null;
    document.querySelectorAll('.tf-grid-bg-cell.drag-hover').forEach(el => el.classList.remove('drag-hover'));
}

function handleCellDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    e.currentTarget.classList.add('drag-hover');
}

function handleCellDragLeave(e) {
    e.currentTarget.classList.remove('drag-hover');
}

function handleCellDrop(e, targetDay, startPeriod) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-hover');

    if (!draggedCourseContext) return;

    const curSem = appData.currentSemester;
    const courses = appData.semesters[curSem] || [];
    const course = courses.find(c => String(c.id) === String(draggedCourseContext.courseId));
    if (!course) return;

    const activeSlots = getActiveTimeSlots();
    const periodKeys = activeSlots.map(s => String(s.period));
    let startIdx = periodKeys.indexOf(String(startPeriod));
    if (startIdx === -1) return;

    const duration = draggedCourseContext.slotCount || 1;

    if (startIdx + duration > periodKeys.length) {
        startIdx = Math.max(0, periodKeys.length - duration);
    }

    const newPeriods = periodKeys.slice(startIdx, startIdx + duration);
    const targetDayNum = parseInt(targetDay, 10);

    if (!Array.isArray(course.slots)) {
        course.slots = [];
    }

    const sIdx = draggedCourseContext.slotIndex;
    if (sIdx !== undefined && sIdx >= 0 && sIdx < course.slots.length) {
        course.slots[sIdx] = {
            day: targetDayNum,
            periods: newPeriods
        };
    } else {
        course.slots = [{
            day: targetDayNum,
            periods: newPeriods
        }];
    }

    TimeFlowStore.commit();
}

// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('schedule', {
    getActiveTimeSlots, getActiveDays, toggleViewOption, renderSemesterSelect, addNewSemester,
    deleteCurrentSemester, initTable, getEffectiveCoursesForContext, renderSchedule, setScheduleViewType,
    navigateSemester, renderScheduleGrids
});
})();
