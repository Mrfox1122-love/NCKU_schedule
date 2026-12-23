// ============================================================
// 🗺️ TimeFlow v4.2.0 — 校園地圖 (campus-map.js)
// ------------------------------------------------------------
// 用 canvas 直接畫 2.5D 建築（不需要 three.js）：
// 建築輪廓依樓層拉高，可拖曳、縮放、旋轉，也能切成平面圖。
// 右側列出當天的課與每次換教室的路程，點一下在地圖上標出路線。
// ============================================================

(function () {
const TILT = 0.95;                      // 立體視角的俯角（弧度），平面圖是 π/2
const view = { x: 0, y: 0, scale: 1, rot: -0.35, flat: false };
const state = { day: 1, transfer: null, place: null };
let canvas = null, ctx = null, size = { w: 0, h: 0 }, frame = 0, colors = null, shapes = null, items = [], transfers = [];
let hitList = [];

const el = id => document.getElementById(id);
const pairs = flat => { const out = []; for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]); return out; };
const centroid = ring => ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);

function getShapes() {
    if (shapes) return shapes;
    const byRef = {};
    CAMPUS_BUILDINGS.forEach(b => { (byRef[b.osm] ||= []).push(b); });
    shapes = CAMPUS_MAP_DATA.buildings.map(b => {
        const ring = pairs(b.o);
        const mine = byRef[b.r] || [];
        return { ring, holes: (b.i || []).map(pairs), h: b.h, c: centroid(ring), campus: !!b.c, ids: mine.map(m => m.id), name: mine.length ? mine[0].names[0] : (b.n || '') };
    });
    // 同一棟由好幾塊組成時，只在最大那塊標名稱
    const extent = s => Math.max(...s.ring.map(p => p[0])) - Math.min(...s.ring.map(p => p[0])) + Math.max(...s.ring.map(p => p[1])) - Math.min(...s.ring.map(p => p[1]));
    shapes.sort((a, b) => extent(b) - extent(a));
    const named = new Set();
    shapes.forEach(s => { s.label = !!s.name && !named.has(s.name); named.add(s.name); });
    // 球場沒有建築外框，只留名稱點位
    CAMPUS_BUILDINGS.forEach(b => {
        if (shapes.some(s => s.ids.includes(b.id))) return;
        shapes.push({ ring: [], holes: [], h: 0, c: CAMPUS_MAP_DATA.places[b.id], campus: true, ids: [b.id], name: b.names[0], label: true });
    });
    return shapes;
}

const shapeOf = id => getShapes().find(s => s.ids.includes(id));

// ── 投影 ───────────────────────────────────────────────────

function project(x, y, z = 0) {
    const dx = x - view.x, dy = y - view.y;
    const c = Math.cos(view.rot), s = Math.sin(view.rot);
    const pitch = view.flat ? Math.PI / 2 : TILT;
    return [
        size.w / 2 + (dx * c - dy * s) * view.scale,
        size.h / 2 - (dx * s + dy * c) * view.scale * Math.sin(pitch) - z * view.scale * Math.cos(pitch)
    ];
}

/** 螢幕位移 → 地面位移 */
function unprojectDelta(px, py) {
    const rx = px / view.scale, ry = -py / view.scale / (view.flat ? 1 : Math.sin(TILT));
    const c = Math.cos(view.rot), s = Math.sin(view.rot);
    return [rx * c + ry * s, -rx * s + ry * c];
}

// ── 繪製 ───────────────────────────────────────────────────

