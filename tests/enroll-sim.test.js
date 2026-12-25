'use strict';
// 選課志願序模擬：排名引擎（含與暴力列舉對照的隨機測試）、資料驗證、與畫面無關的操作流程。
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, listScripts } = require('./helpers/load');

const app = loadApp({ scripts: listScripts({ skip: ['js/core/boot.js', 'js/core/sw-register.js', 'js/core/inline-styles.js'] }) });
const E = app.ctx.EnrollSim;

let seq = 0;
const course = (name, day, periods, extra = {}) => ({ id: ++seq, name, credits: 3, slots: periods.length ? [{ day, periods }] : [], ...extra });
const group = (name, options, extra = {}) => ({ id: name, name, optional: false, options, ...extra });
const plain = x => JSON.parse(JSON.stringify(x));

describe('選課結果對帳', () => {
    async function setup() {
        const a = loadApp();
        const views = Object.fromEntries(['enrollListBody', 'enrollResultSummary', 'btnApplyEnrollResults',
            'btnSimulateEnrollResults', 'enrollSimBody'].map(id => [id, {}]));
        a.ctx.document.getElementById = id => views[id] || null;
        a.run('ModalManager.open = () => {};');
        a.ctx.loadCourseCatalog = () => Promise.resolve();
        const toasts = [];
        a.ctx.showToast = (message, options) => toasts.push({ message, ...options });
        a.run(`
            appData.currentSemester = '一上';
            appData.semesters['一上'] = [
                { id: 1, catalogId: 'first', name: '電路學', credits: 3, slots: [{ day: 1, periods: ['1'] }] },
                { id: 2, name: '工程數學', credits: 3, slots: [{ day: 2, periods: ['1'] }], isTentative: true },
                { id: 3, name: '已結算', credits: 1, status: '已取得', score: 90 },
                { id: 4, name: '待確認', credits: 1, slots: [{ day: 3, periods: ['1'] }] }
            ];
            appData.wishlist = [
                { id: 11, catalogId: 'first', name: '電路學', credits: 3, slots: [{ day: 1, periods: ['1'] }] },
                { id: 12, catalogId: 'clash', name: '電路學', credits: 3, slots: [{ day: 2, periods: ['1'] }] },
                { id: 13, catalogId: 'backup', name: '電路學', credits: 3, slots: [{ day: 3, periods: ['1'] }] },
                { id: 14, name: '自訂課', credits: 2, slots: [] }
            ];
            appData.enrollPlans = { '一上': { groups: [{ id: 'g1', name: '電路學', options: ['11', '12', '13'] }] } };
            openEnrollList();
        `);
        await Promise.resolve();
        a.run(`toggleEnrollReconciliation(); setEnrollResult('catalog:first', 'rejected'); setEnrollResult('p:2', 'selected');`);
        return { a, views, toasts };
    }

    test('同課不同班可對帳，備案排除落選和已確認課的衝堂', async () => {
        const { a, views } = await setup();
        assert.deepEqual(plain(a.run(`buildEnrollList().wishes.map(row => row.course.id)`)), [12, 13, 14]);
        assert.match(views.enrollResultSummary.textContent, /已選上 1 門、3 學分 · 原課表 4 學分/);
        a.run('openEnrollSim(true)');
        assert.deepEqual(plain(a.run('enrollLastResults[0].courses.map(c => c.id)')), [13]);
        assert.match(views.enrollSimBody.innerHTML, /對帳結果：未選上/);
        assert.doesNotMatch(views.enrollSimBody.innerHTML, /排入此組合/);
        a.run('openEnrollSim()');
        assert.match(views.enrollSimBody.innerHTML, /排入此組合/);
    });

    test('套用後保留待確認與已結算課，更新班別和對帳結果可隨備份還原', async () => {
        const { a, toasts } = await setup();
        a.run(`setEnrollResult('catalog:backup', 'selected'); setEnrollResult('w:14', 'selected'); applyEnrollResults();`);
        const after = plain(a.run(`appData.semesters['一上']`));
        assert.deepEqual(after.map(c => c.name), ['工程數學', '已結算', '待確認', '電路學', '自訂課']);
        assert.equal(after[0].isTentative, false);
        assert.equal(after[1].score, 90);
        assert.equal(after[3].catalogId, 'backup');
        assert.equal(a.run(`buildEnrollList().wishes.find(r => r.key === 'catalog:first').result`), 'rejected');
        const stored = plain(a.run(`normalizeImportedAppData(appData).enrollPlans['一上'].results`));
        assert.equal(stored[`p:${after[4].id}`], 'selected');
        assert.equal(stored['w:14'], undefined);
        toasts.at(-1).onAction();
        assert.deepEqual(plain(a.run(`appData.semesters['一上'].map(c => c.id)`)), [1, 2, 3, 4]);
        assert.equal(a.run(`appData.enrollPlans['一上'].results['w:14']`), 'selected');
    });

    test('存檔失敗時保留原課表和候選清單', async () => {
        const { a } = await setup();
        const before = a.run('JSON.stringify(appData)');
        a.run('TimeFlowStore.setPersister(() => false); applyEnrollResults();');
        assert.equal(a.run('JSON.stringify(appData)'), before);
    });

    test('批次確認保留已標記結果，已套用的志願組不再推薦其他課', async () => {
        const { a, views } = await setup();
        a.run(`
            appData.enrollPlans['一上'].groups[0].options.push('14');
            markPlannedSelected();
            setEnrollResult('w:14', 'selected');
            applyEnrollResults();
            openEnrollSim(true);
        `);
        assert.equal(a.run(`appData.enrollPlans['一上'].results['p:4']`), 'selected');
        assert.equal(a.run(`appData.enrollPlans['一上'].results['catalog:first']`), 'rejected');
        assert.match(views.enrollSimBody.innerHTML, /這組已選上/);
        assert.match(views.enrollSimBody.innerHTML, /目前沒有待補選的志願組/);
    });
});

