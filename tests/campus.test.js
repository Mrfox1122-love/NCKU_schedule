'use strict';
// 系館對照表、教室樓層、步行路線與連堂趕課提醒
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, ROOT } = require('./helpers/load');

const app = loadApp();
const json = expr => JSON.parse(app.run(`JSON.stringify(${expr})`));
const course = (name, room, slots, extra = {}) => ({ id: name, name, room, slots, ...extra });
const slot = (day, ...periods) => ({ day, periods });
const transfers = (...courses) => json(`getDayTransfers(${JSON.stringify(courses)}, 1)`);
const rush = (...courses) => json(`getRushTransfers(${JSON.stringify(courses)})`);
const floor = room => json(`parseRooms(${JSON.stringify(room)})`)[0].floor;

describe('系館對照', () => {
    test('課程資料裡的每間教室都對得到系館', () => {
        for (const f of ['catalog-data', 'history-data']) app.run(fs.readFileSync(path.join(ROOT, `js/discover/${f}.js`), 'utf8'));
        const missing = json('[...new Set([...COURSE_CATALOG, ...COURSE_HISTORY].flatMap(c => parseRooms(c.room)).filter(r => !r.building).map(r => r.raw))]');
        assert.deepEqual(missing, [], '請在 campus-buildings.js 補上這些系館，再重跑 tools/build_campus_map.py');
    });

    test('對照表沒有重複的名稱與代碼，每一處都走得到', () => {
        const names = json('CAMPUS_BUILDINGS.flatMap(b => b.names)');
        const codes = json('CAMPUS_BUILDINGS.map(b => b.code).filter(Boolean)');
        assert.equal(new Set(names).size, names.length);
        assert.equal(new Set(codes).size, codes.length);
        assert.deepEqual(json("CAMPUS_BUILDINGS.filter(b => !findCampusRoute('ee', b.id)).map(b => b.id)"), []);
    });

    test('樓層判斷', () => {
        const cases = {
            '電機系館 92171': 1, '電機系館 92C01': 12, '管理學院 62X01': -1, '機械系館 俊銘講堂91104': 1, '社科院大樓 六樓研討室A': 6,
            '建築科技大樓 ２Ｆ會議室': 2, '門診大樓 08077': 8, '門診大樓 7027': 7, '醫學院 0824': 8, '醫學院 303D': 3,
            '統一健康大樓 T1B003': -1, '唯農大樓 7208': 2, '生科院大樓南側 892S1': 2, '92271': 2, '電機 92271': 2,
            '醫學院 第四講堂': 2, '電機系館 迅慧講堂': -1, '共同教室 A1306(資源後)': 3, '管理學院 62X02': -1, '社科院大樓 80B01': 11,
            '資訊系館 4201': 1, '航太系館 5803': -1, '建築系館 5123': 2, '數學系館 研討室一': 2, '理學教學大樓 綜合實驗室二': 3, '統計系館 工統實驗室': 4, '環工系館 會議室': 2, '航太系館 繼昌講堂': 1, '啟端館 智慧階梯教室': 1, '社科院大樓 社科院演講廳': 3, '社科院大樓 階梯教室-心理': 2, '社科院大樓 A424': 4, '社科院大樓 80301電腦教室': 3, '機械系館 91Y04': -2, '電機系館 令洋廳': -1, '成功校區經緯廳': 1, '物治系館 B02': -1, '資訊大樓 格致廳小講堂': -1, '歷史系館 振芝講堂': 2
        };
        for (const [room, want] of Object.entries(cases)) assert.equal(floor(room), want, room);
    });

    test('有名字的講堂不寫系館也認得，錯字與異體字也可以', () => {
        const at = name => { const [r] = json(`parseRooms('${name}')`); return [r.building && r.building.id, r.floor]; };
        assert.deepEqual(at('繁城講堂'), ['ee', 1]);
        assert.deepEqual(at('訊慧講堂'), ['ee', -1]);
        assert.deepEqual(at('成杏廳'), ['med', 1]);
        assert.deepEqual(at('鳳杯講堂'), ['biomed', 1]);
        const halls = json('CAMPUS_HALLS.map(h => h.name)');
        assert.equal(new Set(halls).size, halls.length, '講堂名稱不能重複，否則只寫名稱時會認錯');
    });

    test('課程資料寫成別棟的教室，對到實際所在的建築', () => {
        const at = room => json(`parseRooms('${room}')`)[0].building.id;
        assert.equal(at('資訊大樓 格致廳小講堂'), 'physchem');
        assert.equal(at('格致廳小講堂'), 'physchem');
        assert.equal(at('資訊大樓 格致廳大講堂'), 'info');
        assert.equal(at('土木系館 47158'), 'civil-new');
        assert.equal(at('土木系館 4501'), 'civil');
        assert.equal(at('工科系館 41509'), 'es-new');
        assert.equal(at('工科系館 41101'), 'es');
        assert.equal(at('47158'), 'civil-new');
        assert.equal(at('勝利游泳池'), 'pool');
        assert.equal(at('成大綜合體育館 體育館游泳池'), 'gym');
    });

    test('只打教室編號也能認出系館；認不出來的不猜', () => {
        assert.equal(json("parseRooms('4201')")[0].building.id, 'csie-old');
        assert.equal(json("parseRooms('電機 92271')")[0].building.id, 'ee');
        assert.equal(json("parseRooms('線上教學')")[0].building, null);
        assert.deepEqual(json("parseRooms('')"), []);
    });
});