function readColors() {
    const css = getComputedStyle(document.documentElement);
    const get = name => css.getPropertyValue(name).trim();
    const probe = document.createElement('canvas').getContext('2d');
    probe.fillStyle = get('--tf-text-primary') || '#000';
    const hex = probe.fillStyle;
    const dark = /^#/.test(hex) && parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16) > 380;
    colors = {
        accent: get('--tf-color-primary') || '#6366f1',
        late: get('--tf-status-danger'), tight: get('--tf-status-warning'), ok: get('--tf-status-success'),
        ...(dark
            ? { ground: '#1a1d2b', green: '#20342f', sport: '#2b4038', water: '#1f3a55', road: '#353a50', minor: '#292d40', rail: '#4b5068', roof: '#3a4060', wallA: '#262b42', wallB: '#2f3551', other: '#2a2e41', otherWall: '#212536', text: '#e2e8f0', halo: '#12141f' }
            : { ground: '#f1f2ee', green: '#d5e6cd', sport: '#c3dcc0', water: '#b9d8ee', road: '#ffffff', minor: '#ffffff', rail: '#a9adb8', roof: '#fbf6ea', wallA: '#cdc3ac', wallB: '#ded5c1', other: '#e4e4e2', otherWall: '#cfcfcc', text: '#1e293b', halo: '#ffffff' })
    };
}

function trace(ring, z = 0) {
    ring.forEach(([x, y], i) => {
        const p = project(x, y, z);
        if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
    });
}

function fillRing(rings, color, z) {
    ctx.beginPath();
    rings.forEach(r => { trace(r, z); ctx.closePath(); });
    ctx.fillStyle = color;
    ctx.fill('evenodd');
}

/** 朝向鏡頭的牆面；外圈是逆時針，中庭的牆朝反方向 */
function drawWalls(ring, h, sign, a, b) {
    const s = Math.sin(view.rot), c = Math.cos(view.rot);
    ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length];
        const nx = (q[1] - p[1]) * sign, ny = -(q[0] - p[0]) * sign;
        if (nx * s + ny * c >= 0) return;
        ctx.beginPath();
        trace([p, q]);
        const [x1, y1] = project(q[0], q[1], h), [x2, y2] = project(p[0], p[1], h);
        ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle = nx * c - ny * s > 0 ? a : b;
        ctx.fill(); ctx.stroke();
    });
}

function mix(hex, target, ratio) {
    const probe = c => { ctx.fillStyle = c; return ctx.fillStyle; };
    const a = probe(hex), b = probe(target);
    if (a[0] !== '#' || b[0] !== '#') return hex;
    const at = (v, i) => parseInt(v.slice(i, i + 2), 16);
    return '#' + [1, 3, 5].map(i => Math.round(at(a, i) * (1 - ratio) + at(b, i) * ratio).toString(16).padStart(2, '0')).join('');
}

/** 地圖上要標順序的地點：id → [1, 3] */
function getStops() {
    const stops = new Map();
    items.forEach((item, i) => item.places.forEach(p => {
        if (!stops.has(p.building.id)) stops.set(p.building.id, []);
        stops.get(p.building.id).push(i + 1);
    }));
    return stops;
}

function draw() {
    frame = 0;
    if (!canvas || !size.w) return;
    if (!colors) readColors();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.setLineDash([]);
    ctx.fillStyle = colors.ground;
    ctx.fillRect(0, 0, size.w, size.h);

    CAMPUS_MAP_DATA.areas.forEach(([kind, flat]) => fillRing([pairs(flat)], { g: colors.green, s: colors.sport, w: colors.water }[kind], 0));
    CAMPUS_MAP_DATA.lines.forEach(([kind, flat]) => {
        ctx.beginPath();
        trace(pairs(flat));
        ctx.lineWidth = Math.max(0.6, { r: 2, m: 6 }[kind] * view.scale);
        ctx.strokeStyle = kind === 'r' ? colors.rail : colors.road;
        ctx.stroke();
    });

    const stops = getStops();
    const depth = s => (s.c[0] - view.x) * Math.sin(view.rot) + (s.c[1] - view.y) * Math.cos(view.rot);
    const sorted = getShapes().slice().sort((a, b) => depth(b) - depth(a));
    hitList = sorted;
    ctx.lineWidth = 0.5;
    sorted.forEach(s => {
        if (!s.ring.length) return;
        const at = project(s.c[0], s.c[1]);
        if (at[0] < -150 || at[0] > size.w + 150 || at[1] < -150 || at[1] > size.h + 220) return;
        const on = s.ids.some(id => stops.has(id)) || s.ids.includes(state.place);
        const roof = on ? colors.accent : s.campus ? colors.roof : colors.other;
        const wallA = on ? mix(colors.accent, '#000000', 0.35) : s.campus ? colors.wallA : colors.otherWall;
        const wallB = on ? mix(colors.accent, '#000000', 0.22) : s.campus ? colors.wallB : colors.otherWall;
        const h = view.flat ? 0 : s.h;
        if (h) {
            s.holes.forEach(r => drawWalls(r, h, -1, wallA, wallB));
            drawWalls(s.ring, h, 1, wallA, wallB);
        }
        fillRing([s.ring, ...s.holes], roof, h);
        ctx.strokeStyle = wallA;
        ctx.stroke();
    });

    drawRoute();
    drawLabels(stops);
}