describe('選課結果對帳：備案重算與體育', () => {
    async function open(planned, wishes, groups = []) {
        const a = loadApp();
        const views = Object.fromEntries(['enrollListBody', 'enrollResultSummary', 'btnApplyEnrollResults',
            'btnSimulateEnrollResults', 'enrollSimBody'].map(id => [id, {}]));
        const alerts = [];
        a.ctx.document.getElementById = id => views[id] || null;
        a.ctx.alert = message => alerts.push(message);
        a.ctx.showToast = () => {};
        a.ctx.loadCourseCatalog = () => Promise.resolve();
        a.ctx.__in = { planned, wishes, groups };
        a.run(`
            ModalManager.open = () => {};
            appData.currentSemester = '一上';
            appData.semesters['一上'] = __in.planned.map(normalizeCourseData);
            appData.wishlist = __in.wishes.map(normalizeCourseData);
            appData.enrollPlans = { '一上': { groups: __in.groups } };
        `);
        const reconcile = async () => {
            a.run('openEnrollList()');
            await Promise.resolve();
            a.run('toggleEnrollReconciliation()');
        };
        await reconcile();
        const results = () => plain(a.run(`Object.fromEntries([...buildEnrollList().planned, ...buildEnrollList().wishes].map(r => [r.name, r.result]))`));
        const names = () => plain(a.run(`appData.semesters['一上'].map(c => c.name)`));
        return { a, views, alerts, reconcile, results, names };
    }
    const c = (id, name, day, extra = {}) => ({ id, name, credits: 2, status: '修讀中', slots: [{ day, periods: ['1'] }], ...extra });
    const g1 = options => [{ id: 'g1', name: '通識一門', optional: false, options }];

    for (const [label, place] of [['排入此組合', 'openEnrollSim(); applyEnrollCombo(0)'], ['候選課直接排入', 'addWishlistToSchedule(11)']]) {
        test(`${label}後選上，同組課名不同的課不再推薦`, async () => {
            const t = await open([], [c(11, '通識甲', 1), c(12, '通識乙', 2)], g1(['11', '12']));
            t.a.run(place);
            assert.deepEqual(t.names(), ['通識甲']);
            await t.reconcile();
            t.a.run(`setEnrollResult(buildEnrollList().planned[0].key, 'selected'); appData.enrollPlans = normalizeEnrollPlans(appData.enrollPlans); openEnrollSim(true)`);
            assert.match(t.views.enrollSimBody.innerHTML, /目前沒有待補選的志願組/);
        });
    }

    test('待確認的已排課程會提醒，並標出與備案衝堂', async () => {
        const t = await open([c(1, '甲課', 1), c(2, '乙課', 2)], [c(11, '備案課', 2)], g1(['11']));
        t.a.run(`setEnrollResult('p:1', 'rejected'); openEnrollSim(true)`);
        assert.match(t.views.enrollSimBody.innerHTML, /還有 1 門已排課程待確認：乙課/);
        assert.match(t.views.enrollSimBody.innerHTML, /與待確認的 乙課 衝堂/);
        t.a.run(`setEnrollResult('p:2', 'rejected'); openEnrollSim(true)`);
        assert.doesNotMatch(t.views.enrollSimBody.innerHTML, /待確認/);
    });

    test('全部落選的課另外列出，其他課仍有備案', async () => {
        const t = await open([c(1, '甲課', 1)], [c(11, '其他課', 2)]);
        t.a.run(`setEnrollResult('p:1', 'rejected'); applyEnrollResults(); openEnrollSim(true)`);
        assert.match(t.views.enrollSimBody.innerHTML, /沒有備案可選：甲課/);
        assert.deepEqual(plain(t.a.run('enrollLastResults[0].courses.map(c => c.name)')), ['其他課']);
    });

    test('兩門都選上：同名不同課號可更新，課號相同或另一門待確認則不行', async () => {
        for (const [code, other, ok] of [['B2', 'selected', true], ['B1', 'selected', false], ['B2', 'pending', false]]) {
            const t = await open([c(1, '專題討論', 1, { code: 'B1', catalogId: 'a' })], [c(11, '專題討論', 2, { code, catalogId: 'b' })]);
            t.a.run(`setEnrollResult('catalog:a', '${other}'); setEnrollResult('catalog:b', 'selected'); applyEnrollResults()`);
            assert.equal(t.names().length, ok ? 2 : 1);
            assert.equal(t.alerts.length, ok ? 0 : 1);
        }
    });

    const pe = (id, name, day) => c(id, name, day, { type: '體育', credits: 0, code: 'A' + id });
    test('體育選上一門，其他體育自動標為未選上，改選另一門會跟著換', async () => {
        const t = await open([pe(1, '羽球與專項體能', 1), c(2, '微積分', 3)], [pe(11, '桌球與專項體能', 2)]);
        t.a.run(`setEnrollResult('p:1', 'selected')`);
        assert.deepEqual(t.results(), { 羽球與專項體能: 'selected', 微積分: 'pending', 桌球與專項體能: 'rejected' });
        t.a.run(`setEnrollResult('w:11', 'selected')`);
        assert.deepEqual(t.results(), { 羽球與專項體能: 'rejected', 微積分: 'pending', 桌球與專項體能: 'selected' });
        t.a.run('applyEnrollResults()');
        assert.deepEqual(t.names(), ['微積分', '桌球與專項體能']);
    });

    test('批次確認遇到兩門待確認的體育時略過，其他課照常標記', async () => {
        const t = await open([pe(1, '羽球', 1), pe(2, '桌球', 2), c(3, '微積分', 3)], []);
        t.a.run('markPlannedSelected()');
        assert.deepEqual(t.results(), { 羽球: 'pending', 桌球: 'pending', 微積分: 'selected' });
    });

    test('備份裡同時有兩門體育選上時，擋下更新', async () => {
        const t = await open([pe(1, '羽球', 1)], [pe(11, '桌球', 2)]);
        t.a.run(`appData.enrollPlans['一上'].results = { 'p:1': 'selected', 'w:11': 'selected' }; applyEnrollResults()`);
        assert.deepEqual(t.names(), ['羽球']);
        assert.match(t.alerts[0], /體育每學期限 1 科/);
    });

    const lang = (id, name, day, deptSeq) => c(id, name, day, { deptSeq, code: 'A' + id });
    test('英文模組限 1 科：第二門選上時，可改選或保留加簽的那門', async () => {
        for (const both of [true, false]) {
            const t = await open([lang(1, '基礎學術英文', 1, 'A1-101')], [lang(11, '基礎英文寫作', 2, 'A1-205'), lang(12, '日文（二）', 3, 'A1-501')]);
            t.a.run(`setEnrollResult('p:1', 'selected')`);
            assert.deepEqual(t.results(), { 基礎學術英文: 'selected', 基礎英文寫作: 'rejected', '日文（二）': 'pending' });
            t.a.ctx.confirm = () => both;
            t.a.run(`setEnrollResult('w:11', 'selected')`);
            assert.equal(t.results().基礎學術英文, both ? 'selected' : 'rejected');
            t.a.ctx.confirm = () => true;
            t.a.run('applyEnrollResults()');
            assert.deepEqual(t.names(), both ? ['基礎學術英文', '基礎英文寫作'] : ['基礎英文寫作']);
        }
    });

    test('限修類別依系號-序號判斷：校隊、華語中心國文不受限；研究生不套用學士班限制', async () => {
        const t = await open([], []);
        const key = (deptSeq, type) => t.a.run(`enrollLimitOf(${JSON.stringify({ name: 'x', deptSeq, type })})?.key ?? null`);
        assert.deepEqual([key('A2-499', '體育'), key('A2-500', '體育'), key('AH-101', '國文'), key('A7-001', '國文'), key('A1-500', '英文'),
            key('A1-700', '第二外語-選修'), key('A1-701', '第二外語-選修'), key('A3-101', '軍訓'), key('A9-101', '通識-人文'), key('', '體育')],
        ['pe', null, null, 'chinese', 'english', 'second-language', 'online-english', 'defense', null, 'pe']);
        t.a.run(`appData.degree = 'master'`);
        assert.equal(key('A2-001', '體育'), null);
        assert.equal(key('A1-501', ''), 'second-language');
    });

    test('國防限 2 科：確認兩門後不再推薦，超過時標出', async () => {
        const d = (id, name, day) => lang(id, name, day, `A3-10${id % 10}`);
        const groups = [{ id: 'g1', name: '國防', options: ['13'] }];
        const t = await open([d(1, '國際情勢', 1), d(2, '國防政策', 2)], [d(13, '防衛動員', 3)], groups);
        t.a.run('openEnrollSim()');
        assert.match(t.views.enrollSimBody.innerHTML, /全民國防超過網路選課 2 科上限/);
        t.a.run(`setEnrollResult('p:1', 'selected'); setEnrollResult('p:2', 'selected'); openEnrollSim(true)`);
        assert.match(t.views.enrollSimBody.innerHTML, /目前沒有待補選的志願組/);
    });

    test('智慧排課不會同學期排兩門體育', async () => {
        const t = await open([], []);
        t.a.ctx.__c = [pe(1, '羽球', 1), pe(2, '桌球', 2), c(3, '微積分', 3)];
        const r = plain(t.a.run('suggestSchedules([], __c)'));
        assert.ok(r.results.every(x => x.added.length === 2));
        assert.match(plain(t.a.run('suggestSchedules([__c[0]], [__c[1]])')).rejected[0].reason, /已排體育/);
    });

    test('體育自動分成一組；舊的分散志願組也不會同時推薦兩門', async () => {
        const wishes = [pe(11, '羽球', 1), pe(12, '桌球', 2), c(13, '微積分', 3)];
        const t = await open([], wishes);
        t.a.run('autoGroupEnroll(true)');
        assert.deepEqual(plain(t.a.run(`appData.enrollPlans['一上'].groups.map(g => [g.name, g.options])`)), [['體育', ['11', '12']], ['微積分', ['13']]]);
        t.a.run(`appData.enrollPlans['一上'].groups = [{ id: 'g1', name: '羽球', options: ['11'] }, { id: 'g2', name: '桌球', options: ['12'] }]; openEnrollSim()`);
        assert.deepEqual(plain(t.a.run('enrollLastResults.map(r => r.courses.map(c => c.name))')), [['羽球'], ['桌球']]);
    });
});

