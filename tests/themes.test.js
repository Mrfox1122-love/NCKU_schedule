'use strict';
// 主題設定、舊版相容映射、漸層匯出與 WCAG 對比度檢查
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadApp, listScripts, makeStorage, ROOT } = require('./helpers/load');

const THEME_IDS = [
    'purple', 'neon', 'rose', 'lagoon', 'mint', 'ember',
    'sky', 'reef', 'opal', 'peach', 'marble', 'white'
];

const LEGACY_CASES = [
    ['blue', 'lagoon'],
    ['forest', 'mint'],
    ['neutral', 'ember'],
    ['sunset', 'ember'],
    ['aurora', 'mint'],
    ['glacier', 'sky'],
    ['mist', 'marble'],
    ['latte', 'marble'],
    ['macaron', 'opal'],
    ['sakura', 'peach'],
    ['light', 'sky']
];

function parseThemeTokens() {
    const css = fs.readFileSync(path.join(ROOT, 'css/tokens.css'), 'utf8');
    const blocks = {};
    const re = /\[data-theme="([a-z]+)"\]\s*(?:,\s*\[data-theme="[a-z]+"\]\s*)?\{([^}]*)\}/g;
    let m;
    while ((m = re.exec(css))) {
        const id = m[1];
        const vars = {};
        const vRe = /(--tf-[a-z0-9-]+)\s*:\s*([^;]+);/g;
        let vmMatch;
        while ((vmMatch = vRe.exec(m[2]))) {
            vars[vmMatch[1]] = vmMatch[2].replace(/\s+/g, ' ').trim();
        }
        blocks[id] = vars;
    }
    return blocks;
}