function drawRoute() {
    const t = state.transfer;
    if (!t || !t.path || t.path.length < 2) return;
    const from = shapeOf(t.place.from.building.id).c, to = shapeOf(t.place.to.building.id).c;
    [[colors.halo, 8, []], [colors[t.status], 4.5, []]].forEach(([color, width]) => {
        ctx.beginPath();
        trace([from, ...t.path, to]);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
    });
}

function drawLabels(stops) {
    const boxes = [];
    const free = b => boxes.every(o => b[0] > o[2] || b[2] < o[0] || b[1] > o[3] || b[3] < o[1]);
    const rank = s => (s.ids.includes(state.place) ? 0 : s.ids.some(id => stops.has(id)) ? 1 : s.ids.length ? 2 : 3);
    const font = getComputedStyle(document.body).fontFamily;
    getShapes().filter(s => s.label && (rank(s) < 2 || view.scale > (s.ids.length ? 0.55 : 1.3)))
        .sort((a, b) => rank(a) - rank(b))
        .forEach(s => {
            const strong = rank(s) < 2;
            const nums = s.ids.flatMap(id => stops.get(id) || []);
            const [x, y] = project(s.c[0], s.c[1], view.flat ? 0 : s.h);
            if (x < -60 || x > size.w + 60 || y < -20 || y > size.h + 20) return;
            ctx.font = `${strong ? 600 : 400} ${strong ? 13 : 11}px ${font}`;
            const text = (nums.length ? nums.join('·') + '  ' : '') + s.name;
            const w = ctx.measureText(text).width / 2 + (strong ? 7 : 3), h = strong ? 11 : 7;
            const spot = [0, -24, 24, -48, 48].slice(0, strong ? 5 : 1).map(d => [x - w, y - h + d, x + w, y + h + d]).find(free);
            if (!spot && !strong) return;
            const box = spot || [x - w, y - h, x + w, y + h];
            boxes.push(box);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const cy = (box[1] + box[3]) / 2;
            if (strong) {
                ctx.beginPath();
                ctx.roundRect(box[0], box[1], box[2] - box[0], box[3] - box[1], 6);
                ctx.fillStyle = colors.halo;
                ctx.fill();
                ctx.strokeStyle = colors.accent;
                ctx.lineWidth = 1.5;
                ctx.stroke();
            } else {
                ctx.strokeStyle = colors.halo;
                ctx.lineWidth = 3;
                ctx.strokeText(text, x, cy);
            }
            ctx.fillStyle = colors.text;
            ctx.fillText(text, x, cy);
        });
}

function redraw() {
    if (!frame) frame = requestAnimationFrame(draw);
}

// ── 視角 ───────────────────────────────────────────────────

/** 移到能看見所有指定點的位置 */
function fit(points) {
    if (!points.length || !size.w) return;
    const c = Math.cos(view.rot), s = Math.sin(view.rot), k = view.flat ? 1 : Math.sin(TILT);
    const rx = points.map(p => p[0] * c - p[1] * s), ry = points.map(p => p[0] * s + p[1] * c);
    const [x0, x1, y0, y1] = [Math.min(...rx), Math.max(...rx), Math.min(...ry), Math.max(...ry)];
    view.scale = clampScale(Math.min((size.w - 110) / Math.max(60, x1 - x0), (size.h - 130) / Math.max(60, (y1 - y0) * k)));
    view.scale = Math.min(view.scale, 1.6);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    view.x = mx * c + my * s;
    view.y = -mx * s + my * c;
    redraw();
}

