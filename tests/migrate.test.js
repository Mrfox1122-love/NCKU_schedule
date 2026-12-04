'use strict';
// 跨網域資料搬家（migrate.js）：網域判斷、打包／壓縮還原、安全性過濾、偏好設定套用與 postMessage 來源驗證。
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, makeStorage } = require('./helpers/load');

function freshApp(storage, extraLocation = {}) {
    const app = loadApp({ storage });
    for (const fn of ['updateAppUI', 'renderSemesterSelect', 'initTable', 'switchView']) app.ctx[fn] = () => {};
    Object.assign(app.ctx, {
        btoa, atob, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream, Uint8Array
    });
    Object.assign(app.ctx.location, {
        origin: 'https://timeflow.arstwu.com',
        pathname: '/',
        href: 'https://timeflow.arstwu.com/',
        hash: '',
        assign(u) { this.href = u; },
        replace(u) { this.href = u; },
        ...extraLocation
    });
    return app;
}

const sampleCourse = (id, name, extra = {}) => ({
    id,
    name,
    credits: 3,
    type: '系定必修',
    status: '已取得',
    score: 88,
    color: '#16a34a',
    teacher: '林老師',
    room: '92101',
    notes: '含個人備註',
    slots: [{ day: 2, periods: ['3', '4'] }],
    ...extra
});

describe('跨網域判斷與資料偵測', () => {
    test('isLegacySite / isNewSite 只放行正確 origin 與路徑', () => {
        const app = freshApp();
        assert.equal(app.run(`isLegacySite({ origin: 'https://mrfox1122-love.github.io', pathname: '/NCKU_schedule/' })`), true);
        assert.equal(app.run(`isLegacySite({ origin: 'https://mrfox1122-love.github.io', pathname: '/other/' })`), false);
        assert.equal(app.run(`isLegacySite({ origin: 'https://mrfox1122-love.github.io.evil.com', pathname: '/NCKU_schedule/' })`), false);
        assert.equal(app.run(`isNewSite({ origin: 'https://timeflow.arstwu.com', pathname: '/' })`), true);
        assert.equal(app.run(`isNewSite({ origin: 'https://evil-timeflow.arstwu.com', pathname: '/' })`), false);
    });

    test('hasMeaningfulAppData：空白預設為 false，有課／自訂設定／非紫主題為 true', () => {
        const blankStorage = makeStorage();
        const blank = freshApp(blankStorage);
        assert.equal(blank.run('hasMeaningfulAppData(appData, localStorage)'), false);

        blank.run('appData.onboardingDone = true');
        assert.equal(blank.run('hasMeaningfulAppData(appData, localStorage)'), true);

        const themeStorage = makeStorage();
        themeStorage.setItem('timeflow_theme', 'glacier');
        const themed = freshApp(themeStorage);
        assert.equal(themed.run('hasMeaningfulAppData(appData, localStorage)'), true);
    });
});

