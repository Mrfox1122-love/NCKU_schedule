'use strict';
// 資料與設定的一致性檢查：規則表、必修表、課程資料、Service Worker 快取清單、版本號。
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, listScripts, ROOT, BROWSER_ONLY } = require('./helpers/load');

const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const app = loadApp({
    scripts: [...listScripts({ skip: BROWSER_ONLY }), 'js/discover/catalog-data.js', 'js/discover/history-data.js']
});
const RULES = app.ctx.DEPARTMENT_GRADUATION_RULES;
const REQUIRED = app.ctx.DEPARTMENT_REQUIRED_COURSES;
const ruleFor = (dept, year) => { app.ctx.__a = dept; app.ctx.__y = year; return app.run('getDepartmentGraduationRule(__a, __y)'); };

describe('大學部畢業規則表', () => {
    test('年度鍵為三位數字，且必要欄位都是數字', () => {
        const bad = [];
        for (const [dept, years] of Object.entries(RULES)) {
            for (const [y, r] of Object.entries(years)) {
                if (!/^\d{3}$/.test(y)) bad.push(`${dept}: 年度鍵「${y}」格式錯誤`);
                for (const k of ['targetCredits', 'requiredCredits', 'electiveCredits']) {
                    if (typeof r[k] !== 'number' || !(r[k] >= 0)) bad.push(`${dept}/${y}: ${k}=${r[k]}`);
                }
            }
        }
        assert.deepEqual(bad, []);
    });

    test('必選與外系選修皆屬選修子集，且 28＋必修＋選修＝畢業總學分', () => {
        // 引擎計算中：28（校定共同＋通識）＋系定必修＋總選修＝畢業總學分；
        // 必選修（requiredElectiveCredits）與外系上限（maxOutsideDeptElective）皆為總選修的子集。
        const bad = [];
        for (const [dept, years] of Object.entries(RULES)) {
            for (const [y, r] of Object.entries(years)) {
                const reqE = r.requiredElectiveCredits || 0;
                const out = r.maxOutsideDeptElective || 0;
                if (reqE > r.electiveCredits) bad.push(`${dept}/${y}: 必選 ${reqE} > 選修 ${r.electiveCredits}`);
                if (out > r.electiveCredits) bad.push(`${dept}/${y}: 外系上限 ${out} > 選修 ${r.electiveCredits}`);
                if (!r.isInterdisciplinary) {
                    const sum = 28 + r.requiredCredits + r.electiveCredits;
                    if (sum !== r.targetCredits) bad.push(`${dept}/${y}: 28+${r.requiredCredits}+${r.electiveCredits}=${sum} ≠ ${r.targetCredits}`);
                }
            }
        }
        assert.deepEqual(bad, []);
    });
    test('歷史學系：128 學分 = 必修 27 + 專業選修 73（含外系 16）+ 通識 28，且無必選', () => {
        for (const y of ['114', '115', '116', '117', '118', '119']) {
            const r = RULES['歷史學系'][y];
            assert.equal(r.targetCredits, 128);
            assert.equal(r.requiredCredits, 27);
            assert.equal(r.requiredElectiveCredits, 0);
            assert.equal(r.electiveCredits, 73);
            assert.equal(r.maxOutsideDeptElective, 16);
            assert.equal(r.targetCredits - r.requiredCredits - r.electiveCredits, 28);
        }
    });
    test('已修正學系規則回歸檢查（必選、外系上限、通識跨領域數與不分系舊制）', () => {
        const zeroReqElecDepts = [
            '物理學系', '化學學系', '物理治療學系', '牙醫學系',
            '工業設計學系', '都市計劃學系', '政治學系', '經濟學系',
            '歷史學系', '數學系', '土木工程學系', '系統及船舶機電工程學系',
            '機械工程學系', '地球科學系', '光電科學與工程學系',
            '公共衛生學系', '醫學系', '外國語文學系'
        ];
        for (const dept of zeroReqElecDepts) {
            for (const y of ['114', '115', '116', '117', '118', '119']) {
                assert.equal(RULES[dept][y].requiredElectiveCredits, 0, `${dept}/${y} 應為 0`);
            }
        }
        for (const y of ['116', '117', '118', '119']) assert.equal(RULES['電機工程學系'][y].requiredElectiveCredits, 3);
        assert.equal(RULES['電機工程學系']['115'].requiredElectiveCredits, 4);
        assert.equal(RULES['電機工程學系']['114'].requiredElectiveCredits, 7);

        for (const y of ['114', '115', '116', '117', '118', '119']) {
            assert.equal(RULES['化學工程學系'][y].requiredElectiveCredits, 9);
            assert.equal(RULES['工業與資訊管理學系'][y].requiredElectiveCredits, 4);
        }
        const iimReqSum = REQUIRED['工業與資訊管理學系'][0].requiredElective.reduce((s, x) => s + x[1], 0);
        assert.equal(iimReqSum, 4);

        assert.equal(RULES['法律學系']['114'].maxOutsideDeptElective, 12);
        for (const y of ['115', '116', '117', '118', '119']) assert.equal(RULES['法律學系'][y].maxOutsideDeptElective, 16);

        for (const y of ['114', '115', '116', '117', '118', '119']) {
            assert.equal(RULES['公共衛生學系'][y].requiredGeneralDomainsCount, 0);
            assert.equal(RULES['藥學系'][y].requiredElectiveCredits, 1);
        }

        for (const y of ['114', '115', '116']) {
            assert.equal(RULES['全校不分系學士學位學程'][y].coreStructure.projectsRequiredCredits, 18);
            assert.equal(RULES['全校不分系學士學位學程'][y].coreStructure.careerExploration, 0);
        }
        for (const y of ['117', '118', '119']) {
            assert.equal(RULES['全校不分系學士學位學程'][y].coreStructure.projectsRequiredCredits, 9);
            assert.equal(RULES['全校不分系學士學位學程'][y].coreStructure.careerExploration, 1);
        }
    });

    test('別名與正式名稱指向同一份規則', () => {
        assert.equal(RULES['電機系'], RULES['電機工程學系']);
        assert.equal(RULES['歷史系'], RULES['歷史學系']);
    });
});

