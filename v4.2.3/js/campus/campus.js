// ============================================================
// 🚶 TimeFlow v4.2.3 — 連堂趕課判斷 (campus.js)
// ------------------------------------------------------------
// 1. 教室文字 → 系館與樓層（對照表在 campus-buildings.js）
// 2. 兩棟系館之間的步行路線（路網在 campus-map-data.js）
// 3. 找出下課時間不夠走到下一間教室的連堂課
// 時間都是估計值，只提醒、不阻擋排課。
// ============================================================

(function () {
const WALK_SPEED = 75;        // 公尺／分
const BIKE_SPEED = 200;
const LEAVE_MINUTES = 1;      // 走出教室大樓
const PARK_MINUTES = 2;       // 牽車與停車
const FLOOR_MINUTES = 0.4;    // 每層樓梯
const FLOOR_MAX = 3;          // 高樓改搭電梯，單邊最多算 3 分
const MAX_GAP = 30;           // 空檔超過 30 分（例如午休）不算連堂

const buildingById = new Map(CAMPUS_BUILDINGS.map(b => [b.id, b]));
// 名稱長的先比，「生科院大樓南側」才不會先對到「生科院大樓」
const nameIndex = CAMPUS_BUILDINGS.flatMap(b => b.names.map(name => ({ name, b })))
    .sort((x, y) => y.name.length - x.name.length);

// 課程資料寫成別棟的教室：「土木系館 47158」實際在土木暨環工系館
const movedRooms = new Map(CAMPUS_BUILDINGS.flatMap(b => (b.rooms || []).flatMap(raw => [[raw, b], [raw.split(' ').pop(), b]])));

/** 統一異體字與常見的錯字 */
const tidy = text => text.replace(/鳯/g, '鳳').replace(/訊慧/g, '迅慧');
// 有名字的講堂與廳：不寫系館也認得（「繁城講堂」「成杏廳」）
const CAMPUS_HALLS = CAMPUS_BUILDINGS.flatMap(b => Object.keys(b.floors || {})
    .filter(room => /(講堂|廳)$/.test(room)).map(room => ({ name: tidy(room), building: b, floor: b.floors[room] })));

/** 教室編號 → 樓層；判斷不出來回傳 null（1＝一樓，-1＝地下一樓） */
function floorOfRoom(building, room) {
    const known = building.floors && Object.prototype.hasOwnProperty.call(building.floors, room) ? building.floors[room] : null;
    if (known !== null) return known;                       // null＝還沒校對，照規則判斷
    const hall = CAMPUS_HALLS.find(h => h.building === building && h.name === tidy(room));
    if (hall) return hall.floor;
    const text = room.normalize('NFKC').toUpperCase();
    let m = /(B?)(\d{1,2})\s*(?:F|樓)/.exec(text);
    if (m) return m[1] ? -Number(m[2]) : Number(m[2]);
    m = /^([一二三四五六七八九十])樓/.exec(text);
    if (m) return '一二三四五六七八九十'.indexOf(m[1]) + 1;
    // 五碼教室第三碼是樓層：92171、俊銘講堂91104；X＝B1、Y＝B2，A／B／C＝10／11／12 樓；892S1 也算
    m = /(?:^|\D)\d{2}([1-9XYABC])\d{2}[A-Z]?(?!\d)/.exec(text) || /^\d{2}([1-9])S\d$/.exec(text);
    if (m) return m[1] === 'X' ? -1 : m[1] === 'Y' ? -2 : 'ABC'.includes(m[1]) ? 10 + 'ABC'.indexOf(m[1]) : Number(m[1]);
    if (building.id === 'health' && (m = /^T1(B|\d)/.exec(text))) return m[1] === 'B' ? -1 : Number(m[1]);   // T14214、T1B003
    if (building.id === 'weinong' && (m = /^7([1-9])\d{2}$/.exec(text))) return Number(m[1]);               // 7208
    if (building.id === 'clinic' && (m = /^0?([1-9])\d{3}$/.exec(text))) return Number(m[1]);               // 7027、08077
    if (building.id === 'med' && (m = /^(\d{2})\d{2}$/.exec(text))) return Number(m[1]);                    // 0824、1124
    if (/^B0\d$/.test(text)) return -1;                       // 物治系館 B02
    m = /(?:^|\D)([1-9])\d{2}[A-Z]?$/.exec(text);           // 602、303D、物治104、A424
    if (m) return Number(m[1]);
    return null;
}

/** 「電機系館 92171、機械系館 91204」→ 每間教室的系館與樓層；認不出來的 building 為 null */
function parseRooms(text) {
    return String(text || '').split(/[、\n;；]/).map(s => s.trim()).filter(Boolean).map(raw => {
        const hit = nameIndex.find(n => raw.startsWith(n.name));
        const moved = movedRooms.get(raw);
        let building = moved || (hit ? hit.b : null);
        const room = hit ? raw.slice(hit.name.length).trim() : raw;
        if (!building) {
            const hall = CAMPUS_HALLS.find(h => tidy(raw).includes(h.name));
            if (hall) return { raw, building: hall.building, room: hall.name, floor: hall.floor };
            const code = /^(\d{2})\d{2}[A-Z]?$/i.exec(raw) || /(?:^|\D)(\d{2})[\dA-CXY]\d{2}[A-Z]?$/i.exec(raw);   // 4201、92171、電機 92171
            building = code ? CAMPUS_BUILDINGS.find(b => b.code === code[1]) || null : null;
        }
        return { raw, building, room, floor: building ? floorOfRoom(building, room) : null };
    });
}

/** 某個時段的教室。教室數和時段數相同時依序對應，否則回傳全部可能的教室 */
function placesForSlot(course, slot) {
    const rooms = parseRooms(course.room);
    const slots = course.slots || [];
    const picked = rooms.length > 1 && rooms.length === slots.length ? [rooms[slots.indexOf(slot)]] : rooms;
    return picked.filter(r => r && r.building);
}

// ── 步行路線 ───────────────────────────────────────────────

let graph = null;
const routeCache = new Map();

function getGraph() {
    if (graph) return graph;
    graph = [];
    CAMPUS_MAP_DATA.edges.forEach(([a, b, length, pts], i) => {
        (graph[a] ||= []).push({ to: b, length, edge: i, reverse: false });
        (graph[b] ||= []).push({ to: a, length, edge: i, reverse: true });
    });
    return graph;
}

/** 兩棟系館間的最短步行路線 { meters, path:[[x,y],…] }；沒有路線回傳 null */
function findCampusRoute(fromId, toId) {
    if (fromId === toId) return { meters: 0, path: [] };
    const key = `${fromId}>${toId}`;
    if (routeCache.has(key)) return routeCache.get(key);
    const g = getGraph();
    const start = CAMPUS_MAP_DATA.nodes[fromId], goal = CAMPUS_MAP_DATA.nodes[toId];
    if (start === undefined || goal === undefined) return null;
    const ends = new Set(Object.values(CAMPUS_MAP_DATA.nodes));
    const dist = { [start]: 0 }, prev = {}, open = new Set([start]);
    while (open.size) {
        let u = null;
        open.forEach(n => { if (u === null || dist[n] < dist[u]) u = n; });
        open.delete(u);
        if (u === goal) break;
        if (u !== start && ends.has(u)) continue;           // 不穿過別棟系館
        (g[u] || []).forEach(e => {
            const d = dist[u] + e.length;
            if (dist[e.to] === undefined || d < dist[e.to]) { dist[e.to] = d; prev[e.to] = { from: u, e }; open.add(e.to); }
        });
    }
    let route = null;
    if (dist[goal] !== undefined) {
        const parts = [];
        for (let n = goal; n !== start; n = prev[n].from) {
            const { e } = prev[n];
            const flat = CAMPUS_MAP_DATA.edges[e.edge][3], pts = [];
            for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
            parts.unshift(e.reverse ? pts.reverse() : pts);
        }
        route = { meters: dist[goal], path: parts.flat() };
    }
    routeCache.set(key, route);
    return route;
}

/** 從一間教室到另一間的估計時間 */
function estimateWalk(from, to) {
    const route = findCampusRoute(from.building.id, to.building.id);
    if (!route) return null;
    const same = from.building.id === to.building.id;
    const level = f => (f === null ? 1 : f < 0 ? f + 1 : f);    // B1 → 0，樓層差才算得對
    const stairs = n => Math.min(FLOOR_MAX, Math.abs(n) * FLOOR_MINUTES);
    const climb = same ? stairs(level(from.floor) - level(to.floor)) : stairs(level(from.floor) - 1) + stairs(level(to.floor) - 1);
    const round = m => Math.max(1, Math.ceil(m));
    return {
        meters: route.meters, path: route.path,
        walk: round(route.meters / WALK_SPEED + (same ? 0 : LEAVE_MINUTES) + climb),
        bike: same ? null : round(route.meters / BIKE_SPEED + PARK_MINUTES + LEAVE_MINUTES + climb),
        floorUnknown: from.floor === null || to.floor === null
    };
}

/**
 * 一天的連堂：[{ from, to, gap, place:{from,to}, walk, bike, meters, path, status }]
 * status：ok 來得及／tight 有點趕／late 走路來不及／unknown 教室認不出來
 */
function getDayTransfers(courses, day) {
    const items = getClassesOnDay(courses, day);
    const out = [];
    items.forEach(a => items.forEach(b => {
        const gap = b.start - a.end;
        if (a === b || a.course === b.course || gap < 0 || gap > MAX_GAP) return;
        const fa = a.course.frequency, fb = b.course.frequency;
        if ((fa === 'odd' && fb === 'even') || (fa === 'even' && fb === 'odd')) return;
        const base = { day, from: a, to: b, gap };
        // 教室不只一間又分不出是哪間時，取最近的組合，避免誤報
        const best = placesForSlot(a.course, a.slot)
            .flatMap(p => placesForSlot(b.course, b.slot).map(q => ({ place: { from: p, to: q }, ...estimateWalk(p, q) })))
            .filter(x => x.walk).sort((x, y) => x.walk - y.walk)[0];
        if (!best) { out.push({ ...base, status: 'unknown' }); return; }
        out.push({ ...base, ...best, status: best.walk > gap ? 'late' : best.walk > gap * 0.8 ? 'tight' : 'ok' });
    }));
    return out;
}

/** 整週需要提醒的連堂，走路來不及的排前面 */
function getRushTransfers(courses) {
    return [1, 2, 3, 4, 5, 6, 7].flatMap(d => getDayTransfers(courses, d))
        .filter(t => t.status === 'late' || t.status === 'tight')
        .sort((a, b) => (a.status === b.status ? 0 : a.status === 'late' ? -1 : 1));
}

/** 提醒文字，例如「走路約 13 分，下課只有 10 分，騎車約 8 分」 */
function transferText(t) {
    if (t.status === 'unknown') return '教室位置不明，無法估計';
    const place = t.place.from.building === t.place.to.building ? '同一棟，' : '';
    const text = `${place}走路約 ${t.walk} 分，下課 ${t.gap} 分`;
    if (t.status !== 'late') return text;
    return text + (t.bike === null ? '' : t.bike <= t.gap ? `；騎車約 ${t.bike} 分` : `；騎車約 ${t.bike} 分也來不及`);
}

/** 規劃頁要檢查的課：修讀中的正式課程 */
function getCampusCourses(sem = appData.currentSemester) {
    return ((appData.semesters && appData.semesters[sem]) || []).filter(c => !c.status || c.status === '修讀中');
}

function renderRushNotice() {
    const box = document.getElementById('campusRushNotice');
    if (!box) return;
    const list = getRushTransfers(getCampusCourses());
    // 使用者關掉後不再顯示，直到連堂的課、教室或步行時間有變動
    const key = `rush|${appData.currentSemester}|${JSON.stringify(list.map(t => [t.day, t.from.course.name, t.to.course.name, t.walk, t.gap]))}`;
    box.hidden = !list.length || TimeFlowNotify.isDismissed(key);
    if (box.hidden) return;
    const t = list[0];
    const late = list.some(x => x.status === 'late');
    box.classList.toggle('is-late', late);
    box.innerHTML = `
        <button type="button" class="tf-rush-open" data-day="${t.day}" data-onclick="openCampusMap(this.dataset.day)">
        <span class="tf-countdown-main">${Icons.get('location', { size: 14 })} <span>連堂換教室${late ? '可能來不及' : '有點趕'}：<b>週${dayNames[t.day]} ${escapeHTML(t.from.course.name)} → ${escapeHTML(t.to.course.name)}</b></span></span>
        <span class="tf-countdown-detail">${escapeHTML(transferText(t))}${list.length > 1 ? `，另有 ${list.length - 1} 處` : ''}</span>
        <span class="tf-countdown-link">看地圖 ›</span></button>`;
    box.appendChild(TimeFlowNotify.createCloseButton(() => {
        TimeFlowNotify.dismiss(key);
        box.hidden = true;
    }));
}

document.addEventListener('DOMContentLoaded', () => {
    TimeFlowStore.on('change', renderRushNotice);
    setTimeout(renderRushNotice, 0);
});

// ── 對外公開（其他模組、HTML data-action、測試使用）；其餘名稱只在本模組內可見 ──
TimeFlow.expose('campus', {
    CAMPUS_HALLS, parseRooms, findCampusRoute, getDayTransfers, getRushTransfers, transferText, getCampusCourses, renderRushNotice
});
})();