describe('slotKeys / coursesConflict', () => {
    test('每週課同時佔單週與雙週', () => {
        const keys = Array.from(E.slotKeys(course('A', 1, ['1'])));
        assert.deepEqual(keys.sort(), ['1-1-e', '1-1-o']);
    });
    test('同一節的單週課與雙週課不衝堂', () => {
        const odd = course('A', 1, ['1'], { frequency: 'odd' });
        const even = course('B', 1, ['1'], { frequency: 'even' });
        assert.equal(E.coursesConflict(odd, even), false);
    });
    test('每週課與單週課同一節 → 衝堂', () => {
        assert.equal(E.coursesConflict(course('A', 1, ['1']), course('B', 1, ['1'], { frequency: 'odd' })), true);
    });
    test('不同日或不同節 → 不衝堂；沒有時段的課永遠不衝堂', () => {
        assert.equal(E.coursesConflict(course('A', 1, ['1']), course('B', 2, ['1'])), false);
        assert.equal(E.coursesConflict(course('A', 1, ['1']), course('B', 1, ['2'])), false);
        assert.equal(E.coursesConflict(course('A', 1, ['1']), course('C', 1, [])), false);
    });
});

describe('EnrollSim.enumerate：排名', () => {
    test('沒有任何衝堂 → 全部第一志願，積分 0', () => {
        const a1 = course('微積分A班', 1, ['1']), a2 = course('微積分B班', 2, ['1']);
        const b1 = course('物理A班', 3, ['1']);
        const r = E.enumerate({ groups: [group('微積分', [a1, a2]), group('物理', [b1])] });
        assert.equal(r.results[0].cost, 0);
        assert.deepEqual(Array.from(r.results[0].picks, p => p.course.id), [a1.id, b1.id]);
        assert.equal(r.results[0].credits, 6);
        assert.equal(r.exhaustive, true);
        assert.equal(r.diagnosis, null);
    });
    test('第一志願互相衝堂 → 其中一組退到備案，且選志願較高的那組保留第一志願', () => {
        const a1 = course('A1', 1, ['1']), a2 = course('A2', 1, ['5']);
        const b1 = course('B1', 1, ['1']), b2 = course('B2', 1, ['6']);
        const r = E.enumerate({ groups: [group('A', [a1, a2]), group('B', [b1, b2])] });
        const best = r.results[0];
        assert.equal(best.cost, 1);                       // 一組第一志願、一組第二志願
        assert.equal(r.results.length, 3);                // (A1,B2) (A2,B1) (A2,B2)
        assert.deepEqual(Array.from(r.results, x => x.cost), [1, 1, 2]);
    });
    test('積分相同時學分較多的排前面', () => {
        const a1 = course('A1', 1, ['1'], { credits: 2 }), a2 = course('A2', 2, ['1'], { credits: 3 });
        const r = E.enumerate({ groups: [group('A', [a1, a2])] });
        assert.equal(r.results[0].cost, 0);
        const r2 = E.enumerate({ groups: [group('X', [course('x1', 1, ['1'], { credits: 2 })]), group('Y', [course('y1', 2, ['1'], { credits: 3 })])] });
        assert.equal(r2.results[0].credits, 5);
    });
    test('學分包含已排課程', () => {
        const fixed = [course('已排', 5, ['1'], { credits: 4 })];
        const r = E.enumerate({ fixed, groups: [group('A', [course('A1', 1, ['1'])])] });
        assert.equal(r.results[0].credits, 7);
    });
    test('與已排課程衝堂的選項被剔除', () => {
        const fixed = [course('已排', 1, ['1'])];
        const a1 = course('A1', 1, ['1']), a2 = course('A2', 2, ['1']);
        const r = E.enumerate({ fixed, groups: [group('A', [a1, a2])] });
        assert.equal(r.results.length, 1);
        assert.equal(r.results[0].picks[0].course.id, a2.id);
        assert.equal(r.results[0].picks[0].rank, 1);
    });
    test('「可以不修」的組在無解時被略過，且代價比任何志願都高', () => {
        const a1 = course('A1', 1, ['1']);
        const b1 = course('B1', 1, ['1']);
        const r = E.enumerate({ groups: [group('A', [a1]), group('B', [b1], { optional: true })] });
        assert.equal(r.results.length, 1);
        assert.equal(r.results[0].picks[1].course, null);
        assert.equal(r.results[0].picks[1].rank, 1);       // 略過 = options.length
        assert.deepEqual(Array.from(r.results[0].courses, c => c.id), [a1.id]);
    });
    test('可選的組有可行選項時，仍優先選課而不是不修', () => {
        const r = E.enumerate({ groups: [group('A', [course('A1', 1, ['1'])], { optional: true })] });
        assert.ok(r.results[0].picks[0].course);
        assert.equal(r.results[0].cost, 0);
    });
    test('假設某班沒選上 → 重新排備案', () => {
        const a1 = course('A1', 1, ['1']), a2 = course('A2', 2, ['1']);
        const r = E.enumerate({ groups: [group('A', [a1, a2])], excludeIds: [a1.id] });
        assert.equal(r.results.length, 1);
        assert.equal(r.results[0].picks[0].course.id, a2.id);
        assert.equal(r.results[0].cost, 1);
    });
    test('maxResults 限制回傳數量', () => {
        const opts = [1, 2, 3, 4].map(d => course('A' + d, d, ['1']));
        const r = E.enumerate({ groups: [group('A', opts)], maxResults: 2 });
        assert.equal(r.results.length, 2);
        assert.deepEqual(Array.from(r.results, x => x.cost), [0, 1]);
    });
    test('搜尋節點超過上限 → exhaustive 為 false，但仍回傳已找到的結果', () => {
        const groups = Array.from({ length: 8 }, (_, g) => group('G' + g, Array.from({ length: 6 }, (_, o) => course(`c${g}-${o}`, (g % 5) + 1, [String(o + 1)]))));
        const r = E.enumerate({ groups, nodeLimit: 50 });
        assert.equal(r.exhaustive, false);
    });
    test('沒有志願組 → 一個空組合（只有已排課程）', () => {
        const r = E.enumerate({ fixed: [course('已排', 1, ['1'])], groups: [] });
        assert.equal(r.results.length, 1);
        assert.equal(r.results[0].credits, 3);
    });
});