describe('必修科目表（課程地圖）與畢業規則一致', () => {
    // 必修表的「系定必修」學分合計，應等於該屆畢業規則的 requiredCredits。
    // 已知例外請附上原因；目前沒有（藥學系已以必修表合計 135 學分為準）。
    const KNOWN_MISMATCH = {};

    test('每個學系每個版本：必修學分合計 = 規則表 requiredCredits', () => {
        const mismatches = [];
        let compared = 0;
        for (const [dept, versions] of Object.entries(REQUIRED)) {
            for (const v of versions) {
                const pickReq = (v.pick || [])
                    .filter(p => p.countsAs === 'required')
                    .reduce((s, p) => s + p.min * p.courses[0][1], 0);
                const sum = v.required.reduce((s, x) => s + x[1], 0) + pickReq;
                const rule = ruleFor(dept, v.fromYear + 4);   // 規則表以「入學學年 + 4」為鍵
                if (rule.isCustom) continue;                   // 該屆沒有規則表（較舊的版本）
                compared++;
                if (rule.requiredCredits !== sum && !KNOWN_MISMATCH[`${dept}@${v.fromYear}`]) {
                    mismatches.push(`${dept} ${v.fromYear} 學年起：必修表 ${sum} ≠ 規則表 ${rule.requiredCredits}`);
                }
            }
        }
        assert.ok(compared > 50, `只比對了 ${compared} 組，疑似資料沒載入`);
        assert.deepEqual(mismatches, []);
    });

    test('必修表結構：課名非空、學分為非負數、版本依 fromYear 由新到舊', () => {
        const bad = [];
        for (const [dept, versions] of Object.entries(REQUIRED)) {
            const years = Array.from(versions, v => v.fromYear);
            if (years.join() !== [...years].sort((a, b) => b - a).join()) bad.push(`${dept}: 版本順序錯誤`);
            for (const v of versions) {
                const all = [...v.required, ...(v.requiredElective || []), ...(v.pick || []).flatMap(p => p.courses)];
                for (const [name, credits] of all) {
                    if (!name || typeof name !== 'string') bad.push(`${dept}/${v.fromYear}: 課名空白`);
                    if (typeof credits !== 'number' || credits < 0) bad.push(`${dept}/${v.fromYear}/${name}: 學分 ${credits}`);
                }
                for (const p of v.pick || []) {
                    if (p.min > p.courses.length) bad.push(`${dept}/${v.fromYear}: 「${p.label}」要求 ${p.min} 門但只列 ${p.courses.length} 門`);
                }
                const names = v.required.map(r => r[0]);
                const dup = names.filter((n, i) => names.indexOf(n) !== i);
                if (dup.length) bad.push(`${dept}/${v.fromYear}: 必修重複 ${dup.join('、')}`);
            }
        }
        assert.deepEqual(bad, []);
    });

    test('收錄至少 40 個學系', () => {
        assert.ok(Object.keys(REQUIRED).length >= 40);
    });
});