describe('步行路線', () => {
    test('來回距離相同，且不短於直線距離', () => {
        const [go, back] = json("[findCampusRoute('ee', 'social'), findCampusRoute('social', 'ee')]");
        assert.equal(go.meters, back.meters);
        const [a, b] = [go.path[0], go.path.at(-1)];
        assert.ok(go.meters >= Math.hypot(a[0] - b[0], a[1] - b[1]) - 5);
        assert.ok(go.meters > 800 && go.meters < 1300);
    });
});

describe('連堂趕課', () => {
    const ee = (...p) => course('電路學', '電機系館 92171', [slot(1, ...p)]);
    const social = (...p) => course('經濟學', '社科院大樓 80101', [slot(1, ...p)]);

    test('跨校區連堂提醒，附走路與騎車時間', () => {
        const [t] = rush(ee('3'), social('4'));
        assert.equal(t.status, 'late');
        assert.equal(t.gap, 10);
        assert.ok(t.walk > 10 && t.bike <= 10);
        assert.match(app.run(`transferText(${JSON.stringify(t)})`), /走路約 \d+ 分，下課 10 分；騎車約 \d+ 分/);
    });

    test('同一棟、附近系館不提醒', () => {
        assert.deepEqual(rush(ee('3'), course('電子學', '電機系館 92271', [slot(1, '4')])), []);
        assert.deepEqual(rush(ee('3'), course('熱力學', '機械系館 91201', [slot(1, '4')])), []);
    });

    test('隔著午休或空堂不算連堂；暫定課不列入', () => {
        assert.deepEqual(transfers(ee('4'), social('5')), []);
        assert.deepEqual(transfers(ee('1'), social('3')), []);
        assert.deepEqual(rush(ee('3'), { ...social('4'), isTentative: true }), []);
    });

    test('單週課與雙週課不會同一天上，不提醒', () => {
        assert.deepEqual(rush({ ...ee('3'), frequency: 'odd' }, { ...social('4'), frequency: 'even' }), []);
        assert.equal(rush({ ...ee('3'), frequency: 'odd' }, social('4')).length, 1);
    });

    test('兩個時段各有教室時，依順序對應', () => {
        const two = course('工程數學', '電機系館 92171、社科院大樓 80101', [slot(1, '3'), slot(2, '3')]);
        assert.equal(transfers(two, social('4'))[0].place.from.building.id, 'ee');
    });

    test('教室認不出來時標示不明，不當成來得及也不提醒', () => {
        const list = [ee('3'), course('專題', '待公告', [slot(1, '4')])];
        assert.equal(transfers(...list)[0].status, 'unknown');
        assert.deepEqual(rush(...list), []);
    });
});
