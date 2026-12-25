// ============================================================
// 🎫 TimeFlow v4.2.5 — 限修條件檢查 (eligibility.js)
// ------------------------------------------------------------
// 把課程資料的限修條件（限本系、限3年級以上選課、限文學院／理學院…）
// 和使用者設定的學制、科系、年級比對，只提醒、不阻擋：
// - blocked：條件明確不符，畫面標「可能不能選」
// - unknown：資料不足以判斷（例如學校只寫「限以上選課」），標「限修待確認」
// 「第一階段不受理選課」是選課時間的限制，不算不能選，另外以 firstStageClosed 回傳。
// ============================================================

(function () {
const COLLEGE_DEPARTMENTS = {
    '文學院': ['中國文學系', '外國語文學系', '歷史學系', '台灣文學系'],
    '理學院': ['數學系', '物理學系', '化學學系', '地球科學系', '光電科學與工程學系'],
    '工學院': [
        '機械工程學系', '化學工程學系', '資源工程學系', '材料科學與工程學系', '土木工程學系', '水利及海洋工程學系',
        '工程科學系', '能源工程國際學士學位學程', '系統及船舶機電工程學系', '航空太空工程學系', '環境工程學系',
        '測量及空間資訊學系', '生物醫學工程學系'
    ],
    '電機資訊學院': ['電機工程學系', '資訊工程學系'],
    '規劃與設計學院': ['建築學系', '都市計劃學系', '工業設計學系'],
    '管理學院': ['會計學系', '統計與資料科學學系', '工業與資訊管理學系', '企業管理學系', '交通管理科學系'],
    '醫學院': [
        '護理學系', '醫學檢驗生物技術學系', '醫學系', '物理治療學系', '職能治療學系', '藥學系', '牙醫學系', '公共衛生學系'
    ],
    '社會科學院': ['法律學系', '政治學系', '經濟學系', '心理學系'],
    '生物科學與科技學院': ['生命科學系', '生物科技與產業科學學系'],
    '跨院之學位學程': ['全校不分系學士學位學程']
};
const DEPARTMENT_COLLEGE = new Map(Object.entries(COLLEGE_DEPARTMENTS).flatMap(([college, list]) => list.map(d => [d, college])));
const GRADE_NAMES = ['', '一', '二', '三', '四', '五', '六', '七', '八'];

/** 系名或開課單位（「中文系 CL」「建築學系 (五年制)」）→ 正式系名；認不得時回傳空字串 */
function toDepartment(text) {
    const unit = String(text || '').replace(/\s*[（(].*$/, '').replace(/\s+[A-Za-z]+$/, '').trim();
    if (unit === '不分系學程') return '全校不分系學士學位學程';
    const name = normalizeDepartmentName(unit);
    return DEPARTMENT_COLLEGE.has(name) ? name : '';
}

/** 規劃學期（「三上」）→ 年級 */
function gradeOfSemester(sem) {
    const acad = semesterToAcademic(sem, 1);
    return acad ? Math.floor(acad.key / 10) : null;
}

/**
 * 使用者的選課身分
 * @param {string|null} [sem] 要排入的規劃學期；不填時以 academicYear（預設為開課資料的學年）換算年級
 */
function getEligibilityContext(sem = null, data = appData, academicYear = null) {
    let grade = sem ? gradeOfSemester(sem) : null;
    if (!sem) {
        const year = academicYear || parseInt(window.COURSE_CATALOG_META && window.COURSE_CATALOG_META.semester, 10);
        const entry = getEntryAcademicYear();
        if (year && entry && year >= entry) grade = year - entry + 1;
    }
    if (isMasterMode(data)) {
        const program = getMasterProgram(data.masterProgram, data.masterCustom);
        return {
            isMaster: true, grade,
            programDegree: program.degree, college: program.college,
            units: program.catalogDepts || []
        };
    }
    const cross = data.crossMajor || {};
    const dept = toDepartment(data.deptName);
    return {
        isMaster: false, grade, dept, college: DEPARTMENT_COLLEGE.get(dept) || '',
        crossDept: ['雙主修', '輔系'].includes(cross.type) ? toDepartment(cross.name) : '', crossType: cross.type
    };
}

const OK = { status: 'ok' };
const blocked = reason => ({ status: 'blocked', reason });
const unknown = reason => ({ status: 'unknown', reason });

/** 限定開課單位（units 為系所簡稱）；label 用於說明 */
function checkUnits(units, label, ctx) {
    if (ctx.isMaster) {
        if (!ctx.units.length) return unknown(`${label}，尚未設定所別`);
        if (units.some(u => ctx.units.some(own => u.startsWith(own)))) return OK;
        // 例如機械所遇到「限機械系」：系所合一時不一定不能選
        const stem = u => u.replace(/\s+[A-Za-z]+$/, '').replace(/[系所]$/, '');
        if (units.some(u => ctx.units.some(own => stem(u) === stem(own)))) return unknown(`${label}，研究生是否可選請向系所確認`);
        return blocked(`${label}，你不是該系所的學生`);
    }
    if (!ctx.dept) return unknown(`${label}，尚未設定科系`);
    const depts = units.map(toDepartment);
    if (depts.includes(ctx.dept)) return OK;
    if (ctx.crossDept && depts.includes(ctx.crossDept)) return unknown(`${label}，${ctx.crossType}生是否可選請向系所確認`);
    return blocked(`${label}，你是${ctx.dept}`);
}

function checkColleges(colleges, label, ctx) {
    if (!ctx.college || ctx.college === '自訂') return unknown(`${label}，無法判斷你的學院`);
    if (colleges.includes(ctx.college)) return OK;
    // 跨院學程與校級學程不屬於任何學院，學校怎麼認定不一定
    if (['跨院之學位學程', '校級學位學程'].includes(ctx.college)) return unknown(label);
    return blocked(`${label}，你是${ctx.college}`);
}

/** 單一限修條件 */
function checkRestriction(text, course, ctx, ignoreGrade) {
    let m;
    if ((m = text.match(/^限(\d)年級以上選課$/))) {
        if (ctx.isMaster || ignoreGrade) return OK;
        if (!ctx.grade) return unknown(`限 ${m[1]} 年級以上，尚未設定入學年度`);
        return ctx.grade >= Number(m[1]) ? OK : blocked(`限 ${m[1]} 年級以上，你是大${GRADE_NAMES[ctx.grade] || ctx.grade}`);
    }
    if ((m = text.match(/^限([碩博])([一二三四五六七])以上選課$/))) {
        const label = `限${m[1]}${m[2]}以上`;
        if (!ctx.isMaster) return blocked(`${label}，你是大學部`);
        const isDoctor = ctx.programDegree === '博士班';
        if (m[1] === '碩' && isDoctor) return OK;
        if (m[1] === '博' && !isDoctor) return blocked(`${label}，你是${ctx.programDegree}`);
        if (ignoreGrade) return OK;
        if (!ctx.grade) return unknown(`${label}，尚未設定入學年度`);
        return ctx.grade >= GRADE_NAMES.indexOf(m[2]) ? OK : blocked(`${label}，你是${m[1]}${GRADE_NAMES[ctx.grade]}`);
    }
    if (text === '限碩專選修') {
        if (ctx.programDegree === '碩士在職專班') return OK;
        return ctx.programDegree === '博士班' ? unknown('限碩士在職專班') : blocked('限碩士在職專班');
    }
    if (text === '限大一新生') {
        if (ctx.isMaster) return blocked('限大一新生');
        if (ignoreGrade) return OK;
        if (!ctx.grade) return unknown('限大一新生，尚未設定入學年度');
        return ctx.grade === 1 ? OK : blocked(`限大一新生，你是大${GRADE_NAMES[ctx.grade] || ctx.grade}`);
    }
    if (text === '限本系') {
        const units = [course.dept, ...(course.alsoListed || []).map(l => l.dept)].filter(Boolean);
        return checkUnits(units, `限本系（${units.map(u => u.replace(/\s+[A-Za-z]+$/, '')).join('、')}）`, ctx);
    }
    if (text === '限以上選課') return unknown('學校資料只寫「限以上選課」，沒有寫年級');

    const names = text.replace(/^限/, '').split(/[／,，、]/).map(s => s.trim()).filter(Boolean);
    const isCollege = names.length && names.every(n => COLLEGE_DEPARTMENTS[n]);
    // 通識常一次列出九個學院或四十幾個系，全部列出來反而看不出重點
    const kind = isCollege ? '學院' : '學系';
    const known = isCollege ? ctx.college : (ctx.isMaster ? ctx.units.length : ctx.dept);
    const short = names.length <= 3 ? `限${names.join('、')}` : (known ? `只開放 ${names.length} 個${kind}，不含你的${kind}` : `只開放 ${names.length} 個${kind}`);
    if (isCollege) return checkColleges(names, short, ctx);
    if (names.length && names.every(toDepartment)) return checkUnits(names, short, ctx);
    return unknown(text);
}

/** 校課程（國防、師培、服務學習、華語等）依選課公告第 2 階段才開放，課程資料的限修欄不一定會寫 */
function opensInSecondStage(course) {
    const [, unit, no] = /^([A-Z]\w)-(\d+)/.exec(course.deptSeq || '') || [];
    return !!unit && !course.isHistory
        && ENROLL_SCHEDULE.secondStageUnits.some(r => r.unit === unit && Number(no) >= (r.from || 0));
}

/**
 * @param {object} course 課程資料（需有 restrictions、dept）
 * @param {object} [ctx]  getEligibilityContext() 的結果
 * @param {object} [options]
 * @param {boolean} [options.ignoreGrade] 不檢查年級；歷年課程是規劃未來用，預設不看目前年級
 * @returns {{ status: 'ok'|'unknown'|'blocked', reasons: string[], firstStageClosed: boolean }}
 */
function checkEligibility(course, ctx = getEligibilityContext(), { ignoreGrade = !!course.isHistory } = {}) {
    const all = course.restrictions || [];
    const rules = all.filter(r => r !== '第一階段不受理選課');
    const results = rules.map(r => checkRestriction(r, course, ctx, ignoreGrade));
    const status = ['blocked', 'unknown'].find(s => results.some(r => r.status === s)) || 'ok';
    return {
        status,
        reasons: results.filter(r => r.status === status && r.reason).map(r => r.reason),
        firstStageClosed: rules.length !== all.length || opensInSecondStage(course)
    };
}

/**
 * 候選庫裡的課：首頁不預先下載全校課程資料，還沒載入時改讀加入候選當下寫進備註的限修條件
 */
function checkStoredEligibility(item) {
    const record = item.catalogId ? findCatalogCourse(item.catalogId) : null;
    if (record) return checkEligibility(record);
    if (!item.catalogId) return null;
    const line = String(item.notes || '').split('\n').find(l => /^(限|第一階段不受理選課)/.test(l));
    const restrictions = line ? line.split('、').filter(r => /^限.+|^第一階段不受理選課$/.test(r)) : [];
    const year = parseInt((/^(\d+)-\d_/.exec(item.catalogId) || [])[1], 10) || null;
    return checkEligibility({ restrictions, dept: item.dept, deptSeq: item.deptSeq, isHistory: !year }, getEligibilityContext(null, appData, year));
}

function eligibilityBadgeHTML(result) {
    if (!result || result.status === 'ok') return '';
    const isBlocked = result.status === 'blocked';
    return `<span class="tf-badge ${isBlocked ? 'tf-badge-danger' : 'tf-badge-neutral'}" title="${escapeHTML(result.reasons.join('；'))}">${isBlocked ? '可能不能選' : '限修待確認'}</span>`;
}

/** 課程詳情、排入視窗用的完整說明；沒有要提醒的事情時回傳空字串 */
function eligibilityNoticeHTML(result) {
    if (!result || (result.status === 'ok' && !result.firstStageClosed)) return '';
    const lines = [...result.reasons];
    if (result.firstStageClosed) lines.push('第一階段不受理選課，要等第二階段起才能選');
    return `
        <div class="tf-eligibility-note is-${result.status}">
            <div class="tf-eligibility-head"><span>限修條件</span>${eligibilityBadgeHTML(result)}</div>
            ${lines.map(l => `<div>${escapeHTML(l)}。</div>`).join('')}
            ${result.status === 'ok' ? '' : '<div class="master-muted">依「設定」的科系與入學年度判斷，實際以選課系統為準。</div>'}
        </div>`;
}

// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('eligibility', {
    getEligibilityContext, checkEligibility, checkStoredEligibility, eligibilityBadgeHTML, eligibilityNoticeHTML
});
})();