describe('EnrollSim.enumerate：無解時的診斷', () => {
    test('指出被已排課程擋住的選項', () => {
        const fixed = [course('必修課', 1, ['1'])];
        const a1 = course('A1', 1, ['1']);
        const r = E.enumerate({ fixed, groups: [group('A', [a1])] });
        assert.equal(r.results.length, 0);
        assert.equal(r.diagnosis.blocked[0].name, 'A1');
        assert.deepEqual(plain(r.diagnosis.blocked[0].by), ['必修課']);
        assert.equal(r.diagnosis.emptyGroups[0].groupName, 'A');
    });
    test('指出兩組所有選項兩兩衝堂，以及放棄哪一組就有解', () => {
        const a1 = course('A1', 1, ['1']), b1 = course('B1', 1, ['1']);
        const r = E.enumerate({ groups: [group('A', [a1]), group('B', [b1])] });
        assert.equal(r.results.length, 0);
        assert.deepEqual(plain(r.diagnosis.clashPairs), [{ a: 'A', b: 'B' }]);
        assert.deepEqual(Array.from(r.diagnosis.relaxations, x => x.groupName).sort(), ['A', 'B']);
    });
    test('withDiagnosis:false 不做分析（避免遞迴）', () => {
        const a1 = course('A1', 1, ['1']), b1 = course('B1', 1, ['1']);
        const r = E.enumerate({ groups: [group('A', [a1]), group('B', [b1])], withDiagnosis: false });
        assert.equal(r.diagnosis, null);
    });
});

