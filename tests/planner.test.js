const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, makeStorage } = require('./helpers/load');

function course(id, day, periods, extra = {}) {
    return { id, name: '課程' + id, status: '修讀中', credits: 2, score: null,
        slots: periods ? [{ day, periods: [...periods] }] : [], ...extra };
}

const event = { name: '社團', day: 2, start: '4', end: '5', frequency: 'odd' };

test('方案比較排除暫定與私人行程，午休不算空堂', () => {
    const { ctx } = loadApp();
    const stats = ctx.planStats([course(1, 1, '134'), course(2, 1, '5'), course(3, 2, '2'),
        course(4, 3, '1', { isTentative: true }), course(5, 4, '1', { isPersonal: true })]);
    assert.deepEqual({ ...stats }, { count: 3, credits: 6, days: 2, early: 1, gaps: 1 });
});

test('個人行程按學期顯示，候選預覽與智慧排課都辨認單雙週', () => {
    const { ctx } = loadApp();
    ctx.appData.currentSemester = '一上';
    ctx.appData.planner = { 一上: { plans: {}, events: [event] } };
    const busy = ctx.getPersonalEvents();
    assert.deepEqual([...busy[0].slots[0].periods], ['4', 'N', '5']);
    const weekly = course(1, 2, '5');
    const even = course(2, 2, '5', { frequency: 'even' });
    assert.equal(ctx.analyzeWishlistPreview(weekly).conflicts.length, 1);
    assert.equal(ctx.analyzeWishlistPreview(even).conflicts.length, 0);
    const sim = ctx.suggestSchedules(busy, [weekly, even]);
    assert.match(sim.rejected[0].reason, /社團/);
    assert.equal(sim.results[0].added[0].id, even.id);
    assert.equal(sim.results[0].stats.credits, 2);
    ctx.appData.currentSemester = '一下';
    assert.equal(ctx.getPersonalEvents().length, 0);
    assert.equal(ctx.analyzeWishlistPreview(weekly).conflicts.length, 0);
});

test('智慧排課保留已排課程，套用學分、時段及不加課日限制', () => {
    const { ctx } = loadApp();
    const fixed = [course(1, 1, '23')];
    const choices = [course(2, 1, '3'), course(3, 2, 'N'), course(4, 3, '1'), course(5, 4, '4'),
        course(6, 1, '6', { credits: 3 }), course(7), course(8, 2, '6'), course(9, 2, '7')];
    const before = JSON.stringify([fixed, choices]);
    const sim = ctx.suggestSchedules(fixed, choices, { cap: 4, lunch: true, noEarly: true, freeDay: 4 });
    assert.equal(sim.rejected.length, 6);
    assert.deepEqual(Array.from(sim.results, x => x.added[0].id), [8, 9]);
    assert.ok(sim.results.every(x => x.stats.credits <= 4));
    assert.equal(JSON.stringify([fixed, choices]), before);
});

test('智慧排課同名或同課號只排一班，優先選擇連堂', () => {
    const { ctx } = loadApp();
    const choices = [course(2, 2, '6', { name: '物理', code: 'P1' }),
        course(3, 1, '7', { name: '物 理', code: 'P1' }),
        course(4, 1, '4', { name: '物理', code: 'p1' }), course(5, 1, '4', { code: 'P1' })];
    const sim = ctx.suggestSchedules([course(1, 1, '3')], choices, { compact: true, fewerDays: true });
    assert.equal(sim.results[0].added[0].id, 4);
    assert.ok(sim.results.every(x => x.added.length === 1));
    assert.equal(sim.results.length, 3);
});

test('候選課互不衝堂時只給一組完整建議，不列出少幾門課的組合', () => {
    const { ctx } = loadApp();
    const choices = Array.from({ length: 30 }, (_, i) => course(i + 1, 1 + i % 5, String(1 + Math.floor(i / 5))));
    const sim = ctx.suggestSchedules([], choices);
    assert.equal(sim.limited, false);
    assert.equal(sim.results.length, 1);
    assert.equal(sim.results[0].added.length, 30);
});

test('可行組合過多時標示僅部分比較，每組都排滿且互不包含', () => {
    const { ctx } = loadApp();
    // 9 門課各有 3 個互相錯開的班別，共 3^9 種排法
    const choices = Array.from({ length: 27 }, (_, i) => course(i + 1, 1 + i % 3, String(1 + Math.floor(i / 3)), { name: '科目' + Math.floor(i / 3) }));
    const sim = ctx.suggestSchedules([], choices, { compact: true, fewerDays: true });
    assert.equal(sim.limited, true);
    assert.equal(sim.maxed, true);
    assert.equal(sim.results.length, 3);
    assert.ok(sim.results.every(r => r.added.length === 9));
    const sets = sim.results.map(r => new Set(r.added.map(c => c.id)));
    sets.forEach((a, i) => sets.forEach((b, j) => assert.ok(i === j || [...a].some(id => !b.has(id)))));
});

test('暫定課預設不佔時段也不擋同名課，可選擇避開', () => {
    const { ctx } = loadApp();
    const held = [course(1, 1, '23', { name: '微積分', isTentative: true })];
    const choices = [course(2, 1, '3', { name: '微積分' })];
    assert.equal(ctx.suggestSchedules(held, choices).results.length, 1);
    const avoid = ctx.suggestSchedules(held, choices, { avoidTentative: true });
    assert.equal(avoid.results.length, 0);
    assert.match(avoid.rejected[0].reason, /衝堂/);
});