const clampScale = s => Math.max(0.2, Math.min(5, s));

function clampCenter() {
    const [x0, y0, x1, y1] = CAMPUS_MAP_DATA.bounds;
    view.x = Math.max(x0, Math.min(x1, view.x));
    view.y = Math.max(y0, Math.min(y1, view.y));
}

function fitDay() {
    const t = state.transfer;
    if (t && t.path) {
        fit([shapeOf(t.place.from.building.id).c, ...t.path, shapeOf(t.place.to.building.id).c]);
        return;
    }
    const pts = [...getStops().keys()].map(id => shapeOf(id).c);
    fit(pts.length ? pts : getShapes().filter(s => s.ids.length).map(s => s.c));
}

function zoomAt(factor, px = size.w / 2, py = size.h / 2) {
    const next = clampScale(view.scale * factor);
    const before = unprojectDelta(px - size.w / 2, py - size.h / 2);
    view.scale = next;
    const after = unprojectDelta(px - size.w / 2, py - size.h / 2);
    view.x += before[0] - after[0];
    view.y += before[1] - after[1];
    clampCenter();
    redraw();
}

function pan(px, py) {
    const [dx, dy] = unprojectDelta(px, py);
    view.x -= dx;
    view.y -= dy;
    clampCenter();
    redraw();
}

const VIEW_ACTIONS = {
    in: () => zoomAt(1.35), out: () => zoomAt(1 / 1.35),
    left: () => { view.rot += Math.PI / 8; redraw(); }, right: () => { view.rot -= Math.PI / 8; redraw(); },
    fit: fitDay,
    flat: () => {
        view.flat = !view.flat;
        if (view.flat) view.rot = 0;                       // 平面圖固定北方朝上
        else view.rot = -0.35;
        syncFlatButton();
        redraw();
    }
};

function syncFlatButton() {
    const btn = document.querySelector('#campusMapModal [data-map-view="flat"]');
    if (btn) btn.textContent = view.flat ? '立體' : '平面';
}

// ── 點選建築 ───────────────────────────────────────────────

function pick(px, py) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = hitList.length - 1; i >= 0; i--) {
        const s = hitList[i];
        if (!s.name || !s.ring.length) continue;
        for (const z of view.flat ? [0] : [s.h, s.h / 2, 0]) {
            ctx.beginPath();
            trace(s.ring, z);
            ctx.closePath();
            if (ctx.isPointInPath(px, py)) return s;
        }
    }
    return null;
}

function floorLabel(f) {
    return f === null ? '樓層不明' : f < 0 ? `B${-f}` : `${f} 樓`;
}

function showPlace(shape, found = null) {
    const info = el('campusMapInfo');
    state.place = shape && shape.ids[0] || null;
    info.hidden = !shape;
    if (shape) {
        const defs = CAMPUS_BUILDINGS.filter(b => shape.ids.includes(b.id));
        const names = defs.flatMap(b => b.names).filter((n, i, a) => a.indexOf(n) === i && n !== shape.name);
        const here = getCampusCourses().flatMap(c => parseRooms(c.room).filter(r => r.building && shape.ids.includes(r.building.id)).map(r => `${c.name}（${r.room || r.raw}${r.floor === null ? '' : `，${floorLabel(r.floor)}`}）`));
        const checks = defs.map(b => b.check).filter(Boolean);
        const halls = CAMPUS_HALLS.filter(h => shape.ids.includes(h.building.id) && !(found && h.name === found.room));
        info.innerHTML = `<b>${escapeHTML(shape.name)}</b>
            ${found && found.room ? `<span class="is-found">${escapeHTML(found.room)}：${floorLabel(found.floor)}</span>` : ''}
            ${halls.length ? `<span>講堂：${escapeHTML(halls.map(h => `${h.name}（${floorLabel(h.floor)}）`).join('、'))}</span>` : ''}
            ${names.length ? `<span>也包含：${escapeHTML(names.join('、'))}</span>` : ''}
            ${here.length ? `<span>這學期：${escapeHTML([...new Set(here)].join('、'))}</span>` : ''}
            ${checks.length ? `<span class="is-check">位置待確認：${escapeHTML(checks.join('；'))}</span>` : ''}`;
    }
    redraw();
}

