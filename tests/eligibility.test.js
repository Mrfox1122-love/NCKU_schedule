'use strict';
// 限修條件檢查、選課清單與選課時程倒數
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, ROOT } = require('./helpers/load');

const app = loadApp();
app.run(fs.readFileSync(path.join(ROOT, 'js/discover/catalog-data.js'), 'utf8'));
app.run('var __base = JSON.stringify(appData);');

const setUser = user => app.run(`appData = Object.assign(JSON.parse(__base), ${JSON.stringify(user)})`);
const check = (course, { user, sem = null, year = 115, options } = {}) => {
    setUser(user);
    return JSON.parse(app.run(`JSON.stringify(checkEligibility(${JSON.stringify(course)}, getEligibilityContext(${JSON.stringify(sem)}, appData, ${year})${options ? ', ' + JSON.stringify(options) : ''}))`));
};
const status = (restrictions, user, extra = {}) => check({ dept: '電機系 EE', restrictions, ...extra }, { user }).status;

const EE2 = { degree: 'bachelor', deptName: '電機工程學系', entryYear: '118' };   // 114 入學，115 學年為大二
const CL2 = { ...EE2, deptName: '中國文學系' };
const ME1 = { degree: 'master', masterProgram: '機械工程學系碩士班', masterEntryYear: '115' };

describe('限修條件', () => {
    test('沒有條件一律可選；第一階段不受理只是提醒，不算不能選', () => {
        assert.equal(status([], EE2), 'ok');
        const r = check({ dept: '通識中心 GE', restrictions: ['第一階段不受理選課'] }, { user: EE2 });
        assert.deepEqual(r, { status: 'ok', reasons: [], firstStageClosed: true });
    });

    test('年級', () => {
        assert.equal(status(['限2年級以上選課'], EE2), 'ok');
        assert.equal(status(['限3年級以上選課'], EE2), 'blocked');
        assert.equal(status(['限大一新生'], EE2), 'blocked');
        assert.equal(status(['限大一新生'], { ...EE2, entryYear: '119' }), 'ok');
        assert.equal(status(['限以上選課'], EE2), 'unknown');
    });

    test('排到之後的學期，以那個學期的年級判斷', () => {
        const course = { dept: '電機系 EE', restrictions: ['限3年級以上選課'] };
        assert.equal(check(course, { user: EE2, sem: '二下' }).status, 'blocked');
        assert.equal(check(course, { user: EE2, sem: '三上' }).status, 'ok');
    });

    test('歷年課程預設不看年級，但仍看科系與學制', () => {
        assert.equal(status(['限4年級以上選課'], EE2, { isHistory: true }), 'ok');
        assert.equal(status(['限本系'], CL2, { isHistory: true }), 'blocked');
        assert.equal(status(['限碩一以上選課'], EE2, { isHistory: true }), 'blocked');
    });

    test('限本系包含合開的學系；輔系與雙主修列為待確認', () => {
        assert.equal(status(['限本系'], EE2), 'ok');
        assert.equal(status(['限本系'], CL2), 'blocked');
        assert.equal(status(['限本系'], CL2, { alsoListed: [{ dept: '中文系 CL' }] }), 'ok');
        assert.equal(status(['限本系'], { ...CL2, crossMajor: { type: '輔系', name: '電機工程學系' } }), 'unknown');
        assert.equal(status(['限本系'], { ...EE2, deptName: '建築學系 (五年制)' }, { dept: '建築系 ARCH' }), 'ok');
    });

    test('學院與學系清單', () => {
        const noArts = ['限跨院之學位學程／理學院／工學院／管理學院／醫學院／社會科學院／電機資訊學院／規劃與設計學院／生物科學與科技學院'];
        assert.equal(status(noArts, CL2), 'blocked');
        assert.equal(status(noArts, EE2), 'ok');
        assert.equal(status(['限不分系學程,中文系,外文系'], CL2), 'ok');
        assert.equal(status(['限不分系學程,中文系,外文系'], EE2), 'blocked');
        assert.equal(status(['限不分系學程,中文系'], { ...EE2, deptName: '全校不分系學士學位學程' }), 'ok');
    });

    test('研究所', () => {
        assert.equal(status(['限碩一以上選課'], ME1), 'ok');
        assert.equal(status(['限碩二以上選課'], ME1), 'blocked');
        assert.equal(status(['限博一以上選課'], ME1), 'blocked');
        assert.equal(status(['限碩專選修'], ME1), 'blocked');
        assert.equal(status(['限3年級以上選課'], ME1), 'ok');
        assert.equal(status(['限本系'], ME1, { dept: '機械所 ME' }), 'ok');
        assert.equal(status(['限本系'], ME1, { dept: '機械系 ME' }), 'unknown');
        assert.equal(status(['限碩一以上選課'], EE2), 'blocked');
    });

    test('沒設定科系時不誤判成不能選；看不懂的條件列為待確認', () => {
        assert.equal(status(['限本系'], { ...EE2, deptName: '' }), 'unknown');
        assert.equal(status(['限某種沒看過的寫法'], EE2), 'unknown');
    });

    test('校課程依選課公告第 2 階段才開放', () => {
        const closed = deptSeq => check({ dept: 'x', restrictions: [], deptSeq }, { user: EE2 }).firstStageClosed;
        assert.deepEqual(['A3-101', 'A4-001', 'A6-001', 'AA-001', 'AH-101', 'A1-701'].map(closed), Array(6).fill(true));
        assert.deepEqual(['A1-101', 'A1-501', 'A2-001', 'A7-001', 'A9-101', 'E2-001', ''].map(closed), Array(7).fill(false));
    });

    test('目前課程資料的每一種限修寫法都認得（只有學校漏寫年級的除外）', () => {
        setUser(EE2);
        const odd = JSON.parse(app.run(`JSON.stringify([...new Set(COURSE_CATALOG.flatMap(c => (c.restrictions || [])
            .filter(r => checkEligibility({ ...c, restrictions: [r] }).status === 'unknown')))])`));
        assert.deepEqual(odd.filter(r => r !== '限以上選課'), []);
    });

    test('候選庫的課在課程資料載入前，用備註裡的限修條件判斷', () => {
        setUser(EE2);
        const item = { catalogId: '115-2_X_1', dept: '電機系 EE', notes: '限3年級以上選課、第一階段不受理選課\n限額 30 人' };
        const r = app.run(`checkStoredEligibility(${JSON.stringify(item)})`);
        assert.equal(r.status, 'blocked');
        assert.equal(r.firstStageClosed, true);
        assert.equal(app.run('checkStoredEligibility({ name: "手動", notes: "限本系" })'), null);
    });
});