describe('EnrollSim.enumerate：與暴力列舉對照（隨機）', () => {
    // 簡單的可重現亂數
    function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

    function brute(fixed, groups, excluded) {
        const keysOf = c => E.slotKeys(c);
        const taken = new Set();
        fixed.forEach(c => keysOf(c).forEach(k => taken.add(k)));
        const fixedCredits = fixed.reduce((s, c) => s + c.credits, 0);
        const all = [];
        (function go(i, used, cost, cr) {
            if (i === groups.length) { all.push({ cost, credits: fixedCredits + cr }); return; }
            const g = groups[i];
            g.options.forEach((c, rank) => {
                if (excluded.has(String(c.id))) return;
                const k = keysOf(c);
                if ([...k].some(x => used.has(x))) return;
                go(i + 1, new Set([...used, ...k]), cost + rank, cr + c.credits);
            });
            if (g.optional) go(i + 1, used, cost + g.options.length, cr);
        })(0, taken, 0, 0);
        all.sort((a, b) => a.cost - b.cost || b.credits - a.credits);
        return all;
    }

    test('200 組隨機情境：前幾名的（積分, 學分）與暴力列舉完全相同', () => {
        const rand = rng(20261111);
        for (let t = 0; t < 200; t++) {
            const nGroups = 1 + Math.floor(rand() * 4);
            const mk = (name) => {
                const freqs = ['weekly', 'weekly', 'odd', 'even'];
                const slots = [{ day: 1 + Math.floor(rand() * 3), periods: [String(1 + Math.floor(rand() * 3))] }];
                return { id: ++seq, name, credits: 1 + Math.floor(rand() * 3), slots, frequency: freqs[Math.floor(rand() * 4)] };
            };
            const groups = Array.from({ length: nGroups }, (_, g) => group('G' + g,
                Array.from({ length: 1 + Math.floor(rand() * 4) }, (_, o) => mk(`g${g}o${o}`)), { optional: rand() < 0.3 }));
            const fixed = rand() < 0.5 ? [mk('fixed')] : [];
            const excluded = new Set(rand() < 0.4 ? [String(groups[0].options[0].id)] : []);

            const expected = brute(fixed, groups, excluded);
            const got = E.enumerate({ fixed, groups, maxResults: 5, excludeIds: excluded, withDiagnosis: false });
            const top = expected.slice(0, 5).map(x => [x.cost, x.credits]);
            assert.deepEqual(Array.from(got.results, x => [x.cost, x.credits]), top, `第 ${t} 組不一致`);
            assert.equal(got.exhaustive, true);
        }
    });
});