test('必排課優先於門數，無法全部排入時列出缺少的課', () => {
    const { ctx } = loadApp();
    const choices = [course(1, 1, '1'), course(2, 1, '2'), course(3, 1, '12'), course(4, 1, '23')];
    assert.deepEqual(Array.from(ctx.suggestSchedules([], choices).results[0].added, c => c.id), [1, 2]);
    const one = ctx.suggestSchedules([], choices, { must: [3] });
    assert.ok(one.results.every(r => r.added.some(c => c.id === 3) && !r.missing.length));
    const both = ctx.suggestSchedules([], choices, { must: [3, 4] });
    assert.ok(both.results.every(r => r.missing.length === 1));
    assert.equal(ctx.suggestSchedules([], [course(5, 1, '1')], { must: [5], noEarly: true }).rejected[0].must, true);
});

test('必排標記隨候選課保存，排入課表後移除', () => {
    const { ctx } = loadApp();
    const [marked, plain] = ctx.normalizeWishlist([{ ...course(1, 1, '1'), mustTake: true }, { ...course(2, 1, '2'), mustTake: 'x' }], []);
    assert.equal(marked.mustTake, true);
    assert.equal(plain.mustTake, undefined);
    assert.equal(ctx.mergePlan([marked], [])[0].mustTake, undefined);
});

test('辨認其他學期已取得或抵免的課，不含未通過、修讀中與本學期', () => {
    const { ctx } = loadApp();
    ctx.appData.currentSemester = '二上';
    ctx.appData.semesters = {
        一上: [course(1, 1, '1', { name: '物理', status: '已取得' }), course(2, 1, '2', { name: '化學', status: '未取得' })],
        一下: [course(3, 1, '1', { name: '英文', status: '已抵免' }), course(4, 1, '2', { name: '統計' })],
        二上: [course(5, 1, '1', { name: '經濟', status: '已取得' })]
    };
    const find = name => ctx.takenSemester(course(9, 1, '1', { name }));
    assert.deepEqual(['物 理', '化學', '英文', '統計', '經濟'].map(find), ['一上', '', '一下', '', '']);
});

test('今天的課包含個人行程；只有行程時也顯示，已結算學期不顯示', () => {
    const { ctx } = loadApp();
    const box = { hidden: true, innerHTML: '' };
    ctx.document.getElementById = id => (id === 'todayCard' ? box : null);
    ctx.appData.currentSemester = '一上';
    ctx.appData.semesters['一上'] = [];
    ctx.appData.planner = { 一上: { plans: {}, events: [1, 2, 3, 4, 5, 6, 7].map(day => ({ ...event, day, frequency: 'weekly' })) } };
    ctx.renderTodayCard();
    assert.equal(box.hidden, false);
    assert.match(box.innerHTML, /社團/);
    assert.match(box.innerHTML, /個人行程/);
    ctx.appData.semesters['一上'] = [course(1, 1, '1', { status: '已取得', score: 80 })];
    ctx.renderTodayCard();
    assert.equal(box.hidden, true);
});

test('套用舊方案時保留正式成績和抵免，修改副本不會改到儲存的方案', () => {
    const { ctx } = loadApp();
    const saved = [course(1, 1, '2'), course(2, 2, '3'), course(3, 3, '4', { code: 'CS' })];
    const official = [course(1, 1, '2', { status: '已取得', score: 90 }),
        course(4, 4, '1', { status: '已抵免', code: 'CS' }),
        course(5, 2, '1', { status: '未取得', score: 45 })];
    const merged = ctx.mergePlan(saved, official);
    assert.deepEqual(Array.from(merged, c => c.id), [1, 4, 5, 2]);
    assert.equal(merged[0].score, 90);
    assert.equal(merged[2].score, 45);
    merged[3].slots[0].periods.push('4');
    assert.deepEqual(saved[1].slots[0].periods, ['3']);
});

test('方案排入的候選不會因相同 ID 被視為編輯原課，仍能擋下重複加入', () => {
    const { ctx } = loadApp();
    const item = course(77, 2, '34', { semester: '一上' });
    ctx.appData.currentSemester = '一上';
    ctx.appData.semesters['一上'] = ctx.mergePlan([item], [], [item]);
    const added = ctx.appData.semesters['一上'][0];
    assert.notEqual(added.id, item.id);
    assert.equal(added.semester, undefined);
    assert.equal(ctx.analyzeWishlistPreview(item).duplicate, true);
    assert.equal(ctx.analyzeWishlistPreview(item).projected, 2);
});

test('完整備份與重新載入保留方案及行程，忽略非法時段與方案內成績', () => {
    const storage = makeStorage();
    const { ctx } = loadApp({ storage });
    const courses = [course(1, 1, '12', { score: 98, status: '已取得' })];
    const planner = { 一上: { plans: { A: courses, B: [], D: courses },
        events: [event, { ...event, day: 8 }, { ...event, end: '1' }, { ...event, start: '-' }] } };
    const normalized = ctx.normalizeImportedAppData({ semesters: { 一上: [] }, planner });
    ctx.appData.planner = normalized.planner;
    assert.ok(ctx.TimeFlowStore.save());
    const reloaded = loadApp({ storage }).ctx.appData.planner['一上'];
    assert.deepEqual(Object.keys(reloaded.plans), ['A', 'B']);
    assert.equal(reloaded.plans.A[0].status, '修讀中');
    assert.equal(reloaded.plans.A[0].score, null);
    assert.equal(reloaded.events.length, 1);
    assert.deepEqual({ ...reloaded.events[0] }, event);
    assert.deepEqual(Object.keys(ctx.normalizeImportedAppData({ semesters: {} }).planner), []);
});
