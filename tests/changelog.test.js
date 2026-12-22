const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers/load');

test('更新日誌每筆都有版本、日期與內容，且版本不重複', () => {
    const { ctx } = loadApp();
    const log = Array.from(ctx.CHANGELOG);
    assert.match(log[0].version, /^v\d+\.\d+\.\d+$/);
    for (const entry of log) {
        assert.match(entry.version, /^v\d+\.\d+\.\d+( – v\d+\.\d+\.\d+)?$/);
        assert.match(entry.date, /^\d{4}\.\d{2}\.\d{2}(–\d{2})?$/);
        assert.ok(entry.items.length && entry.items.every(item => item.trim()));
    }
    assert.equal(new Set(log.map(entry => entry.version)).size, log.length);
});

test('更新日誌展開時產生畫面，反引號轉為程式碼樣式且只產生一次', () => {
    const { ctx } = loadApp();
    const panel = { innerHTML: '', get childElementCount() { return this.innerHTML ? 1 : 0; } };
    ctx.document.getElementById = id => (id === 'changelogPanel' ? panel : null);
    ctx.renderChangelog();
    assert.equal(panel.innerHTML.split('is-latest').length, 2);
    assert.match(panel.innerHTML, /<code>v1\.0\.0<\/code>/);
    assert.ok(!panel.innerHTML.includes('`'));
    const first = panel.innerHTML;
    ctx.renderChangelog();
    assert.equal(panel.innerHTML, first);
});