function parseColor(val, fallbackBg = [0, 0, 0]) {
    if (!val) return null;
    const hexMatch = val.match(/#([0-9a-fA-F]{3,6})\b/);
    if (hexMatch && !val.startsWith('rgba')) {
        let h = hexMatch[1];
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const rgbaMatch = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/);
    if (rgbaMatch) {
        const rgb = [Number(rgbaMatch[1]), Number(rgbaMatch[2]), Number(rgbaMatch[3])];
        const alpha = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
        return rgb.map((c, i) => Math.round(c * alpha + fallbackBg[i] * (1 - alpha)));
    }
    return null;
}

function relLum([r, g, b]) {
    const [rs, gs, bs] = [r, g, b].map(v => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrast(c1, c2) {
    const l1 = relLum(c1);
    const l2 = relLum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('主題清單與結構完整性', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const tokens = parseThemeTokens();

    test('index.html 列出跟隨系統與全部 12 款主題，且全部都有 data-style 漸層預覽', () => {
        const btns = [...html.matchAll(/data-theme-val="([a-z]+)"/g)].map(m => m[1]);
        assert.deepEqual(btns, ['auto', ...THEME_IDS]);
        for (const id of THEME_IDS) {
            assert.ok(tokens[id], `css/tokens.css 缺少 [data-theme="${id}"]`);
        }
    });

    test('所有漸層主題都具備漸層語意變數與實色底備援', () => {
        for (const id of THEME_IDS) {
            const t = tokens[id];
            assert.match(t['--tf-bg-app'], /^#[0-9a-fA-F]{6}$/, `${id} --tf-bg-app 應為 6 碼 HEX`);
            assert.match(t['--tf-bg-subtle'], /^#[0-9a-fA-F]{6}$/, `${id} --tf-bg-subtle 應為 6 碼 HEX`);
            assert.ok(t['--tf-gradient-primary'], `${id} 應定義 --tf-gradient-primary`);
            assert.ok(t['--tf-surface-modal'], `${id} 應定義 --tf-surface-modal`);
            if (id !== 'white') {
                assert.match(t['--tf-bg-gradient'], /gradient\(/, `${id} 應包含背景漸層`);
                assert.match(t['--tf-export-gradient'], /gradient\(/, `${id} 應包含匯出漸層`);
            }
        }
    });

    test('所有 12 款主題皆通過 WCAG AA 文字與按鈕對比度（>= 4.5）', () => {
        for (const id of THEME_IDS) {
            const t = tokens[id];
            const bg = parseColor(t['--tf-bg-app']);
            const surface = parseColor(t['--tf-surface-base'], bg);
            const overlay = parseColor(t['--tf-surface-overlay'], bg);
            const modal = parseColor(t['--tf-surface-modal'], bg);
            const textPri = parseColor(t['--tf-text-primary']);
            const textSec = parseColor(t['--tf-text-secondary']);
            const textMuted = parseColor(t['--tf-text-muted']);
            const priLight = parseColor(t['--tf-color-primary-light']);
            const pri = parseColor(t['--tf-color-primary']);
            const inv = parseColor(t['--tf-text-inverse']);

            for (const surf of [surface, overlay, modal]) {
                assert.ok(contrast(textPri, surf) >= 7.0, `${id} text-primary 對比不足`);
                assert.ok(contrast(textSec, surf) >= 6.0, `${id} text-secondary 對比不足`);
                assert.ok(contrast(textMuted, surf) >= 4.5, `${id} text-muted 對比不足`);
                assert.ok(contrast(priLight, surf) >= 4.5, `${id} color-primary-light 對比不足`);
            }

            assert.ok(contrast(inv, pri) >= 4.5, `${id} primary 按鈕文字對比不足`);
            const stopHexes = [...(t['--tf-gradient-primary'].matchAll(/#[0-9a-fA-F]{6}/g))].map(m => m[0]);
            assert.ok(stopHexes.length >= 2, `${id} --tf-gradient-primary 應含至少兩個漸層色標`);
            for (const hex of stopHexes) {
                assert.ok(contrast(inv, parseColor(hex)) >= 4.5, `${id} 漸層色標 ${hex} 按鈕文字對比不足`);
            }
        }
    });
});

describe('主題切換與舊版相容映射', () => {
    test('boot.js 正確解析新主題、跟隨系統與舊版主題名稱', () => {
        const bootSrc = fs.readFileSync(path.join(ROOT, 'js/core/boot.js'), 'utf8');
        const runBoot = (saved, lightMatches = false) => {
            const storage = makeStorage();
            if (saved !== null) storage.setItem('timeflow_theme', saved);
            const docEl = { classList: { add() {} }, dataset: {} };
            const ctx = vm.createContext({
                localStorage: storage,
                matchMedia: () => ({ matches: lightMatches }),
                document: { documentElement: docEl }
            });
            ctx.self = ctx;
            ctx.top = ctx;
            ctx.window = ctx;
            vm.runInContext(bootSrc, ctx);
            return docEl.dataset.theme;
        };

        assert.equal(runBoot(null), 'purple');
        assert.equal(runBoot('auto', false), 'purple');
        assert.equal(runBoot('auto', true), 'sky');
        for (const id of THEME_IDS) assert.equal(runBoot(id), id);
        for (const [legacy, expected] of LEGACY_CASES) assert.equal(runBoot(legacy), expected);
        assert.equal(runBoot('unknown-legacy'), 'purple');
    });

    test('app.js setAppTheme 與 migrate.js sanitizePrefs 支援全部新主題與舊版遷移', () => {
        const storage = makeStorage();
        const app = loadApp({
            storage,
            scripts: listScripts({ skip: ['js/core/boot.js', 'js/core/sw-register.js', 'js/core/inline-styles.js'] })
        });
        assert.deepEqual(app.errors, []);
        app.ctx.document.documentElement = { dataset: {} };

        for (const id of THEME_IDS) {
            app.ctx.setAppTheme(id);
            assert.equal(app.ctx.document.documentElement.dataset.theme, id);
            assert.equal(storage.getItem('timeflow_theme'), id);
        }

        for (const [legacy, expected] of LEGACY_CASES) {
            app.ctx.setAppTheme(legacy);
            assert.equal(app.ctx.document.documentElement.dataset.theme, expected);
            assert.equal(storage.getItem('timeflow_theme'), expected);

            const parsed = app.run(`parseMigratePayload({
                v: 1,
                exportedAt: ${Date.now()},
                appData: { deptName: '電機工程學系', entryYear: 118, semesters: {} },
                prefs: { timeflow_theme: '${legacy}' }
            })`);
            assert.equal(parsed.prefs.timeflow_theme, expected);
        }
    });

    test('schedule-export.js 讀取 --tf-export-gradient 並保留實色底與漸層背景', () => {
        const exportSrc = fs.readFileSync(path.join(ROOT, 'js/schedule/schedule-export.js'), 'utf8');
        assert.match(exportSrc, /--tf-export-gradient/);
        assert.match(exportSrc, /backgroundColor:\s*bg/);
        assert.match(exportSrc, /backgroundImage:/);
    });
});
