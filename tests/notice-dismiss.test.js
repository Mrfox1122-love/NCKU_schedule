'use strict';
// 頁內提醒的關閉記錄
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, makeStorage } = require('./helpers/load');

test('關掉的提醒重新載入後仍不顯示，內容不同的提醒照常顯示', () => {
    const storage = makeStorage();
    loadApp({ storage }).run("TimeFlowNotify.dismiss('rush|a')");
    const app = loadApp({ storage });
    assert.equal(app.run("TimeFlowNotify.isDismissed('rush|a')"), true);
    assert.equal(app.run("TimeFlowNotify.isDismissed('rush|b')"), false);
});

test('儲存內容損壞時當作沒有關過', () => {
    const storage = makeStorage();
    storage.setItem('timeflow_dismissed_notices', '{壞掉');
    assert.equal(loadApp({ storage }).run("TimeFlowNotify.isDismissed('rush|a')"), false);
});