describe('normalizeEnrollPlans（資料驗證）', () => {
    const norm = raw => plain(app.ctx.normalizeEnrollPlans(raw));

    test('非物件、陣列、null → 空物件', () => {
        assert.deepEqual(norm(null), {});
        assert.deepEqual(norm([1, 2]), {});
        assert.deepEqual(norm('x'), {});
    });
    test('保留合法的志願組', () => {
        const r = norm({ 二上: { groups: [{ id: 'g1', name: '微積分', optional: true, options: ['5', 6, '5'] }] } });
        assert.deepEqual(r, { 二上: { groups: [{ id: 'g1', name: '微積分', optional: true, options: ['5', '6'] }] } });
    });
    test('丟掉不合法的學期名稱，避免當成物件鍵', () => {
        const r = norm({ '__proto__': { groups: [{ options: [] }] }, '<b>': { groups: [{ options: [] }] }, 一上: { groups: [{ options: [] }] } });
        assert.deepEqual(Object.keys(r), ['一上']);
    });
    test('組數與志願數有上限，名稱被截斷，重複的組 id 被改名', () => {
        const groups = Array.from({ length: 20 }, () => ({ id: 'same', name: 'x'.repeat(100), options: Array.from({ length: 20 }, (_, i) => String(i)) }));
        const g = norm({ 一上: { groups } }).一上.groups;
        assert.equal(g.length, 12);
        assert.equal(new Set(g.map(x => x.id)).size, 12);
        assert.equal(g[0].name.length, 40);
        assert.equal(g[0].options.length, 8);
    });
    test('不合法的組 id 與缺少的名稱改用預設', () => {
        const g = norm({ 一上: { groups: [{ id: '<img onerror=x>', options: [] }] } }).一上.groups[0];
        assert.match(g.id, /^[\w-]+$/);
        assert.equal(g.name, '志願組 1');
    });
    test('匯入備份時 enrollPlans 一併驗證；匯出再匯入保持一致', () => {
        const a = loadApp();
        a.alerts = [];
        a.ctx.alert = () => {};
        a.ctx.FileReader = class { readAsText(f) { this.onload({ target: { result: f.text } }); } };
        for (const fn of ['initTable', 'updateAppUI', 'cancelEdit']) a.ctx[fn] = () => {};
        const text = JSON.stringify({
            semesters: { 一上: [] },
            enrollPlans: { 一上: { groups: [{ id: 'g1', name: '甲', options: ['1', '2'] }, { name: 7 }] }, '壞': { groups: [] } }
        });
        a.ctx.__ev = { target: { files: [{ text, size: text.length }], value: 'x' } };
        a.run('importData(__ev)');
        const plans = JSON.parse(a.run('JSON.stringify(appData.enrollPlans)'));
        assert.deepEqual(Object.keys(plans), ['一上']);
        assert.equal(plans.一上.groups.length, 2);
        assert.equal(plans.一上.groups[1].name, '志願組 2');
    });
});