function searchPlace(text) {
    const q = text.trim();
    if (!q) { showPlace(null); return; }
    let hit = parseRooms(q)[0];
    if (!hit || !hit.building) {                            // 只打一部分也找得到，例如「格致廳」
        const hall = CAMPUS_HALLS.find(h => h.name.includes(q));
        if (hall) hit = { building: hall.building, room: hall.name, floor: hall.floor };
    }
    const shape = hit && hit.building ? shapeOf(hit.building.id)
        : getShapes().filter(s => s.name).find(s => s.name.includes(q) || CAMPUS_BUILDINGS.some(b => s.ids.includes(b.id) && b.names.some(n => n.includes(q))));
    if (!shape) return;
    showPlace(shape, hit && hit.building ? hit : null);
    fit([shape.c]);
}

// ── 右側清單 ───────────────────────────────────────────────

const clock = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function selectDay(day) {
    state.day = day;
    state.transfer = null;
    state.place = null;
    const courses = getCampusCourses();
    transfers = getDayTransfers(courses, day);
    items = getClassesOnDay(courses, day).map(item => ({ ...item, places: placesOf(item) }));
    const first = transfers.find(t => t.status === 'late') || transfers.find(t => t.status === 'tight') || transfers.find(t => t.path && t.path.length);
    state.transfer = first && first.path && first.path.length ? first : null;
    el('campusMapInfo').hidden = true;
    renderPanel();
    fitDay();
}

/** 這堂課的教室；有換教室資料時用同一間，和路線一致 */
function placesOf(item) {
    const t = transfers.find(x => x.place && (x.from.slot === item.slot || x.to.slot === item.slot));
    if (t) return [t.from.slot === item.slot ? t.place.from : t.place.to];
    const rooms = parseRooms(item.course.room);
    const list = rooms.length === item.course.slots.length ? [rooms[item.course.slots.indexOf(item.slot)]] : rooms;
    return list.filter(r => r.building);
}

function renderPanel() {
    const courses = getCampusCourses();
    const days = [1, 2, 3, 4, 5, 6, 7].filter(d => d <= 5 || getClassesOnDay(courses, d).length);
    el('campusMapDays').innerHTML = days.map(d => {
        const bad = getDayTransfers(courses, d).some(t => t.status === 'late' || t.status === 'tight');
        return `<button type="button" data-map-day="${d}" aria-pressed="${d === state.day}"${bad ? ` class="has-rush" aria-label="週${dayNames[d]}，有趕課提醒"` : ''}>週${dayNames[d]}</button>`;
    }).join('');
    const label = { late: '來不及', tight: '有點趕', ok: '來得及', unknown: '不明' };
    el('campusMapList').innerHTML = items.length ? items.map((item, i) => {
        const place = item.places[0];
        const next = transfers.map((t, n) => ({ t, n })).filter(x => x.t.from.course === item.course && x.t.from.start === item.start);
        return `<li class="tf-map-class">
                <span class="tf-map-num">${i + 1}</span>
                <span><b>${escapeHTML(item.course.name)}</b><small>${clock(item.start)}–${clock(item.end)}　${escapeHTML(place ? place.raw : item.course.room || '未填教室')}${place && place.floor !== null ? `（${floorLabel(place.floor)}）` : ''}</small></span>
            </li>${next.map(({ t, n }) => `<li><button type="button" class="tf-map-leg is-${t.status}" data-map-leg="${n}" aria-pressed="${t === state.transfer}"${t.path && t.path.length ? '' : ' disabled'}>
                <b>${label[t.status]}</b> <span>${escapeHTML(transferText(t))}${t.meters ? `，${t.meters} 公尺` : ''}</span></button></li>`).join('')}`;
    }).join('') : '<li class="tf-map-empty">這天沒有課。</li>';
}

