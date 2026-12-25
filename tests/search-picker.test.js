'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, ROOT } = require('./helpers/load');

const { ctx } = loadApp();
const options = [
    { value: '電機系 EE', code: 'E2' },
    { value: '電機所 EE', code: 'N2' },
    { value: '歷史系 HIS', code: 'B3' }
];
const rows = keyword => JSON.parse(JSON.stringify(ctx.buildPickerRows(options, keyword)));

describe('可搜尋的選單', () => {
    test('沒有搜尋字時列出「全部」與所有選項', () => {
        assert.deepEqual(rows('').map(r => r.value), ['', '電機系 EE', '電機所 EE', '歷史系 HIS']);
    });

    test('可用名稱、縮寫（忽略大小寫與空白）或系所代碼搜尋', () => {
        const found = k => rows(k).filter(r => r.kind === 'option').map(r => r.value);
        assert.deepEqual(found('電機系ee'), ['電機系 EE']);
        assert.deepEqual(found('his'), ['歷史系 HIS']);
        assert.deepEqual(found('n2'), ['電機所 EE']);
    });

    test('部分符合時可直接用這段文字篩選，完全符合時不重複列出', () => {
        assert.deepEqual(rows('電機').at(-1), { kind: 'keyword', value: '電機' });
        assert.ok(!rows('電機系 EE').some(r => r.kind === 'keyword'));
        assert.deepEqual(rows('不存在'), [{ kind: 'keyword', value: '不存在' }]);
    });

    test('不允許自由文字時只列符合的選項，並可用別名搜尋', () => {
        const depts = [{ value: '電機工程學系', code: '', search: '電機|電機系|EE' }, { value: '歷史學系', code: '', search: '' }];
        const strict = k => ctx.buildPickerRows(depts, k, { showEmpty: false, allowKeyword: false }).map(r => r.value).join();
        assert.equal(strict(''), '電機工程學系,歷史學系');
        assert.equal(strict('電機系'), '電機工程學系');
        assert.equal(strict('不存在'), '');
    });

    test('別名逐一比對，不會跨別名誤中；完全相符的排最前面', () => {
        const depts = [
            { value: '工業與資訊管理學系', code: '', search: '工資|工資管' },
            { value: '資訊工程學系', code: '', search: '資工|資訊' }
        ];
        const find = k => ctx.buildPickerRows(depts, k, { allowKeyword: false }).map(r => r.value).join();
        assert.equal(find('資工'), '資訊工程學系');
        assert.equal(find('資訊'), '資訊工程學系,工業與資訊管理學系');
    });

    test('下拉欄位以顯示文字與分組名稱搜尋，不比對內部的 value', () => {
        const opts = [
            { value: 'all', label: '全部', search: '', group: '' },
            { value: 'EE', label: '電機工程學系', search: '電機資訊學院', group: '電機資訊學院' }
        ];
        const find = k => ctx.buildPickerRows(opts, k, { showEmpty: false, allowKeyword: false }).map(r => r.label).join();
        assert.equal(find(''), '全部,電機工程學系');
        assert.equal(find('資訊學院'), '電機工程學系');
        assert.equal(find('all'), '');
        opts.push({ value: 'CS', label: '資訊工程學系', search: '電機資訊學院', group: '電機資訊學院' });
        assert.equal(find('資訊'), '資訊工程學系,電機工程學系'); // 名稱相符的排在只有學院相符的前面
    });

    test('index.html 的每個 <select> 都有名稱（選單標題與螢幕閱讀器使用）', () => {
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        const unnamed = [...html.matchAll(/<select[^>]*>/g)].map(m => m[0]).filter(tag => {
            const id = (tag.match(/id="([^"]+)"/) || [])[1];
            return !/aria-label="/.test(tag) && !html.includes(`for="${id}"`);
        });
        assert.deepEqual(unnamed, []);
    });

    test('所有欄位都不使用瀏覽器內建的 datalist 建議', () => {
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        assert.ok(!/<input[^>]*\slist=/.test(html));
        for (const [, source] of html.matchAll(/data-picker="([^"]+)"/g)) assert.ok(html.includes(`<datalist id="${source}">`));
        assert.equal([...html.matchAll(/data-picker="/g)].length, 4);
    });
});