describe('搬家打包、編解碼與套用往返', () => {
    test('完整課表、成績、備註、候選課與偏好設定往返還原一致', async () => {
        const oldStorage = makeStorage();
        oldStorage.setItem('timeflow_theme', 'sakura');
        oldStorage.setItem('timeflow_privacy_mode', '1');
        oldStorage.setItem('timeflow_theme_collapsed', '0');
        oldStorage.setItem('nckuee_grad_config_collapsed', '1');
        oldStorage.setItem('timeflow_persist_asked', '1');

        const oldApp = freshApp(oldStorage, {
            origin: 'https://mrfox1122-love.github.io',
            pathname: '/NCKU_schedule/',
            href: 'https://mrfox1122-love.github.io/NCKU_schedule/'
        });
        oldApp.ctx.__c = [sampleCourse(1, '電路學（一）'), sampleCourse(2, '線性代數', { status: '修讀中', score: null })];
        oldApp.ctx.__w = [sampleCourse(9, '台灣文學史', { type: '通識-人文', status: '修讀中', score: null })];
        oldApp.run(`
            appData.deptName = '電機工程學系';
            appData.entryYear = 118;
            appData.semesters['二上'] = __c.map(normalizeCourseData);
            appData.wishlist = __w.map(normalizeCourseData);
            TimeFlowStore.save();
        `);

        const payload = oldApp.run('buildMigratePayload()');
        assert.ok(payload, '應產生搬家 payload');
        const encoded = await oldApp.run(`encodeMigratePayload(${JSON.stringify(payload)})`);
        assert.match(encoded, /^z[A-Za-z0-9_-]+$/);

        const newStorage = makeStorage();
        const newApp = freshApp(newStorage);
        let replacedCount = 0;
        let themeApplied = null;
        newApp.ctx.TimeFlowStore.on('data-replaced', () => { replacedCount++; });
        newApp.ctx.setAppTheme = t => { themeApplied = t; };

        const decoded = await newApp.run(`decodeMigratePayload(${JSON.stringify(encoded)})`);
        newApp.ctx.__decoded = decoded;
        newApp.run('applyMigratedPayload(__decoded)');

        assert.equal(replacedCount, 1);
        assert.equal(themeApplied, 'sakura');
        assert.equal(newApp.run('appData.onboardingDone'), true);
        assert.equal(newApp.run('appData.semesters["二上"].length'), 2);
        assert.equal(newApp.run('appData.semesters["二上"][0].score'), 88);
        assert.equal(newApp.run('appData.semesters["二上"][0].notes'), '含個人備註');
        assert.equal(newApp.run('appData.wishlist.length'), 1);
        assert.equal(newStorage.getItem('timeflow_theme'), 'sakura');
        assert.equal(newStorage.getItem('timeflow_privacy_mode'), '1');
        assert.equal(newStorage.getItem('timeflow_theme_collapsed'), '0');
        assert.equal(newStorage.getItem('nckuee_grad_config_collapsed'), '1');
        assert.equal(JSON.parse(newStorage.getItem('timeflow_data')).semesters['二上'][0].name, '電路學（一）');
    });

    test('沒有可搬移資料時 buildMigratePayload 回傳 null', () => {
        const app = freshApp(makeStorage());
        assert.equal(app.run('buildMigratePayload()'), null);
    });
});