test('通識推薦略過限修不符的課並計數', () => {
    const rec = app.run(`GeRecommend.recommend({
        needs: { domains: GeRecommend.DOMAINS.map(d => ({ ...d, earned: 0, expected: 0, cap: 9, excluded: false, full: false })),
            requiredDomains: 3, neededNewDomains: 3, domainShort: 12, rongExpected: 0, rongShort: 2, rongFull: false, remaining: 20 },
        pool: [{ id: 'a', name: '甲', credits: 2, baseType: '通識-人文', slots: [] }, { id: 'b', name: '乙', credits: 2, baseType: '通識-人文', slots: [] }],
        eligibilityOf: c => ({ status: c.id === 'a' ? 'blocked' : 'unknown', reasons: [] })
    })`);
    assert.equal(rec.candidates.length, 1);
    assert.equal(rec.candidates[0].course.id, 'b');
    assert.equal(rec.hiddenRestricted, 1);
});

describe('選課清單', () => {
    const slots = [{ day: 1, periods: ['2', '3'] }];
    const build = (planned, wishlist) => {
        setUser({ ...EE2, currentSemester: '二下', wishlist, semesters: { '二下': planned } });
        return JSON.parse(app.run('JSON.stringify(buildEnrollList())'));
    };
    // 找一個整學期只開一班、一個開多班的課號
    const single = app.run(`COURSE_CATALOG.find(c => c.code && COURSE_CATALOG.filter(x => x.code === c.code).length === 1)`);
    const multi = app.run(`COURSE_CATALOG.find(c => c.code && COURSE_CATALOG.filter(x => x.code === c.code).length > 1)`);

    test('只有課號時：剛好一班就帶出序號，多班則提示還沒選', () => {
        const list = build([
            { id: 1, name: multi.name, code: multi.code, credits: 3, slots },
            { id: 2, name: single.name, code: single.code, credits: 3, slots },
            { id: 3, name: '自訂課', credits: 1, slots: [] }
        ], []);
        assert.equal(list.planned[0].deptSeq, single.deptSeq);
        assert.match(list.planned.find(r => r.name === multi.name).missing, /有 \d+ 個班別/);
        assert.match(list.planned.find(r => r.name === '自訂課').missing, /手動新增/);
        assert.equal(list.otherSemester, '');
    });

    test('已結算的課不列入；已排進課表的候選課不重複列出', () => {
        const list = build([
            { id: 1, name: '修完了', code: 'Z1', status: '已取得', credits: 3, slots },
            { id: 2, name: single.name, code: single.code, credits: 3, slots }
        ], [
            { id: 3, name: single.name, code: single.code, credits: 3, slots, semester: '二下' },
            { id: 4, name: '別學期', credits: 3, slots, semester: '三上' },
            { id: 5, name: '候選', credits: 2, slots, semester: '二下' }
        ]);
        assert.deepEqual(list.planned.map(r => r.name), [single.name]);
        assert.deepEqual(list.wishes.map(r => r.name), ['候選']);
    });

    test('規劃的不是開課資料那個學期時會標示；複製文字含序號與時段', () => {
        setUser({ ...EE2, currentSemester: '三上', wishlist: [], semesters: { '三上': [{ id: 2, name: single.name, code: single.code, credits: 3, slots }] } });
        assert.equal(app.run('buildEnrollList().otherSemester'), '116-1');
        const text = app.run('enrollListText(buildEnrollList())');
        assert.ok(text.includes(`${single.deptSeq}｜${single.name}｜一 2-3｜3 學分`), text);
    });
});