describe('課程資料（catalog / history）', () => {
    const catalog = app.ctx.COURSE_CATALOG;
    const history = app.ctx.COURSE_HISTORY;

    test('資料與 meta 筆數一致', () => {
        assert.equal(catalog.length, app.ctx.COURSE_CATALOG_META.count);
        assert.equal(history.length, app.ctx.COURSE_HISTORY_META.codeCount);
    });
    test('本學期課程 id 不重複，且必要欄位存在', () => {
        const seen = new Set();
        const bad = [];
        for (const c of catalog) {
            if (seen.has(c.id)) bad.push(`重複 id ${c.id}`);
            seen.add(c.id);
            if (!c.code || !c.name || !c.dept) bad.push(`${c.id} 缺 code/name/dept`);
            if (typeof c.credits !== 'number' || c.credits < 0 || c.credits > 20) bad.push(`${c.id} 學分 ${c.credits}`);
            if (!c.id.startsWith(app.ctx.COURSE_CATALOG_META.semester)) bad.push(`${c.id} 學期與 meta 不符`);
        }
        assert.deepEqual(bad.slice(0, 20), []);
    });
    test('所有上課時段的星期與節次都合法', () => {
        const VALID = new Set(['1', '2', '3', '4', 'N', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D']);
        const bad = [];
        for (const list of [catalog, history]) {
            for (const c of list) {
                for (const s of c.slots || []) {
                    if (!(s.day >= 1 && s.day <= 7)) bad.push(`${c.code} day=${s.day}`);
                    for (const p of s.periods) if (!VALID.has(String(p))) bad.push(`${c.code} period=${p}`);
                }
            }
        }
        assert.deepEqual(bad.slice(0, 20), []);
    });
    test('歷年資料的開課學期都落在 meta 範圍內', () => {
        const allowed = new Set(app.ctx.COURSE_HISTORY_META.semesters);
        const bad = [];
        for (const c of history) for (const s of c.offered || []) if (!allowed.has(s)) bad.push(`${c.code}: ${s}`);
        assert.deepEqual(bad.slice(0, 20), []);
    });
    test('先修規則可由本學期課程資料建立', () => {
        const rules = app.run('buildPrerequisiteRulesFromCatalog(COURSE_CATALOG)');
        assert.ok(rules.length > 100, `只產生 ${rules.length} 條`);
        for (const r of rules) {
            assert.ok(r.targetCode && r.required.length > 0);
        }
    });
    test('所有開課資料都有必選修標記，且歷年資料包含「必選」', () => {
        const emptyCat = catalog.filter(c => !c.courseType).map(c => c.id);
        const emptyHis = history.filter(c => !c.courseType).map(c => `${c.code}:${c.name}`);
        assert.equal(emptyCat.length, 0, emptyCat.slice(0, 10).join(', '));
        assert.equal(emptyHis.length, 0, emptyHis.slice(0, 10).join(', '));
        const logic = history.find(c => c.code === 'E216401');
        assert.ok(logic && logic.courseType === '必選', '歷年資料應保留 E216401 邏輯系統為必選');
    });
    test('resolveCatalogType 自動辨識「選修-必選」', () => {
        const resolveAs = (deptName, entryYear, course) => {
            app.ctx.__d = deptName;
            app.ctx.__y = entryYear;
            app.ctx.__c = course;
            return app.run('(() => { const prevD = appData.deptName, prevY = appData.entryYear, prevDeg = appData.degree; appData.deptName = __d; appData.entryYear = __y; appData.degree = "bachelor"; try { return resolveCatalogType(__c); } finally { appData.deptName = prevD; appData.entryYear = prevY; appData.degree = prevDeg; } })()');
        };
        assert.equal(resolveAs('電機工程學系', 118, { dept: '電機系 EE', name: '邏輯系統', courseType: '必選' }), '選修-必選');
        assert.equal(resolveAs('電機工程學系', 118, { dept: '電機系 EE', name: '電工實驗', courseType: '選修' }), '選修-本系');
        assert.equal(resolveAs('建築學系 (四年制)', 118, { dept: '建築系 ARCH', name: '建築敘事', courseType: '必修' }), '選修-必選');
        assert.equal(resolveAs('建築學系 (五年制)', 118, { dept: '建築系 ARCH', name: '建築敘事', courseType: '必修' }), '系定必修');
        assert.equal(resolveAs('工業與資訊管理學系', 118, { dept: '工資系 IIM', name: '工業與資訊管理專題（一）', courseType: '選修' }), '選修-必選');
    });
});

describe('PWA 與版本', () => {
    const sw = read('sw.js');
    const html = read('index.html');

    test('所有腳本都加 defer（平行下載、依序執行），只有 boot.js 與 inline-styles.js 要在 head 同步載入', () => {
        const tags = [...html.matchAll(/<script\s+src="([^"]+)"([^>]*)>/g)];
        assert.ok(tags.length > 60);
        const SYNC = new Set(['js/core/boot.js', 'js/core/inline-styles.js']);
        const wrong = tags.filter(([, src, attrs]) => SYNC.has(src) ? /\bdefer\b/.test(attrs) : !/\bdefer\b/.test(attrs)).map(t => t[1]);
        assert.deepEqual(wrong, []);
    });
    test('index.html 載入的 css / js 都在 sw.js 快取清單內', () => {
        const assets = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map(m => m[1])
            .filter(a => !a.startsWith('js/libs/'));
        const missing = assets.filter(a => !sw.includes(`./${a}`));
        assert.deepEqual(missing, []);
    });
    test('sw.js 快取清單中的檔案都真的存在', () => {
        const listed = [...sw.matchAll(/'\.\/([^']+\.(?:js|css|html|png|webmanifest))'/g)].map(m => m[1]);
        assert.ok(listed.length > 40);
        const gone = listed.filter(f => !fs.existsSync(path.join(ROOT, f)));
        assert.deepEqual(gone, []);
    });
    test('安裝時預先快取的檔案總量要小（大型課程資料改為第一次使用時才快取）', () => {
        const listed = [...sw.matchAll(/'\.\/([^']+\.(?:js|css|html|png|webmanifest))'/g)].map(m => m[1]);
        assert.ok(!listed.some(f => /catalog-data|history-data/.test(f)), '課程資料不應放進預先快取清單');
        const total = listed.reduce((sum, f) => sum + fs.statSync(path.join(ROOT, f)).size, 0);
        assert.ok(total < 3 * 1024 * 1024, `預先快取共 ${(total / 1048576).toFixed(1)} MB，超過 3 MB`);
        assert.match(sw, /LAZY_DATA_PATHS/, 'sw.js 應有課程資料的延遲快取邏輯');
    });
    test('版本號在 sw.js 與 JS 檔頭註解一致', () => {
        const swVersion = sw.match(/timeflow-cache-v([\d.]+)/)[1];
        const stale = [];
        for (const rel of listScripts()) {
            const head = read(rel).split('\n').slice(0, 8).join('\n');
            const m = head.match(/TimeFlow v([\d.]+)/);
            if (m && m[1] !== swVersion) stale.push(`${rel}: v${m[1]} ≠ v${swVersion}`);
        }
        assert.deepEqual(stale, []);
    });
    test('manifest 圖示檔案存在', () => {
        const manifest = JSON.parse(read('manifest.webmanifest'));
        for (const icon of manifest.icons) {
            assert.ok(fs.existsSync(path.join(ROOT, icon.src)), icon.src);
        }
    });
});