describe('安全性驗證與惡意資料過濾', () => {
    test('拒絕錯誤版本、非法字元、過長字串與超過 512KB 高壓縮比 payload', async () => {
        const app = freshApp(makeStorage());
        assert.throws(() => app.run(`parseMigratePayload({ v: 99, appData: { semesters: {} } })`), /版本不相容/);
        await assert.rejects(app.run(`decodeMigratePayload('z<script>')`), /不允許的字元/);
        await assert.rejects(app.run(`decodeMigratePayload('z' + 'A'.repeat(25000))`), /太長/);

        const huge = new Uint8Array(600 * 1024).fill(65);
        const compressed = Buffer.from(
            await new Response(new Blob([huge]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()
        );
        const encoded = 'z' + compressed.toString('base64url');
        await assert.rejects(app.run(`decodeMigratePayload(${JSON.stringify(encoded)})`), /容量上限/);
    });

    test('過濾不合法主題、非二元偏好與惡意課表／原型污染鍵', () => {
        const app = freshApp(makeStorage());
        const parsed = app.run(`parseMigratePayload({
            v: 1,
            prefs: {
                timeflow_theme: 'evil" onclick="alert(1)',
                timeflow_privacy_mode: 'yes',
                timeflow_theme_collapsed: '1',
                arbitraryKey: 'should-drop'
            },
            appData: {
                deptName: '電機工程學系',
                semesterOrder: ['一上', '<img src=x>', '__proto__'],
                semesters: {
                    一上: [{ name: '惡意測試', color: 'javascript:alert(1)', slots: [{ day: 9, periods: ['Z', '2'] }] }],
                    '<img src=x>': [{ name: 'X' }]
                }
            }
        })`);
        const clean = JSON.parse(JSON.stringify(parsed));
        assert.equal(clean.prefs.timeflow_theme, undefined);
        assert.equal(clean.prefs.timeflow_privacy_mode, undefined);
        assert.equal(clean.prefs.timeflow_theme_collapsed, '1');
        assert.equal('arbitraryKey' in clean.prefs, false);
        assert.deepEqual(Object.keys(clean.appData.semesters), ['一上']);
        assert.equal(clean.appData.semesters['一上'][0].color, '#2563eb');
        assert.deepEqual(clean.appData.semesters['一上'][0].slots[0].periods, ['2']);
    });

    test('postMessage 橋接只接受來自 github.io 舊站的 window.opener 訊息', async () => {
        const listeners = {};
        const postedToOpener = [];
        const app = freshApp(makeStorage(), {
            hash: '#migrate-bridge=1',
            href: 'https://timeflow.arstwu.com/#migrate-bridge=1'
        });
        const openedModals = [];
        const elements = {
            migrateModalTitle: { textContent: '' },
            migrateModalBody: { innerHTML: '' },
            migrateModalFooter: { innerHTML: '' }
        };
        app.ctx.history = { replaceState() {} };
        app.ctx.__openedModals = openedModals;
        app.run('ModalManager.open = id => __openedModals.push(id); ModalManager.close = () => {};');
        app.ctx.showToast = msg => { throw new Error('不應顯示錯誤提示: ' + msg); };
        app.ctx.document.getElementById = id => elements[id] || null;
        app.ctx.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
        app.ctx.removeEventListener = (type, fn) => {
            listeners[type] = (listeners[type] || []).filter(f => f !== fn);
        };
        const fakeOpener = { postMessage: (msg, origin) => postedToOpener.push({ msg, origin }) };
        app.ctx.opener = fakeOpener;

        await app.run('checkMigrateHash()');
        assert.deepEqual(JSON.parse(JSON.stringify(postedToOpener[0])), {
            msg: { type: 'tf-migrate-ready' },
            origin: 'https://mrfox1122-love.github.io'
        });

        // 假冒網域應被忽略
        const evilSource = { postMessage: () => { throw new Error('不應回覆假冒來源'); } };
        for (const fn of listeners.message || []) {
            fn({
                origin: 'https://evil.example',
                source: fakeOpener,
                data: { type: 'tf-migrate-payload', payload: { v: 1, appData: { semesters: { 一上: [sampleCourse(1, '偽造課')] } } } }
            });
            fn({
                origin: 'https://mrfox1122-love.github.io',
                source: evilSource,
                data: { type: 'tf-migrate-payload', payload: { v: 1, appData: { semesters: { 一上: [sampleCourse(1, '偽造來源')] } } } }
            });
        }
        assert.equal(postedToOpener.length, 1, '不可回應未驗證 origin 或 source 的訊息');
        assert.equal(openedModals.length, 0);

        // 合法來源與 opener 才應回覆 ack 並開啟確認彈窗
        for (const fn of (listeners.message || []).slice()) {
            fn({
                origin: 'https://mrfox1122-love.github.io',
                source: fakeOpener,
                data: {
                    type: 'tf-migrate-payload',
                    payload: { v: 1, appData: { deptName: '電機工程學系', semesters: { 一上: [sampleCourse(1, '信號與系統')] } } }
                }
            });
        }
        assert.equal(postedToOpener.length, 2);
        assert.deepEqual(JSON.parse(JSON.stringify(postedToOpener[1])), {
            msg: { type: 'tf-migrate-ack' },
            origin: 'https://mrfox1122-love.github.io'
        });
        assert.deepEqual(openedModals, ['migrateModal']);
        assert.match(elements.migrateModalBody.innerHTML, /共 <b>1<\/b> 門已排課程/);
    });

    test('舊站收到 #migrate-export=1：有資料會壓縮帶往新站，無資料導回 #migrate-empty=1', async () => {
        const emptyApp = freshApp(makeStorage(), {
            origin: 'https://mrfox1122-love.github.io',
            pathname: '/NCKU_schedule/',
            href: 'https://mrfox1122-love.github.io/NCKU_schedule/#migrate-export=1',
            hash: '#migrate-export=1'
        });
        await emptyApp.run('checkMigrateHash()');
        assert.equal(emptyApp.ctx.location.href, 'https://timeflow.arstwu.com/#migrate-empty=1');

        const fullStorage = makeStorage();
        const fullApp = freshApp(fullStorage, {
            origin: 'https://mrfox1122-love.github.io',
            pathname: '/NCKU_schedule/',
            href: 'https://mrfox1122-love.github.io/NCKU_schedule/#migrate-export=1',
            hash: '#migrate-export=1'
        });
        fullApp.ctx.__c = [sampleCourse(1, '工程數學')];
        fullApp.run(`appData.semesters['二上'] = __c.map(normalizeCourseData); TimeFlowStore.save();`);
        await fullApp.run('checkMigrateHash()');
        assert.match(fullApp.ctx.location.href, /^https:\/\/timeflow\.arstwu\.com\/#migrate=z[A-Za-z0-9_-]+$/);
        assert.ok(fullStorage.getItem('timeflow_migrated_to_arstwu_at'), '應記錄已搬移時間戳');

        // 新站收到跳轉過來的 #migrate=... 可直接解開
        const hash = '#' + fullApp.ctx.location.href.split('#')[1];
        const newApp = freshApp(makeStorage());
        const decoded = await newApp.run(`decodeMigratePayload(${JSON.stringify(hash.slice('#migrate='.length))})`);
        assert.equal(decoded.appData.semesters['二上'][0].name, '工程數學');
    });
});