describe('操作流程（不需要畫面）', () => {
    function setup() {
        const a = loadApp({ scripts: listScripts({ skip: ['js/core/boot.js', 'js/core/sw-register.js', 'js/core/inline-styles.js'] }) });
        a.ctx.alert = () => {};
        a.ctx.confirm = () => true;
        for (const fn of ['updateAppUI', 'renderEnrollSim', 'initTable']) a.ctx[fn] = () => {};
        a.run('appData.currentSemester = "二上"; appData.semesterOrder = ["二上"]; appData.semesters = { "二上": [] }; appData.wishlist = []; appData.enrollPlans = {};');
        return a;
    }
    const wish = (a, items) => { a.ctx.__w = items; a.run('appData.wishlist = __w'); };

    test('自動分組：同名課程（含不同課號、全形半形括號、空白差異）放同一組', () => {
        const a = setup();
        wish(a, [
            { id: 1, code: 'A111', name: '微積分', classCode: '1', credits: 3, slots: [] },
            { id: 2, code: 'A222', name: '微積分', classCode: '2', credits: 3, slots: [] },
            { id: 3, code: '', name: '自訂 課程', credits: 2, slots: [] },
            { id: 4, code: '', name: '自訂課程', credits: 2, slots: [] },
            { id: 5, code: 'B222', name: '物理', credits: 3, slots: [] }
        ]);
        a.run('autoGroupEnroll(true)');
        const groups = JSON.parse(a.run('JSON.stringify(appData.enrollPlans["二上"].groups)'));
        assert.equal(groups.length, 3);
        assert.deepEqual(groups.map(g => g.options), [['1', '2'], ['3', '4'], ['5']]);
    });
    test('同一門候選課只能在一個志願組；移動志願順序；移除', () => {
        const a = setup();
        wish(a, [{ id: 1, name: 'A', credits: 3, slots: [] }, { id: 2, name: 'B', credits: 3, slots: [] }]);
        a.run('addEnrollGroup(); addEnrollGroup();');
        a.run('addEnrollOption("g1", "1"); addEnrollOption("g1", "2"); addEnrollOption("g2", "1")');
        const opts = () => JSON.parse(a.run('JSON.stringify(appData.enrollPlans["二上"].groups.map(g => g.options))'));
        assert.deepEqual(opts(), [['2'], ['1']]);
        a.run('addEnrollOption("g1", "1")');
        a.run('moveEnrollOption("g1", "1", -1)');
        assert.deepEqual(opts(), [['1', '2'], []]);
        a.run('removeEnrollOption("g1", "1")');
        assert.deepEqual(opts(), [['2'], []]);
    });
    test('每組志願數與組數有上限', () => {
        const a = setup();
        wish(a, Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: 'C' + i, credits: 1, slots: [] })));
        for (let i = 0; i < 15; i++) a.run('addEnrollGroup()');
        assert.equal(a.run('appData.enrollPlans["二上"].groups.length'), 12);
        for (let i = 1; i <= 10; i++) a.run(`addEnrollOption("g1", "${i}")`);
        assert.equal(a.run('appData.enrollPlans["二上"].groups[0].options.length'), 8);
    });
    test('候選課被刪除後，志願組會自動清掉對應的項目', () => {
        const a = setup();
        wish(a, [{ id: 1, name: 'A', credits: 3, slots: [] }, { id: 2, name: 'B', credits: 3, slots: [] }]);
        a.run('addEnrollGroup(); addEnrollOption("g1", "1"); addEnrollOption("g1", "2");');
        a.run('appData.wishlist = appData.wishlist.filter(w => w.id !== 1); pruneEnrollPlan();');
        assert.deepEqual(JSON.parse(a.run('JSON.stringify(appData.enrollPlans["二上"].groups[0].options)')), ['2']);
    });
    test('排入組合：課程進入本學期、從候選庫移除、其餘候選保留', () => {
        const a = setup();
        wish(a, [
            { id: 1, code: 'A1', name: '微積分', classCode: '1', credits: 3, type: '系定必修', slots: [{ day: 1, periods: ['1'] }] },
            { id: 2, code: 'A1', name: '微積分', classCode: '2', credits: 3, type: '系定必修', slots: [{ day: 2, periods: ['1'] }] },
            { id: 3, code: 'B1', name: '物理', credits: 3, type: '系定必修', slots: [{ day: 1, periods: ['1'] }] },
            { id: 4, code: 'B1', name: '物理', classCode: '2', credits: 3, type: '系定必修', slots: [{ day: 3, periods: ['1'] }] }
        ]);
        a.run('autoGroupEnroll(true)');
        // 手動模擬 renderEnrollSim 的計算，取得第一名組合後套用
        const sim = a.run(`EnrollSim.enumerate({ fixed: [], groups: appData.enrollPlans["二上"].groups.map(g => ({ ...g, options: g.options.map(id => appData.wishlist.find(w => String(w.id) === id)) })), maxResults: 3 })`);
        assert.equal(sim.results[0].cost, 1);   // 兩組第一志願同一節 → 其中一組退到第二志願
        a.ctx.__r = sim.results;
        a.run('enrollLastResults = __r');
        a.run('applyEnrollCombo(0)');
        const scheduled = JSON.parse(a.run('JSON.stringify(appData.semesters["二上"].map(c => c.name))'));
        assert.deepEqual(scheduled.sort(), ['微積分', '物理']);
        assert.equal(a.run('appData.wishlist.length'), 2);
        assert.ok(JSON.parse(a.run('JSON.stringify(appData.semesters["二上"].every(c => c.status === "修讀中" && c.isTentative === false))')));
        // 志願組中已排入的課被清掉
        const left = JSON.parse(a.run('JSON.stringify(appData.enrollPlans["二上"].groups.map(g => g.options))'));
        assert.equal(left.flat().length, 2);
    });
    test('取消確認 → 不排入', () => {
        const a = setup();
        wish(a, [{ id: 1, name: 'A', credits: 3, slots: [{ day: 1, periods: ['1'] }] }]);
        a.run('autoGroupEnroll(true)');
        const sim = a.run(`EnrollSim.enumerate({ groups: appData.enrollPlans["二上"].groups.map(g => ({ ...g, options: g.options.map(id => appData.wishlist.find(w => String(w.id) === id)) })) })`);
        a.ctx.__r = sim.results;
        a.run('enrollLastResults = __r');
        a.ctx.confirm = () => false;
        a.run('applyEnrollCombo(0)');
        assert.equal(a.run('appData.semesters["二上"].length'), 0);
        assert.equal(a.run('appData.wishlist.length'), 1);
    });
});
