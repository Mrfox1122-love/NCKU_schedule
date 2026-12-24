'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadApp, ROOT } = require('./helpers/load');

const newOrigin = 'https://timeflow.arstwu.com';
const legacyOrigin = 'https://mrfox1122-love.github.io';
const token = 'fa28a25a-9e75-4fd3-8af7-1206a738b384';
const source = fs.readFileSync(path.join(ROOT, 'js/core/migrate.js'), 'utf8');

function makeWindow(href, department) {
    const app = loadApp();
    const { ctx } = app;
    const listeners = new Map();
    const panel = { shown: false, classList: { contains: name => name === 'show' && panel.shown } };
    const parts = { migrateModal: panel, migrateModalBody: {}, migrateModalFooter: {}, migrateModalTitle: {} };
    ctx.location = new URL(href);
    ctx.location.reload = () => {};
    ctx.history = { replaceState: (_state, _title, url) => { ctx.location.href = url; } };
    ctx.top = ctx;
    ctx.crypto = { randomUUID: () => token };
    ctx.MutationObserver = class { observe() {} disconnect() {} };
    ctx.setTimeout = () => 1;
    ctx.clearTimeout = () => {};
    ctx.addEventListener = (type, listener) => { listeners.set(type, listener); };
    ctx.document.getElementById = id => parts[id] || null;
    app.run('ModalManager').open = () => { panel.shown = true; };
    app.run('ModalManager').close = () => { panel.shown = false; };
    app.notifications = [];
    ctx.showToast = (message, opts) => app.notifications.push({ message, ...opts });
    Object.assign(ctx.appData, { deptName: department });
    ctx.saveData();
    app.run(source);
    return { ...app, parts, message: event => listeners.get('message')(event) };
}

function migrationPair() {
    const newer = makeWindow(newOrigin + '/', '目前科系');
    const legacy = makeWindow(legacyOrigin + '/NCKU_schedule/', '舊站科系');
    const popup = {
        postMessage: (data, origin) => {
            assert.equal(origin, legacyOrigin);
            legacy.message({ data, origin: newOrigin, source: opener });
        },
        close: () => {}
    };
    const opener = {
        postMessage: (data, origin) => {
            assert.equal(origin, newOrigin);
            newer.message({ data, origin: legacyOrigin, source: popup });
        }
    };
    legacy.ctx.opener = opener;
    legacy.ctx.close = () => {};
    newer.ctx.open = url => {
        legacy.ctx.location.href = url;
        return popup;
    };
    return { newer, legacy };
}

test('搬家由新站啟動，收到舊站資料後須確認，且可復原搬家前資料', () => {
    const { newer, legacy } = migrationPair();
    newer.run('startImportFromLegacy()');
    assert.match(legacy.ctx.location.hash, /^#migrate-transfer=/);
    legacy.run('checkMigrateHash()');
    assert.equal(legacy.ctx.location.hash, '');
    assert.match(newer.parts.migrateModalBody.innerHTML, /舊站科系/);
    assert.equal(newer.ctx.appData.deptName, '目前科系');
    assert.equal(legacy.ctx.localStorage.getItem('timeflow_migrated_to_arstwu_at'), null);

    newer.run('confirmMigrateImport()');
    assert.equal(newer.ctx.appData.deptName, '舊站科系');
    assert.ok(legacy.ctx.localStorage.getItem('timeflow_migrated_to_arstwu_at'));
    newer.run('restoreMigrateBackup()');
    assert.equal(newer.ctx.appData.deptName, '目前科系');
    assert.equal(newer.ctx.localStorage.getItem('timeflow_migration_backup'), null);
});

test('搬家只接收本次選定的視窗，舊格式網址直接清理', () => {
    const { newer, legacy } = migrationPair();
    newer.ctx.location.hash = '#migrate=old-format';
    newer.run('checkMigrateHash()');
    assert.equal(newer.ctx.location.hash, '');
    assert.equal(newer.parts.migrateModal.shown, false);

    newer.run('startImportFromLegacy()');
    newer.message({ origin: legacyOrigin, source: {}, data: { type: 'tf-migrate-ready', token } });
    assert.match(newer.parts.migrateModalBody.textContent, /保持開啟/);
    legacy.run('checkMigrateHash()');
    assert.match(newer.parts.migrateModalBody.innerHTML, /舊站科系/);
});

test('搬家寫入失敗時保留新站資料，舊站不會標記已搬家', () => {
    const { newer, legacy } = migrationPair();
    newer.run('startImportFromLegacy()');
    legacy.run('checkMigrateHash()');
    const storage = newer.ctx.localStorage;
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
        if (key === 'timeflow_data') throw new Error('quota');
        setItem(key, value);
    };
    newer.run('confirmMigrateImport()');
    assert.equal(newer.ctx.appData.deptName, '目前科系');
    assert.equal(JSON.parse(storage.getItem('timeflow_data')).deptName, '目前科系');
    assert.equal(storage.getItem('timeflow_migration_backup'), null);
    assert.equal(legacy.ctx.localStorage.getItem('timeflow_migrated_to_arstwu_at'), null);
    assert.deepEqual(newer.notifications.map(n => n.type), ['danger']);
});