describe('選課倒數', () => {
    const at = (time, grade = null) => {
        const r = app.run(`getEnrollCountdown(Date.parse('${time}+08:00'), ${grade})`);
        return r && JSON.parse(JSON.stringify(r));
    };

    test('階段開始前倒數天數，以臺灣日期計算', () => {
        assert.deepEqual([at('2026-12-23T23:59:00').name, at('2026-12-23T23:59:00').when], ['第 1 階段選課', '還有 20 天']);
        assert.equal(at('2026-12-24T00:01:00').when, '還有 19 天');
        assert.equal(at('2027-01-11T23:00:00').when, '明天 09:00 開始');
        assert.equal(at('2027-01-12T08:00:00').when, '今天 09:00 開始');
        assert.match(at('2026-12-23T12:00:00').detail, /1\/12（二）09:00 開始/);
    });

    test('進行中改為倒數截止；階段之間接到下一個', () => {
        assert.equal(at('2027-01-12T09:00:00').when, '還有 3 天截止');
        assert.equal(at('2027-01-15T16:59:00').when, '今天 17:00 截止');
        assert.equal(at('2027-01-15T17:00:00').name, '第 2 次 A9 登記抽籤');
        assert.equal(at('2027-02-01T12:00:00').name, '3-1 階段登記抽籤');
    });

    test('第 2 階段依年級提示分流時間，全校開放後不再顯示', () => {
        assert.match(at('2027-01-22T12:00:00', 2).detail, /你的年級：1\/26 上午/);
        assert.ok(!at('2027-01-22T12:00:00').detail.includes('年級'));
        assert.ok(!at('2027-01-27T12:00:00', 2).detail.includes('年級'));
        assert.match(at('2027-01-22T12:00:00', "'master'").detail, /研究生：1\/27 09:00 起/);
        assert.equal(at('2027-01-16T12:00:00', "'master'").name, '第 2 階段選課');
    });

    test('退選只在截止前兩週提醒，全部結束後不顯示', () => {
        assert.equal(at('2027-04-01T12:00:00'), null);
        assert.equal(at('2027-05-10T12:00:00').name, '線上退選');
        assert.equal(at('2027-05-21T17:00:00'), null);
    });

    test('倒數與時程彈窗都能實際產生畫面', () => {
        const { ctx, run } = loadApp();
        const els = {};
        ctx.document.getElementById = id => (els[id] ||= { innerHTML: '', textContent: '', childElementCount: 0, hidden: true, classList: { toggle() {}, add() {}, remove() {}, contains: () => false } });
        const RealNow = Date.now;
        Date.now = () => Date.parse('2026-12-23T12:00:00+08:00');
        try { run('renderEnrollCountdown()'); } finally { Date.now = RealNow; }
        assert.equal(els.enrollCountdown.hidden, false);
        assert.match(els.enrollCountdown.innerHTML, /第 1 階段選課.*還有 20 天/s);
        run('ModalManager.open = () => {}; openEnrollScheduleModal()');
        assert.match(els.enrollScheduleBody.innerHTML, /<strong>3\/2 13:00<\/strong>/);
        assert.ok(!/\*\*|undefined/.test(els.enrollScheduleBody.innerHTML));
    });

    test('時程資料格式正確', () => {
        const s = app.run('ENROLL_SCHEDULE');
        assert.match(s.semester, /^\d{3}-[12]$/);
        for (const m of s.milestones) assert.ok(Date.parse(m.start) < Date.parse(m.end), m.name);
        for (const r of s.rows) assert.ok(r.tag && r.name && r.lines.length, r.name);
    });
});