// ── 事件 ───────────────────────────────────────────────────

function resize() {
    const box = canvas.parentElement.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const first = !size.w;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    size = { w: box.width, h: box.height };
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    if (first) fitDay(); else { cancelAnimationFrame(frame); draw(); }
}

function setup() {
    canvas = el('campusMapCanvas');
    ctx = canvas.getContext('2d');
    new ResizeObserver(resize).observe(canvas.parentElement);
    el('campusMapNames').innerHTML = [...CAMPUS_BUILDINGS.flatMap(b => b.names), ...CAMPUS_HALLS.map(h => h.name)].map(n => `<option value="${escapeHTML(n)}"></option>`).join('');
    el('campusMapSearch').addEventListener('change', e => searchPlace(e.target.value));
    el('campusMapModal').addEventListener('click', e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.dataset.mapView) VIEW_ACTIONS[btn.dataset.mapView]();
        else if (btn.dataset.mapDay) {
            selectDay(Number(btn.dataset.mapDay));
            const now = document.querySelector(`#campusMapDays [data-map-day="${state.day}"]`);
            if (now) now.focus({ preventScroll: true });
        } else if (btn.dataset.mapLeg) {
            state.transfer = transfers[Number(btn.dataset.mapLeg)];
            document.querySelectorAll('#campusMapList [data-map-leg]').forEach(b => b.setAttribute('aria-pressed', b === btn));
            fitDay();
        }
    });

    const pointers = new Map();
    let moved = 0;
    const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', e => {
        canvas.setPointerCapture(e.pointerId);
        if (!pointers.size) moved = 0;
        pointers.set(e.pointerId, at(e));
    });
    canvas.addEventListener('pointermove', e => {
        const old = pointers.get(e.pointerId);
        if (!old) return;
        const p = at(e);
        if (pointers.size === 1) {
            pan(p[0] - old[0], p[1] - old[1]);
        } else if (pointers.size === 2) {
            const other = [...pointers].find(([id]) => id !== e.pointerId)[1];
            const len = q => Math.max(10, Math.hypot(q[0] - other[0], q[1] - other[1]));
            zoomAt(len(p) / len(old), (p[0] + other[0]) / 2, (p[1] + other[1]) / 2);
        }
        moved += Math.hypot(p[0] - old[0], p[1] - old[1]);
        pointers.set(e.pointerId, p);
    });
    const release = e => {
        const p = pointers.get(e.pointerId);
        pointers.delete(e.pointerId);
        if (p && e.type === 'pointerup' && moved < 6 && !pointers.size) showPlace(pick(p[0], p[1]));
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        zoomAt(Math.exp(-e.deltaY * 0.0015), ...at(e));
    }, { passive: false });
    canvas.addEventListener('keydown', e => {
        const move = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
        if (move) pan(...move);
        else if (e.key === '+' || e.key === '=') zoomAt(1.25);
        else if (e.key === '-') zoomAt(0.8);
        else return;
        e.preventDefault();
    });
}

function openCampusMap(day) {
    colors = null;                                          // 主題可能換過
    ModalManager.open('campusMapModal');
    if (!canvas) setup();
    const courses = getCampusCourses();
    const today = new Date().getDay() || 7;
    const has = d => getClassesOnDay(courses, d).length > 0;
    size.w = 0;
    el('campusMapSearch').value = '';
    selectDay(Number(day) || (has(today) ? today : [1, 2, 3, 4, 5, 6, 7].find(has) || 1));
    resize();
}

function closeCampusMap(e) {
    if (e && e.target && e.target !== e.currentTarget && !e.target.classList.contains('modal-close-btn')) return;
    ModalManager.close('campusMapModal');
}

// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('campusMap', { openCampusMap, closeCampusMap });
})();
