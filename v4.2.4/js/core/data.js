// ============================================================
// 💾 Data Store Core (TimeFlow v4.2.4 - Strict Period Whitelist)
// ============================================================
// 儲存用的 key 加上 timeflow_ 前綴：GitHub Pages 上同帳號的其他專案與本站共用 localStorage，
// 用太通用的名稱（舊版的 'mySchedule'）容易互相覆蓋。舊資料會在第一次載入時自動搬過來。
var STORAGE_KEY = window.STORAGE_KEY || 'timeflow_data';
window.STORAGE_KEY = STORAGE_KEY;
var LEGACY_STORAGE_KEY = 'mySchedule';
const MIGRATION_BACKUP_KEY = 'timeflow_migration_backup';

// 🛡️ 成大官方 14 節次法定白名單
const VALID_PERIOD_SET = new Set(['1', '2', '3', '4', 'N', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D']);

var TimeEngine = window.TimeEngine || {
    formatDate(d) {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    },

    parseDate(str) {
        if (!str || typeof str !== 'string') return new Date();
        const parts = str.split('-').map(Number);
        if (parts.length < 3 || parts.some(isNaN)) return new Date();
        return new Date(parts[0], parts[1] - 1, parts[2]);
    }
};
window.TimeEngine = TimeEngine;

var SEMESTER_NUM_MAP = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

function sortSemesterOrder(orderList = []) {
    const getIndex = s => {
        if (typeof s !== 'string') return 999;
        const m = s.match(/^([一二三四五六七八九十\d]+)(上|下|暑)$/);
        if (!m) return 999;
        const yIdx = SEMESTER_NUM_MAP.indexOf(m[1]);
        const termIdx = m[2] === '上' ? 0 : (m[2] === '下' ? 1 : 2);
        return (yIdx >= 0 ? yIdx : 10) * 3 + termIdx;
    };
    orderList.sort((a, b) => getIndex(a) - getIndex(b));
    return orderList;
}

function getNextSemesterName(orderList = []) {
    const regularList = orderList.filter(s => typeof s === 'string' && (s.endsWith('上') || s.endsWith('下')));
    if (regularList.length === 0) return '一上';
    
    const last = regularList[regularList.length - 1];
    const match = last.match(/^([一二三四五六七八九十\d]+)(上|下)$/);
    if (!match) return '五上';

    const y = match[1];
    const t = match[2];
    const yIdx = SEMESTER_NUM_MAP.indexOf(y);

    if (t === '上') {
        return `${y}下`;
    } else {
        const nextY = (yIdx !== -1 && yIdx + 1 < SEMESTER_NUM_MAP.length) ? SEMESTER_NUM_MAP[yIdx + 1] : '五';
        return `${nextY}上`;
    }
}

/** 依背景色決定文字用深色或白色 */
function getContrastTextColor(hex) {
    if (!hex || typeof hex !== 'string') return '#ffffff';
    let cleanHex = hex.replace('#', '');
    if (cleanHex.length === 3) {
        cleanHex = cleanHex.split('').map(c => c + c).join('');
    }
    const r = parseInt(cleanHex.substring(0, 2), 16) || 0;
    const g = parseInt(cleanHex.substring(2, 4), 16) || 0;
    const b = parseInt(cleanHex.substring(4, 6), 16) || 0;
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 140 ? '#0f172a' : '#ffffff';
}

// 🌟 課程資料正規化 (嚴格節次白名單過濾)
function normalizeCourseData(c) {
    if (!c || typeof c !== 'object') return null;

    let cleanId;
    if (typeof c.id === 'number' && !isNaN(c.id) && c.id > 0) {
        cleanId = c.id;
    } else if (typeof c.id === 'string' && /^\d+$/.test(c.id.trim())) {
        cleanId = Number(c.id.trim());
    } else {
        cleanId = Date.now() + Math.floor(Math.random() * 10000);
    }

    const rawColor = typeof c.color === 'string' ? c.color.trim() : '';
    const color = /^#[0-9a-fA-F]{3,8}$/.test(rawColor) ? rawColor : '#2563eb';

    const isWaived = (c.status === '已抵免');
    const rawScore = (!isWaived && c.score !== undefined && c.score !== null && c.score !== '') ? parseFloat(c.score) : null;
    const score = (rawScore !== null && !isNaN(rawScore) && rawScore >= 0 && rawScore <= 100) ? rawScore : null;
    
    const isPassed = isWaived ? true : (c.status === '已取得' || (c.status === undefined && c.passed !== false));
    const status = isWaived ? '已抵免' : (['修讀中', '未取得', '已取得'].includes(c.status) ? c.status : (isPassed ? '已取得' : '未取得'));

    // 🛡️ 節次白名單檢驗：僅允許 VALID_PERIOD_SET 中的字元
    const safeSlots = Array.isArray(c.slots) ? c.slots.filter(s => s && typeof s === 'object').map(s => {
        const dayNum = parseInt(s.day, 10);
        const validDay = (!isNaN(dayNum) && dayNum >= 1 && dayNum <= 7) ? dayNum : 1;
        const validPeriods = Array.isArray(s.periods) 
            ? s.periods
                .map(p => String(p).trim().toUpperCase())
                .filter(p => VALID_PERIOD_SET.has(p))
            : [];
        return { day: validDay, periods: validPeriods };
    }) : [];

    return {
        id: cleanId,
        code: typeof c.code === 'string' ? c.code.slice(0, 30) : '',
        // 由找課加入的課程記錄其課程資料庫 id，供先修規則精準比對班別
        catalogId: typeof c.catalogId === 'string' ? c.catalogId.slice(0, 60) : '',
        // 由找課加入的課程記錄來源：開課系所、系號-序號、資料來源
        dept: typeof c.dept === 'string' ? c.dept.slice(0, 40) : '',
        deptSeq: typeof c.deptSeq === 'string' ? c.deptSeq.slice(0, 20) : '',
        source: typeof c.source === 'string' ? c.source.slice(0, 40) : '',
        name: typeof c.name === 'string' ? (c.name.trim().slice(0, 120) || '未命名課程') : '未命名課程',
        credits: (!isNaN(parseFloat(c.credits)) && parseFloat(c.credits) >= 0) ? parseFloat(c.credits) : 0,
        type: (typeof c.type === 'string' && c.type.trim()) ? c.type.trim().slice(0, 30) : '系定必修',
        status: status,
        score: score,
        passed: isPassed,
        isTentative: !!c.isTentative,
        isNoSchedule: !!c.isNoSchedule,
        slots: safeSlots,
        color: color,
        textColor: getContrastTextColor(color),
        recurring: c.recurring !== false,
        teacher: typeof c.teacher === 'string' ? c.teacher.slice(0, 50) : '',
        room: typeof c.room === 'string' ? c.room.slice(0, 50) : '',
        url: typeof c.url === 'string' ? c.url.slice(0, 300) : '',
        notes: typeof c.notes === 'string' ? c.notes.slice(0, 500) : '',
        frequency: ['weekly', 'odd', 'even'].includes(c.frequency) ? c.frequency : 'weekly',
        overrides: normalizeOverrides(c.overrides)
    };
}

// 候選課另存所屬學期，舊備份沒有此欄位時維持通用。
function normalizeWishlist(items, order) {
    return items.map(item => {
        const course = normalizeCourseData(item);
        if (course && typeof item.semester === 'string' && order.includes(item.semester)) {
            course.semester = item.semester;
        }
        if (course && item.mustTake === true) course.mustTake = true;
        return course;
    }).filter(Boolean);
}

/**
 * 課程的 overrides 目前沒有任何畫面使用，只是原樣保存；限制大小避免被塞入大量資料
 */
function normalizeOverrides(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    try {
        const text = JSON.stringify(raw);
        return text.length <= 2000 ? JSON.parse(text) : {};
    } catch (e) {
        return {};
    }
}

/**
 * 轉系前的備份（供「復原轉系」使用）：格式不符就丟棄
 */
function normalizeTransferBackup(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (typeof raw.deptName !== 'string' || isNaN(parseInt(raw.entryYear, 10))) return null;
    const types = {};
    if (raw.types && typeof raw.types === 'object' && !Array.isArray(raw.types)) {
        Object.entries(raw.types).slice(0, 2000).forEach(([id, type]) => {
            if (/^\d{1,20}$/.test(id) && typeof type === 'string') types[id] = type.slice(0, 30);
        });
    }
    const cross = (raw.crossMajor && typeof raw.crossMajor === 'object') ? raw.crossMajor : {};
    return {
        savedAt: typeof raw.savedAt === 'string' ? raw.savedAt.slice(0, 30) : '',
        toDept: typeof raw.toDept === 'string' ? raw.toDept.slice(0, 50) : '',
        deptName: raw.deptName.slice(0, 50),
        entryYear: parseInt(raw.entryYear, 10),
        crossMajor: {
            type: ['none', '雙主修', '輔系', '學分學程'].includes(cross.type) ? cross.type : 'none',
            name: typeof cross.name === 'string' ? cross.name.slice(0, 50) : '',
            target: parseFloat(cross.target) || 40
        },
        types
    };
}

/**
 * 碩士班設定欄位正規化（讀取 localStorage 與匯入 JSON 時共用）
 */
function normalizeMasterSettings(d) {
    d.degree = d.degree === 'master' ? 'master' : 'bachelor';
    d.masterProgram = typeof d.masterProgram === 'string' ? d.masterProgram.slice(0, 60) : '電機工程學系碩士班';
    const year = parseInt(d.masterEntryYear, 10);
    d.masterEntryYear = (!isNaN(year) && year >= 100 && year <= 200) ? year : 115;
    d.masterDuration = ['1', '1.5', '2'].includes(String(d.masterDuration)) ? String(d.masterDuration) : '2';
    const hours = parseFloat(d.masterEthicsHours);
    d.masterEthicsHours = (!isNaN(hours) && hours >= 0 && hours <= 99) ? hours : 0;
    const remedial = (d.masterRemedialDone && typeof d.masterRemedialDone === 'object' && !Array.isArray(d.masterRemedialDone)) ? d.masterRemedialDone : {};
    d.masterRemedialDone = {};
    Object.keys(remedial).slice(0, 20).forEach(k => {
        if (remedial[k] === true) d.masterRemedialDone[String(k).slice(0, 30)] = true;
    });
    d.masterCustom = normalizeMasterCustom(d.masterCustom);
    return d;
}

/**
 * 碩士班自訂規則正規化：數值限制在合理範圍、課程清單限長度與數量
 */
function normalizeMasterCustom(raw) {
    const c = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    const num = (v, def, min, max) => {
        const n = parseFloat(v);
        return (!isNaN(n) && n >= min && n <= max) ? n : def;
    };
    const list = v => (Array.isArray(v) ? v : [])
        .filter(x => typeof x === 'string' && x.trim())
        .map(x => x.trim().slice(0, 40))
        .slice(0, 10);
    const waived = parseFloat(c.maxWaived);
    return {
        name: typeof c.name === 'string' ? c.name.trim().slice(0, 30) : '',
        totalCredits: num(c.totalCredits, 24, 0, 99),
        thesisCredits: num(c.thesisCredits, 6, 0, 30),
        maxExternal: num(c.maxExternal, 12, 0, 99),
        maxWaived: (!isNaN(waived) && waived >= 0 && waived <= 99) ? waived : null,
        seminarCount: num(c.seminarCount, 4, 0, 12),
        requiredCourses: list(c.requiredCourses),
        remedial: list(c.remedial),
        ethicsHours: num(c.ethicsHours, 0, 0, 99)
    };
}

/**
 * 學分學程／微學程（program-check.js）正規化：限制數量與長度，id 只允許 p + 數字
 */
// 手動忽略先修檢查的課程（名稱相近造成誤判時使用）：[{ key, name }]
const MAX_IGNORED_PREREQS = 100;
function normalizeIgnoredPrereqs(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    raw.forEach(item => {
        if (!item || typeof item !== 'object' || typeof item.key !== 'string') return;
        const key = item.key.trim().slice(0, 80);
        if (!/^(code|name):.+/.test(key) || seen.has(key)) return;
        seen.add(key);
        out.push({ key, name: (typeof item.name === 'string' ? item.name : key).trim().slice(0, 60) || key });
    });
    return out.slice(0, MAX_IGNORED_PREREQS);
}

// 每學期的志願組與選課結果。
const ENROLL_MAX_GROUPS = 12;
const ENROLL_MAX_OPTIONS = 8;
const ENROLL_RESULT_KEY = /^(catalog:.{1,60}|[pw]:\d{1,20})$/u;
function normalizeEnrollPlans(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    const SEM = /^([一二三四五六七八九十\d]{1,4})(上|下|暑)$/;
    Object.keys(raw).slice(0, 16).forEach(sem => {
        if (!SEM.test(sem)) return;
        const plan = raw[sem];
        if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return;
        const seenGroupIds = new Set();
        const groups = [];
        (Array.isArray(plan.groups) ? plan.groups : []).slice(0, ENROLL_MAX_GROUPS).forEach((g, i) => {
            if (!g || typeof g !== 'object') return;
            let id = typeof g.id === 'string' && /^[\w-]{1,24}$/.test(g.id) ? g.id : `g${i + 1}`;
            while (seenGroupIds.has(id)) id += 'x';
            seenGroupIds.add(id);
            const options = [];
            (Array.isArray(g.options) ? g.options : []).slice(0, ENROLL_MAX_OPTIONS * 2).forEach(o => {
                const s = String(o).slice(0, 40);
                if (s && !options.includes(s)) options.push(s);
            });
            const selections = (Array.isArray(g.selections) ? g.selections : []).slice(0, ENROLL_MAX_OPTIONS)
                .filter(key => typeof key === 'string' && ENROLL_RESULT_KEY.test(key));
            groups.push({
                id,
                name: (typeof g.name === 'string' && g.name.trim() ? g.name.trim() : `志願組 ${i + 1}`).slice(0, 40),
                optional: !!g.optional,
                options: options.slice(0, ENROLL_MAX_OPTIONS),
                ...(selections.length ? { selections: [...new Set(selections)] } : {})
            });
        });
        const results = {};
        if (plan.results && typeof plan.results === 'object' && !Array.isArray(plan.results)) {
            Object.entries(plan.results).slice(0, IMPORT_MAX_COURSES_PER_SEM + IMPORT_MAX_WISHLIST).forEach(([key, value]) => {
                if (ENROLL_RESULT_KEY.test(key) && ['selected', 'rejected'].includes(value)) results[key] = value;
            });
        }
        if (groups.length || Object.keys(results).length) out[sem] = { groups, ...(Object.keys(results).length ? { results } : {}) };
    });
    return out;
}

const MAX_PROGRAMS = 10;

function normalizeProgram(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
    if (!name) return null;
    const names = v => (Array.isArray(v) ? v : [])
        .filter(x => typeof x === 'string' && x.trim())
        .map(x => x.trim().slice(0, 60))
        .slice(0, 80);
    const credits = parseFloat(raw.targetCredits);
    return {
        id: (typeof raw.id === 'string' && /^p\d{1,20}$/.test(raw.id)) ? raw.id : `p${Date.now()}${Math.floor(Math.random() * 1000)}`,
        name,
        kind: ['學分學程', '微學程', '其他'].includes(raw.kind) ? raw.kind : '學分學程',
        targetCredits: (!isNaN(credits) && credits >= 0 && credits <= 99) ? credits : 20,
        required: names(raw.required),
        electives: names(raw.electives),
        extraIds: (Array.isArray(raw.extraIds) ? raw.extraIds : [])
            .map(String).filter(x => /^\d{1,20}$/.test(x)).slice(0, 80)
    };
}

function normalizePrograms(raw) {
    const seen = new Set();
    return (Array.isArray(raw) ? raw : []).map(normalizeProgram).filter(p => {
        if (!p || seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
    }).slice(0, MAX_PROGRAMS);
}

/**
 * 雙主修／輔系／學分學程設定：類別只接受選單上的四種
 */
function normalizeCrossMajor(raw) {
    const c = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    const target = Number(c.target);
    return {
        type: ['none', '雙主修', '輔系', '學分學程'].includes(c.type) ? c.type : 'none',
        name: typeof c.name === 'string' ? c.name.slice(0, 50) : '',
        target: (!isNaN(target) && target >= 0 && target <= 300) ? target : 40
    };
}

function normalizeCourseMapHidden(raw) {
    return Array.isArray(raw)
        ? raw.filter(n => typeof n === 'string' && n.trim()).map(n => n.slice(0, 60)).slice(0, 200)
        : [];
}

const IMPORT_MAX_SEMESTERS = 16;       // 最多 16 個學期
const IMPORT_MAX_COURSES_PER_SEM = 40; // 單學期最多 40 門課
const IMPORT_MAX_WISHLIST = 60;        // 候選庫最多 60 門課
const IMPORT_SEM_NAME_REGEX = /^([一二三四五六七八九十\d]{1,4})(上|下|暑)$/;
const MAX_PERSONAL_EVENTS = 40;

// 方案只保存可調整的課。已結算／抵免的課永遠取自目前正式課表。
function normalizePlanner(raw) {
    const planner = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return planner;
    for (const [sem, value] of Object.entries(raw).slice(0, IMPORT_MAX_SEMESTERS)) {
        if (!IMPORT_SEM_NAME_REGEX.test(sem) || !value || typeof value !== 'object') continue;
        const plans = {};
        for (const key of ['A', 'B', 'C']) {
            const plan = value.plans?.[key];
            if (!Array.isArray(plan)) continue;
            plans[key] = plan.slice(0, IMPORT_MAX_COURSES_PER_SEM).map(normalizeCourseData).filter(Boolean)
                .map(c => ({ ...c, status: '修讀中', score: null, passed: true }));
        }
        const events = [];
        for (const item of Array.isArray(value.events) ? value.events.slice(0, MAX_PERSONAL_EVENTS) : []) {
            if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
            const day = Number(item.day);
            const start = periodOrder.indexOf(item.start);
            const end = periodOrder.indexOf(item.end);
            if (!Number.isInteger(day) || day < 1 || day > 7 || start < 0 || end < start) continue;
            const frequency = ['odd', 'even'].includes(item.frequency) ? item.frequency : 'weekly';
            events.push({ name: item.name.trim().slice(0, 40), day, start: item.start, end: item.end, frequency });
        }
        planner[sem] = { plans, events };
    }
    return planner;
}

// appData 目前使用的所有欄位；清單以外的欄位只保留簡單的值（見 normalizeAppExtras）
const KNOWN_APP_KEYS = new Set([
    'deptName', 'entryYear', 'currentSemester', 'semesterOrder', 'semesters', 'wishlist',
    'targetCredits', 'targetRequired', 'targetReqElective', 'targetElective', 'maxOutElective',
    'englishWaived', 'englishPassed', 'showNoon', 'showNight', 'showWeekend', 'crossMajor',
    'degree', 'masterProgram', 'masterEntryYear', 'masterDuration', 'masterEthicsHours',
    'masterRemedialDone', 'masterCustom', 'transferBackup', 'programs', 'enrollPlans',
    'ignoredPrereqs', 'hidePrereqCheck', 'courseMapHidden', 'ccepTargetDept', 'ccepCollege', 'onboardingDone',
    'lastBackupAt', 'backupRemindedAt', 'catalogSyncNotified', 'planner'
]);

/**
 * 課程以外的設定欄位正規化。讀取 localStorage 與匯入 JSON 共用同一份，
 * 避免兩邊規則不一致（例如匯入後要等重新整理才被清洗）。
 */
function normalizeAppExtras(d) {
    normalizeMasterSettings(d);
    d.crossMajor = normalizeCrossMajor(d.crossMajor);
    d.transferBackup = normalizeTransferBackup(d.transferBackup);
    d.programs = normalizePrograms(d.programs);
    d.enrollPlans = normalizeEnrollPlans(d.enrollPlans);
    d.planner = normalizePlanner(d.planner);
    d.ignoredPrereqs = normalizeIgnoredPrereqs(d.ignoredPrereqs);
    d.hidePrereqCheck = d.hidePrereqCheck === true;
    d.courseMapHidden = normalizeCourseMapHidden(d.courseMapHidden);
    if (d.onboardingDone !== undefined) d.onboardingDone = d.onboardingDone === true;
    ['lastBackupAt', 'backupRemindedAt'].forEach(key => {
        if (d[key] === undefined) return;
        const n = Number(d[key]);
        if (Number.isFinite(n) && n > 0) d[key] = n;
        else delete d[key];
    });
    if (d.catalogSyncNotified !== undefined) {
        if (typeof d.catalogSyncNotified === 'string') d.catalogSyncNotified = d.catalogSyncNotified.slice(0, 10);
        else delete d.catalogSyncNotified;
    }
    ['ccepTargetDept', 'ccepCollege'].forEach(key => {
        if (d[key] === undefined) return;
        if (typeof d[key] === 'string') d[key] = d[key].slice(0, 60);
        else delete d[key];
    });
    // 不認得的欄位：只保留布林、數字與短字串，物件／陣列／長字串一律丟棄
    Object.keys(d).forEach(key => {
        if (KNOWN_APP_KEYS.has(key)) return;
        const v = d[key];
        const simple = typeof v === 'boolean' || (typeof v === 'number' && isFinite(v)) || (typeof v === 'string' && v.length <= 100);
        if (!simple) delete d[key];
    });
    return d;
}

var appData = (function() {
    const read = key => {
        try {
            const raw = localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : null;
            return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : null;
        } catch (e) {
            return null;
        }
    };
    // 新 key 沒有資料時，改讀舊版的 key（搬移在下方 migrateLegacyStorage 完成）
    return read(STORAGE_KEY) || (STORAGE_KEY !== LEGACY_STORAGE_KEY ? read(LEGACY_STORAGE_KEY) : null);
})() || {
    deptName: "電機工程學系",
    entryYear: 118,
    currentSemester: "一上",
    semesterOrder: ["一上", "一下", "二上", "二下", "三上", "三下", "四上", "四下"],
    semesters: {
        "一上": [], "一下": [], "二上": [], "二下": [], "三上": [], "三下": [], "四上": [], "四下": []
    },
    wishlist: [],
    targetCredits: 138, 
    targetRequired: 59,
    targetReqElective: 3,
    targetElective: 51,
    maxOutElective: 9,
    englishWaived: 0,
    englishPassed: false,
    showNoon: true,
    showNight: false,
    showWeekend: false,
    crossMajor: { type: "none", name: "", target: 40 }
};
window.appData = appData;

const hasNum = v => v !== undefined && v !== null && v !== '' && !isNaN(Number(v));
if (!appData.deptName || typeof appData.deptName !== 'string') appData.deptName = "電機工程學系";
if (!hasNum(appData.entryYear)) appData.entryYear = 118;
if (!hasNum(appData.targetCredits)) appData.targetCredits = 138;
if (!hasNum(appData.targetRequired)) appData.targetRequired = 59;
if (!hasNum(appData.targetReqElective)) appData.targetReqElective = 3;
if (!hasNum(appData.targetElective)) appData.targetElective = 51;
if (!hasNum(appData.maxOutElective)) appData.maxOutElective = 9;
if (!hasNum(appData.englishWaived)) appData.englishWaived = 0;
if (appData.showNoon === undefined) appData.showNoon = true;
if (appData.showNight === undefined) appData.showNight = false;
if (appData.showWeekend === undefined) appData.showWeekend = false;
if (!appData.wishlist || !Array.isArray(appData.wishlist)) appData.wishlist = [];
if (!appData.semesters || typeof appData.semesters !== 'object' || Array.isArray(appData.semesters)) appData.semesters = {};
normalizeAppExtras(appData);
if (!appData.semesterOrder || !Array.isArray(appData.semesterOrder) || appData.semesterOrder.length === 0) {
    appData.semesterOrder = ["一上", "一下", "二上", "二下", "三上", "三下", "四上", "四下"];
}

Object.keys(appData.semesters).forEach(sem => {
    const rawList = Array.isArray(appData.semesters[sem]) ? appData.semesters[sem] : [];
    appData.semesters[sem] = rawList.map(normalizeCourseData).filter(Boolean);
});
appData.wishlist = normalizeWishlist(appData.wishlist, appData.semesterOrder);

appData.semesterOrder.forEach(sem => {
    if (!Array.isArray(appData.semesters[sem])) {
        appData.semesters[sem] = [];
    }
});

sortSemesterOrder(appData.semesterOrder);
if (!appData.currentSemester || typeof appData.currentSemester !== 'string' || !appData.semesterOrder.includes(appData.currentSemester)) {
    appData.currentSemester = appData.semesterOrder[0] || "一上";
}

/**
 * 舊版把資料存在 'mySchedule'：正規化後寫到新 key，確認寫入成功才刪掉舊的。
 */
(function migrateLegacyStorage() {
    if (STORAGE_KEY === LEGACY_STORAGE_KEY) return;
    try {
        if (localStorage.getItem(LEGACY_STORAGE_KEY) === null) return;
        if (localStorage.getItem(STORAGE_KEY) === null) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
        }
        if (localStorage.getItem(STORAGE_KEY) !== null) localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch (e) {
        console.warn('舊版資料搬移失敗，先保留原本的資料：', e);
    }
})();

function saveData(data = appData) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        return true;
    } catch (e) {
        console.error("儲存資料至 localStorage 失敗:", e);
        // 儲存失敗時使用者會以為已存好，必須明確提醒並提供匯出
        if (window.TimeFlowNotify) {
            const isQuota = e && (e.name === 'QuotaExceededError' || e.code === 22);
            TimeFlowNotify.showBanner('save-failed',
                isQuota
                    ? '⚠️ 瀏覽器儲存空間已滿，剛才的變更沒有存下來。請先匯出 JSON 備份，以免重新整理後遺失。'
                    : '⚠️ 瀏覽器無法儲存資料（可能是無痕模式或已封鎖網站資料），剛才的變更沒有存下來。請先匯出 JSON 備份。',
                { type: 'danger', actionLabel: '匯出備份', onAction: exportData });
        }
        return false;
    }
}

// 讓 TimeFlowStore.commit() 透過這裡存檔；appData 匯入時會整個換掉，因此以函式取得最新值
TimeFlowStore.setPersister(saveData);
TimeFlowStore.setStateGetter(() => appData);

/**
 * 請瀏覽器把本站資料標為「持久保存」，避免空間不足或久未造訪時被自動清除。
 * Chrome／Edge 會依使用情況自動決定；Firefox 可能跳出詢問，因此只在有課程資料後詢問一次。
 */
function requestPersistentStorage() {
    if (!navigator.storage || typeof navigator.storage.persist !== 'function') return;
    const hasCourses = Object.values(appData.semesters || {}).some(list => list && list.length > 0);
    if (!hasCourses) return;
    navigator.storage.persisted().then(persisted => {
        if (persisted) return;
        try {
            if (localStorage.getItem('timeflow_persist_asked') === '1') return;
            localStorage.setItem('timeflow_persist_asked', '1');
        } catch (e) { /* 無法記錄也照樣請求 */ }
        return navigator.storage.persist();
    }).catch(() => {});
}
window.addEventListener('DOMContentLoaded', requestPersistentStorage);

// ── 備份提醒：資料只存在這個瀏覽器，有課程後每 30 天提醒匯出一次（同一則提醒至少隔 7 天） ──
const BACKUP_REMIND_AFTER_DAYS = 30;
const BACKUP_REMIND_GAP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function checkBackupReminder(now = Date.now()) {
    const hasCourses = Object.values(appData.semesters || {}).some(list => list && list.length > 0);
    if (!hasCourses || !window.TimeFlowNotify) return false;
    const last = Number(appData.lastBackupAt) || 0;
    const reminded = Number(appData.backupRemindedAt) || 0;
    if (now - last < BACKUP_REMIND_AFTER_DAYS * DAY_MS || now - reminded < BACKUP_REMIND_GAP_DAYS * DAY_MS) return false;

    const days = last ? Math.floor((now - last) / DAY_MS) : 0;
    const message = last
        ? `距離上次備份已經 ${days} 天。課表只存在這個瀏覽器，建議再匯出一次備份檔。`
        : '課表只存在這個瀏覽器，清除瀏覽資料或換電腦就會不見，建議匯出備份檔。';
    appData.backupRemindedAt = now;
    saveData();
    TimeFlowNotify.showBanner('backup-reminder', message, { type: 'warning', actionLabel: '立即備份', onAction: exportData });
    return true;
}
window.addEventListener('DOMContentLoaded', () => setTimeout(() => checkBackupReminder(), 0));

function exportData() {
    if (isGradePrivacyEnabled() &&
        !confirm('JSON 備份會包含完整成績與備註。確定要下載嗎？')) return;
    appData.lastBackupAt = Date.now();
    saveData();
    const todayStr = TimeEngine.formatDate(new Date());
    const safeDept = (appData.deptName || '個人課表').replace(/[\/\\:*?"<>|]/g, '_');
    const json = JSON.stringify(appData, null, 2);
    const filename = `TimeFlow_修課規劃備份_${safeDept}_${todayStr}.json`;
    const downloadAnchor = document.createElement('a');
    if (typeof Blob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        downloadAnchor.setAttribute("href", url);
        downloadAnchor.setAttribute("download", filename);
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        setTimeout(() => {
            downloadAnchor.remove();
            URL.revokeObjectURL(url);
        }, 1000);
        return;
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(json);
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", filename);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
}

const BLOCKED_IMPORT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function checkImportSemesterLimit(count) {
    if (count <= IMPORT_MAX_SEMESTERS) return;
    const err = new Error(`學期數量超過系統上限（最多 ${IMPORT_MAX_SEMESTERS} 個學期）`);
    err.code = 'TOO_MANY_SEMESTERS';
    throw err;
}

/** 合併名稱只差空白的同一學期：略過完全相同的課；不同的課撞到同一個 id 時重新編號 */
function mergeCourseLists(first, second) {
    const merged = first.slice();
    const seen = new Set(first.map(c => JSON.stringify(c)));
    const ids = new Set(first.map(c => String(c?.id)));
    second.forEach(c => {
        const text = JSON.stringify(c);
        if (seen.has(text)) return;
        seen.add(text);
        merged.push(c && typeof c === 'object' && ids.has(String(c.id)) ? { ...c, id: undefined } : c);
        ids.add(String(c?.id));
    });
    return merged.slice(0, IMPORT_MAX_COURSES_PER_SEM);
}

/**
 * 驗證並正規化外部匯入（JSON 備份或跨網域搬家）的完整課表資料。
 * 不會直接改動傳入物件或目前頁面上的 appData。
 */
function normalizeImportedAppData(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !raw.semesters || typeof raw.semesters !== 'object' || Array.isArray(raw.semesters)) {
        const err = new Error('結構不相容，缺少有效的 semesters 資料');
        err.code = 'INVALID_STRUCTURE';
        throw err;
    }

    const rawSemKeysAll = Object.keys(raw.semesters);
    checkImportSemesterLimit(rawSemKeysAll.length);

    const next = {};
    Object.keys(raw).forEach(key => {
        if (!BLOCKED_IMPORT_KEYS.has(key)) next[key] = raw[key];
    });

    const cleanSemesters = {};
    rawSemKeysAll.forEach(sem => {
        if (BLOCKED_IMPORT_KEYS.has(sem)) return;
        const cleanKey = String(sem).trim();
        if (!IMPORT_SEM_NAME_REGEX.test(cleanKey)) return;
        const list = Array.isArray(raw.semesters[sem]) ? raw.semesters[sem].slice(0, IMPORT_MAX_COURSES_PER_SEM) : [];
        cleanSemesters[cleanKey] = cleanSemesters[cleanKey] ? mergeCourseLists(cleanSemesters[cleanKey], list) : list;
    });
    next.semesters = cleanSemesters;

    const semesters = new Set();
    if (Array.isArray(next.semesterOrder)) {
        for (const name of next.semesterOrder) {
            if (typeof name !== 'string') continue;
            const key = name.trim();
            if (!IMPORT_SEM_NAME_REGEX.test(key)) continue;
            semesters.add(key);
            checkImportSemesterLimit(semesters.size);
        }
    }
    for (const key of Object.keys(cleanSemesters)) semesters.add(key);
    checkImportSemesterLimit(semesters.size);
    next.semesterOrder = semesters.size ? [...semesters] : ['一上', '一下', '二上', '二下', '三上', '三下', '四上', '四下'];

    if (Array.isArray(raw.wishlist)) {
        next.wishlist = raw.wishlist.slice(0, IMPORT_MAX_WISHLIST);
    } else {
        next.wishlist = [];
    }

    next.deptName = typeof next.deptName === 'string' ? next.deptName.trim().slice(0, 50) : "電機工程學系";
    next.entryYear = !isNaN(parseInt(next.entryYear, 10)) ? parseInt(next.entryYear, 10) : 118;
    next.targetCredits = !isNaN(Number(next.targetCredits)) ? Number(next.targetCredits) : 138;
    next.targetRequired = !isNaN(Number(next.targetRequired)) ? Number(next.targetRequired) : 59;
    next.targetReqElective = !isNaN(Number(next.targetReqElective)) ? Number(next.targetReqElective) : 3;
    next.targetElective = !isNaN(Number(next.targetElective)) ? Number(next.targetElective) : 51;
    next.maxOutElective = !isNaN(Number(next.maxOutElective)) ? Number(next.maxOutElective) : 9;
    next.englishWaived = !isNaN(Number(next.englishWaived)) ? Number(next.englishWaived) : 0;
    next.englishPassed = !!next.englishPassed;
    next.showNoon = next.showNoon !== false;
    next.showNight = !!next.showNight;
    next.showWeekend = !!next.showWeekend;

    // 🛡️ 與讀取 localStorage 共用同一份正規化（含轉系備份、課程地圖隱藏清單、未知欄位）
    normalizeAppExtras(next);

    next.semesterOrder.forEach(sem => {
        if (!Array.isArray(next.semesters[sem])) next.semesters[sem] = [];
    });

    sortSemesterOrder(next.semesterOrder);
    if (!next.currentSemester || !next.semesterOrder.includes(next.currentSemester)) {
        next.currentSemester = next.semesterOrder[0] || '一上';
    }

    Object.keys(next.semesters).forEach(sem => {
        next.semesters[sem] = (next.semesters[sem] || []).map(normalizeCourseData).filter(Boolean);
    });
    next.wishlist = normalizeWishlist(next.wishlist, next.semesterOrder);

    return next;
}

/**
 * 將已正規化的課表資料寫入 appData 與 localStorage，並通知所有畫面重繪。
 */
function applyImportedAppData(normalizedData) {
    if (!saveData(normalizedData)) return false;
    TimeFlowStore.emit('courses-removed');
    appData = normalizedData;
    window.appData = appData;
    TimeFlowStore.emit('data-replaced', appData);
    TimeFlowStore.refresh();
    return true;
}

let importSelection = 0;

function importData(event) {
    const input = event?.target;
    const file = input?.files?.[0];
    if (!file) return;
    const selection = ++importSelection;
    input.value = '';

    if (file.size > 5 * 1024 * 1024) {
        alert("❌ 檔案過大，請確認是否為正確的 TimeFlow 規劃檔！");
        return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
        if (selection === importSelection) alert('❌ 無法讀取這個備份檔，請重新選擇檔案。');
    };
    reader.onload = function(e) {
        if (selection !== importSelection) return;
        let importedData = null;

        try {
            const rawText = String(e.target.result || '').replace(/^\uFEFF/, '').trim();
            importedData = JSON.parse(rawText);
        } catch (parseErr) {
            console.error("[TimeFlow Import] JSON Parse Error:", parseErr);
            alert("❌ 檔案不是合法的 JSON 格式，請確認備份檔是否完整！");
            return;
        }

        let normalized = null;
        try {
            normalized = normalizeImportedAppData(importedData);
        } catch (normErr) {
            if (normErr && normErr.code === 'INVALID_STRUCTURE') {
                alert("❌ 檔案結構不相容，請確認是否為 TimeFlow 匯出的 JSON 檔！");
            } else if (normErr && normErr.code === 'TOO_MANY_SEMESTERS') {
                alert(`❌ 檔案的學期數量超過系統上限（最多 ${IMPORT_MAX_SEMESTERS} 個學期）！`);
            } else {
                console.error("[TimeFlow Import] Normalization Error:", normErr);
                alert("❌ 資料內容處理失敗，請查看 Console 錯誤資訊！");
            }
            return;
        }

        if (!applyImportedAppData(normalized)) {
            alert('❌ 瀏覽器無法儲存匯入的資料。原有資料仍可使用。');
            return;
        }
        alert('🎉 多學期修課規劃與候選庫已全數成功載入！');
    };
    reader.readAsText(file);
}

function clearAll() {
    const curSem = appData.currentSemester;
    const courses = appData.semesters[curSem] || [];
    
    if (courses.length === 0) {
        alert(`「${curSem}」目前本來就沒有任何課程！`);
        return;
    }

    if (confirm(`⚠️ 確定要清空「${curSem}」的所有課程嗎？\n此動作將刪除該學期的 ${courses.length} 門課程。`)) {
        const removed = courses.slice();
        appData.semesters[curSem] = [];
        TimeFlowStore.emit('courses-removed');
        TimeFlowStore.commit();
        TimeFlowStore.emit('semester-cleared');
        showToast(`已清空「${curSem}」的 ${removed.length} 門課程`, {
            actionLabel: '復原',
            duration: 8000,
            onAction: () => {
                if (!appData.semesters[curSem]) return;
                const existing = new Set(appData.semesters[curSem].map(c => String(c.id)));
                appData.semesters[curSem].push(...removed.filter(c => !existing.has(String(c.id))));
                TimeFlowStore.commit();
                showToast(`已復原「${curSem}」的課程`, { type: 'success', duration: 2500 });
            }
        });
    }
}

// 🧹 公用電腦實體隱私：一鍵抹除本機所有資料
function resetAllAppData() {
    const msg = "⚠️ 警告：這將會完全抹除此瀏覽器儲存的所有課表、成績、GPA 與自訂設定！\n\n" +
                "適用情境：於學校計中、圖書館等公用電腦使用完畢準備離開。\n\n" +
                "確定要清除所有資料並重設嗎？";

    if (confirm(msg)) {
        if (confirm("請再次確認：所有尚未匯出備份的資料將永久遺失，確定清除？")) {
            try {
                localStorage.removeItem(STORAGE_KEY);
                localStorage.removeItem(LEGACY_STORAGE_KEY);
                localStorage.removeItem('timeflow_theme_collapsed');
                localStorage.removeItem('timeflow_persist_asked');
                localStorage.removeItem('timeflow_theme');
                localStorage.removeItem('timeflow_privacy_mode');
                localStorage.removeItem('timeflow_nav_collapsed');
                localStorage.removeItem('timeflow_dismissed_notices');
                localStorage.removeItem('nckuee_grad_config_collapsed');
                localStorage.removeItem('timeflow_migrated_to_arstwu_at');
                localStorage.removeItem(MIGRATION_BACKUP_KEY);
            } catch (e) {
                console.error("LocalStorage 清除失敗:", e);
            }
            alert("🧹 所有本機修課資料已完全清除！即將重新載入預設頁面。");
            location.reload();
        }
    }
}

if (typeof window !== 'undefined') {
    window.resetAllAppData = resetAllAppData;
}
