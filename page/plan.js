// 사무실을 위에서 내려다본 도면. 벽 없이 프로젝트마다 책상을 모아 둔다. 자리를 셈하는 arrange는 화면을 만지지 않아 따로 시험한다
import { WORD, fill, h, time } from './dom.js';

const WALL = 3, EDGE = 6, WIDE = 860; // 바깥벽 두께의 반, 벽 안쪽이 시작되는 자리, 넓은 창이 시작되는 너비
const ROOMY = { dw: 70, dh: 42, gap: 3, aisle: 4, chair: 12, sign: 23, lead: 54, me: 118, least: 84 }; // 팀이 하나일 때
const SNUG = { dw: 66, dh: 38, gap: 3, aisle: 4, chair: 10, sign: 20, lead: 52, me: 84, least: 78 };
const CROWD = { dh: 38, row: 38, gap: 3, aisle: 4, chair: 10, sign: 20, lead: 50, pad: 10, foot: 5, gut: 8, rug: 232, least: 84, small: 52, large: 120 }; // 팀이 여럿일 때. small과 large는 책상의 너비, gut은 바닥 사이, row는 함께 쓰는 세션과 창가의 책상 높이
const TINY = { row: 30, gap: 2, aisle: 2, chair: 7, sign: 17, lead: 43, pad: 6, foot: 2, gut: 5, rug: 220, least: 58, small: 38, large: 64 }; // 이름 세 글자가 들어가는 가장 좁은 책상은 38이다
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0), most = (list, f) => Math.max(0, ...list.map(f)), times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const lit = (r) => r.who.some((p) => p.state === 'work' || p.state === 'wait'), led = (who) => (who[0]?.lead ? 1 : 0);
const put = (s, block, x, y, room) => { for (const d of block.desks) s.desks.push({ ...d, x: d.x + x, y: d.y + y, room }); };
const rug = (s, r, x, y, w, h) => s.rugs.push({ x, y, w, h, on: r.asks ? 'ask' : lit(r) ? 'lit' : '' });

/** 맞붙은 책상: 이끄는 사람이 머리에 앉고 나머지는 두 줄로 마주 본다. slots는 한 줄에 놓는 책상의 자리다 */
function island(who, S, slots) {
  const others = who.slice(led(who)), rows = Math.ceil(others.length / slots.length), desks = []; let y = 0;
  for (let r = 0; r < rows; r++) {
    const up = r % 2 === 0 && r + 1 < rows; // 윗줄은 의자가 위에, 아랫줄은 아래에 있다
    if (up || !r) y += S.chair; // 한 줄뿐이어도 옆 팀의 첫 줄과 높이를 맞춘다
    others.slice(r * slots.length, (r + 1) * slots.length).forEach((p, i) => desks.push({ p, ...slots[i], y, h: S.dh, face: up ? 'up' : 'down' }));
    y += S.dh + (up ? S.gap : S.chair + (r + 1 < rows ? S.aisle : 0));
  }
  if (led(who)) desks.unshift({ p: who[0], x: S.chair + (S.inset ?? 0), y: S.chair, w: S.lead, h: rows > 1 ? S.dh * 2 + S.gap : S.dh, face: 'left' });
  return { desks, w: slots.at(-1).x + slots.at(-1).w, h: Math.max(y, S.dh + S.chair) };
}
/** 팀이 하나일 때 한 줄에 놓는 책상의 자리 */
function row(who, S, room) {
  const dx = led(who) && S.chair + S.lead + S.gap, step = S.dw + S.gap;
  return times(Math.max(1, Math.min(Math.ceil((who.length - led(who)) / 2), Math.floor((room - dx + S.gap) / step))), (i) => ({ x: dx + i * step, w: S.dw }));
}
/** 창가: 혼자 맡은 프로젝트가 한 자리씩 앉는다. 위의 바닥마다 같은 수로 나눠 양 끝이 바닥과 맞는다. 이름이 들어가지 않으면 줄을 늘린다 */
function bench(s, seats, y, S, { x, w, per = 1 }) {
  const high = S.row ?? S.dh, unit = w + S.gap, k = Math.min(Math.max(1, Math.floor(unit / (S.least + S.gap))), Math.max(1, Math.ceil(seats.length / per), Math.ceil(unit / (180 + S.gap)))), n = k * per, rows = Math.ceil(seats.length / n), edge = (i) => Math.round((i * unit) / k);
  seats.forEach((d, i) => { const at = d.me ? rows * n - 1 : i, j = at % k; s.desks.push({ ...d, x: x(Math.floor((at % n) / k)) + edge(j), y: y + Math.floor(at / n) * (high + S.chair + 4) + S.chair, w: edge(j + 1) - edge(j) - S.gap, h: high, face: 'up' }); });
  return rows * (high + S.chair + 4);
}
/** 고르게 나눈 줄: 저마다 너비에 들어가는 가장 적은 줄 수 */
function split(list, W, need, least = 1) {
  for (let n = least; n <= list.length; n++) {
    const out = []; let at = 0;
    for (let i = 0; i < n; i++) { const k = Math.ceil((list.length - at) / (n - i)); out.push(list.slice(at, at + k)); at += k; }
    if (out.every((l) => sum(l, need) <= W)) return out.filter((l) => l.length);
  }
  return list.map((r) => [r]);
}
const scene = (W, kind) => ({ w: W, kind, rugs: [], signs: [], desks: [], lines: [] });
const alone = (few) => few.flatMap((r) => (r.who.length ? r.who : [null]).map((p) => ({ p, room: r, own: true })));

/** 이름표를 위에 단 한 묶음: 함께 쓰는 세션 */
function group(s, g, x, y, S, w) {
  const dw = Math.min(S.dw, (w - (g.who.length - 1) * S.gap) / g.who.length), wide = g.who.length * (dw + S.gap) - S.gap;
  rug(s, g, x - 7, y - 4, wide + 14, S.sign + S.dh + S.chair + 4); s.signs.push({ x, y, w: wide, room: g });
  g.who.forEach((p, i) => s.desks.push({ p, room: g, x: x + i * (dw + S.gap), y: y + S.sign - 4, w: dw, h: S.dh, face: 'down' }));
  return wide;
}
function mine(s, me, x, y, w, h, S) {
  const dw = Math.min(w - 16, S.me);
  s.signs.push({ x: x + 11, y: y + 5, w: w - 14, me: true }); s.desks.push({ me, x: x + (w - dw) / 2, y: y + S.sign + (h - S.sign - S.dh - S.chair - 2) / 2, w: dw, h: S.dh, face: 'down' });
}
/** 팀이 하나일 때. 넓으면 팀, 함께 쓰는 세션, 내 자리가 나란하고 좁으면 위에서 아래로 놓인다. 들어가지 않으면 null */
function one(W, { big: [team], few, shared, me }) {
  const wide = W >= WIDE, S = wide ? ROOMY : W < 480 ? { ...SNUG, dw: 62 } : SNUG, s = scene(W, wide ? 'wide' : ''), X = WALL, R = W - WALL, unit = S.sign + S.dh + S.chair, size = (g) => g.who.length * (S.dw + S.gap) - S.gap; let y = WALL;
  if (wide) {
    const block = island(team.who, S, row(team.who, S, 9999)), fw = block.w + 28, ow = most(shared, size), top = Math.max(S.sign + block.h + 12, unit * shared.length + 8 * (shared.length - 1)), x = X + 10 + fw + 24;
    if (fw + ow + 60 + S.me > R - X) return null;
    rug(s, team, X + 10, y + 10, fw, top); s.signs.push({ x: X + 23, y: y + 15, w: fw - 28, room: team }); put(s, block, X + 22, y + 11 + S.sign, team);
    s.lines.push({ x: x - 11, y: y + 10, h: top }); shared.forEach((g, i) => group(s, g, x + 12, y + 14 + i * (unit + 8), S, ow));
    mine(s, me, x + 28 + ow, y + 6, R - x - 36 - ow, top, S);
    y += top + 22; y += bench(s, alone(few), y, S, { x: () => X + 14, w: R - X - 28 }) + 4;
  } else {
    const block = island(team.who, S, row(team.who, S, R - X - 26)), high = S.sign + block.h + 6, mw = S.me + 16, cw = R - X - mw, beside = W >= 480 && sum(shared, size) * 0.88 + 18 * (shared.length - 1) + 28 <= cw, tall = beside ? unit + 4 : unit * shared.length + 8 * (shared.length - 1) + 4;
    if (!beside && most(shared, (g) => g.who.length) * (52 + S.gap) > cw - 26) return null;
    rug(s, team, X + 7, y + 7, R - X - 14, high); s.signs.push({ x: X + 15, y: y + 11, w: R - X - 32, room: team }); put(s, block, X + (R - X - block.w) / 2 - 2, y + 8 + S.sign, team); y += high + 15;
    const seats = alone(few), w = R - X - 24, rows = split(seats, w + S.gap, () => S.least + S.gap, 2), dw = Math.min(160, (w - (most(rows, (l) => l.length) - 1) * S.gap) / Math.max(1, most(rows, (l) => l.length)));
    rows.forEach((l, i) => { const up = i % 2 === 0; if (up) y += S.chair; l.forEach((d, j) => s.desks.push({ ...d, x: X + 12 + j * (dw + S.gap), y, w: dw, h: S.dh, face: up ? 'up' : 'down' })); y += S.dh + (up && rows[i + 1] ? S.gap : up ? 8 : S.chair + 8); });
    s.lines.push({ x: X, y: y + 2, w: R - X - 60 }); y += 14;
    if (beside) { const inner = cw - 28, full = sum(shared, size), k = Math.min(1, (inner - 18 * (shared.length - 1)) / full), space = Math.min(30, (inner - full * k) / Math.max(1, shared.length - 1)); let at = X + 14; for (const g of shared) at += group(s, g, at, y, S, size(g) * k) + space; }
    else shared.forEach((g, i) => group(s, g, X + 13, y + i * (unit + 8), S, cw - 26));
    mine(s, me, R - mw, y - 6, mw, unit + 6, S); y += tall;
  }
  s.h = y + WALL; return s;
}

/** 팀이 여럿일 때의 칸. 바닥의 너비와 책상의 자리가 어느 팀이나 같아 위아래와 양옆의 줄이 맞는다. need는 한 줄에 놓고 싶은 책상의 수 */
function grid(W, S, per, need) {
  const room = W - EDGE * 2 - S.gut, w = Math.floor(room / per) - S.gut, unit = w + S.gut, left = EDGE + S.gut + Math.floor((room - per * unit) / 2), free = w - S.pad * 2 - S.chair - S.lead;
  const cols = Math.max(1, Math.min(need, Math.floor(free / (S.small + S.gap)))), dw = Math.min(S.large, Math.floor(free / cols) - S.gap), over = free - cols * (dw + S.gap), lead = S.lead + Math.min(over, Math.max(cols, dw - S.lead)), inset = S.pad + Math.floor((over - lead + S.lead) / 2); // 남는 너비는 이끄는 사람의 책상에, 그래도 남으면 양옆에
  /** 바닥 n개에 걸친 책상의 자리. 이끄는 사람의 자리도 한 칸이다 */
  const slots = (n) => times(n * (cols + 1), (i) => { const k = i % (cols + 1), x = Math.floor(i / (cols + 1)) * unit + inset + S.chair; return k ? { x: x + lead + S.gap + (k - 1) * (dw + S.gap), w: dw } : { x, w: lead }; });
  return { w, unit, per, slots, x: (i) => left + i * unit, S: { ...S, lead, inset } };
}
/** 함께 쓰는 세션: 바닥 n개의 너비에 나란히 놓고, 넘치면 줄을 바꾼다. 남는 바닥은 사람이 많은 쪽이 쓴다. 이름표가 이끄는 사람의 자리에 선다 */
function shelves(groups, n, { slots, S }) {
  return times(Math.ceil(groups.length / n), (i) => groups.slice(i * n, (i + 1) * n)).map((l) => {
    const more = [...l].sort((a, b) => b.who.length - a.who.length).slice(0, n % l.length), list = l.map((g) => { const span = Math.floor(n / l.length) + (more.includes(g) ? 1 : 0); return { g, span, slots: slots(span).slice(1) }; }), rows = most(list, (x) => Math.ceil(x.g.who.length / x.slots.length)), desks = rows * (S.row + S.chair + 2) - 2;
    return { list, desks, h: desks + 3 + S.foot };
  });
}
function shelf(s, rows, first, y, h, { x, unit, S }) {
  const more = (h - sum(rows, (r) => r.h + S.gut) + S.gut) / rows.length;
  for (const { list, desks, h: low } of rows) {
    const high = low + more, top = y + 3 + Math.floor(more / 2); let i = first;
    for (const { g, span, slots } of list) {
      rug(s, g, x(i), y, span * unit - S.gut, high); s.signs.push({ x: x(i) + S.inset, y: top + (S.row - 28) / 2, w: slots[0].x - S.inset - 4, room: g, side: true });
      g.who.forEach((p, k) => { const d = slots[k % slots.length]; s.desks.push({ p, room: g, x: x(i) + d.x, y: top + Math.floor(k / slots.length) * (S.row + S.chair + 2), w: d.w, h: S.row, face: 'down' }); }); i += span;
    }
    y += high + S.gut;
  }
}
/** 한 줄에 팀 per개. 마지막 줄에 빈칸이 있으면 함께 쓰는 세션이 거기 들어간다 */
function lay(W, { big, few, shared, me }, size, per) {
  const s = scene(W, W >= WIDE ? 'wide tight' : 'tight'), G = grid(W, size, per, Math.max(1, big.length ? most(big, (r) => Math.ceil((r.who.length - led(r.who)) / 2)) : most(shared, (g) => g.who.length))), { S, slots, x, w } = G; let y = EDGE + S.gut;
  const lines = Math.ceil(big.length / per), free = lines * per - big.length, rows = shelves(shared, free || per, G), low = sum(rows, (r) => r.h + S.gut) - S.gut;
  for (let i = 0; i < lines; i++) {
    const l = big.slice(i * per, (i + 1) * per).map((r) => ({ r, block: island(r.who, S, slots(1).slice(led(r.who))) })), beside = free > 0 && rows.length > 0 && i === lines - 1, high = Math.max(S.sign + most(l, (c) => c.block.h) + S.foot, beside ? low : 0);
    l.forEach(({ r, block }, j) => { rug(s, r, x(j), y, w, high); s.signs.push({ x: x(j) + S.inset, y: y + 3, w: w - S.inset - S.pad, room: r }); put(s, block, x(j), y + S.sign, r); });
    if (beside) shelf(s, rows, l.length, y, high, G); y += high + S.gut;
  }
  if (!free && rows.length) { shelf(s, rows, 0, y, low, G); y += low + S.gut; }
  s.h = y + bench(s, [...alone(few), { me }], y - 2, S, G) + EDGE; return s;
}
/** 한 줄에 몇 팀을 놓을지 고른다. 가장 낮은 것보다 조금만 높으면 책상이 넓은 쪽으로 */
function crowd(W, data, S) {
  const all = times(Math.max(1, Math.min(data.big.length + (data.shared.length ? 1 : 0), Math.floor((W - EDGE * 2 - S.gut) / (S.rug + S.gut)))), (i) => lay(W, data, S, i + 1)), low = Math.min(...all.map((s) => s.h));
  return all.find((s) => s.h <= low * 1.15);
}
/** 책상과 이름표의 자리. big은 팀, few는 혼자 맡은 프로젝트, shared는 함께 쓰는 세션, room은 좁은 창에서 도면이 쓸 수 있는 높이 */
export function arrange(W, data, room = 0) {
  const single = data.big.length === 1 && data.shared.length ? one(W, data) : null;
  if (single) return single;
  if (W >= WIDE) return crowd(W, data, CROWD);
  for (let dh = 30; dh >= 20; dh--) { const s = crowd(W, data, { ...TINY, dh }); if (s.h <= room) return s; } // 한 창에 다 들어가는 가장 큰 책상
  return crowd(W, data, { ...TINY, dh: 28 });
}

/** 바깥벽과 창문, 바닥 */
function floor(s) {
  const NS = 'http://www.w3.org/2000/svg', el = document.createElementNS(NS, 'svg'), add = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); el.append(e); };
  const rect = (r, cls, more) => add('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: cls, ...more }), all = { x: WALL, y: WALL, w: s.w - WALL * 2, h: s.h - WALL * 2 }, n = Math.max(2, Math.round(all.w / 170));
  for (const [k, v] of Object.entries({ width: s.w, height: s.h, 'aria-hidden': 'true' })) el.setAttribute(k, v);
  rect(all, 'hall'); for (const r of s.rugs) rect(r, `rug ${r.on}`, { rx: 3 }); rect(all, 'wall');
  for (const y of [WALL, s.h - WALL]) for (let i = 0; i < n; i++) { const x = Math.round(all.x + (all.w * (i + 0.5)) / n - 48); rect({ x, y: y - 3, w: 96, h: 6 }, 'glass'); add('path', { d: `M${x} ${y}h96`, class: 'sash' }); }
  for (const l of s.lines) add('path', { d: `M${l.x} ${l.y}${l.h ? `v${l.h}` : `h${l.w}`}`, class: 'screen' });
  return el;
}
const place = (el, d) => { Object.assign(el.style, { left: `${d.x}px`, top: `${d.y}px`, width: `${d.w}px` }); if (d.h) el.style.height = `${d.h}px`; return el; };
/** 좁은 책상에는 이름의 첫 낱말만. 같은 팀에 첫 낱말이 같은 사람이 있으면 그대로 둔다 */
const short = (name, who) => { const [first] = name.split(' '); return who.filter((x) => x.name.split(' ')[0] === first).length > 1 ? name : first; };
function desk(d, picked, kind) {
  if (d.me) return place(h('button', { type: 'button', class: `desk ${d.face} ${d.me.asks ? 'ask' : 'rest'} two`, 'data-id': '', 'aria-label': `내 자리, 답할 것 ${d.me.asks}, 직접 할 일 ${d.me.todo}` }, h('b', {}, d.me.asks ? `답할 것 ${d.me.asks}` : '답할 것 없음'), h('span', {}, d.me.todo ? `${d.w < 74 ? '' : '직접 '}할 일 ${d.me.todo}` : '내 자리')), d);
  const { p, room: r } = d, only = r.who.length < 2, state = p?.state ?? 'empty', id = only ? r.id : p.id, word = p ? WORD[state] : '세션 없음', busy = state !== 'rest' && state !== 'empty', wide = kind.includes('wide'), tight = kind.includes('tight'), going = p?.at ? time(p.at, state === 'work') : word;
  const sub = tight && !wide ? '' : d.own ? (!only && p.name !== r.name ? p.name : busy ? going : wide ? word : '') : busy ? going : '', who = only ? r.name : `${r.name} ${p.name}`;
  return place(h('button', { type: 'button', class: `desk ${d.face} ${state} ${sub ? 'two' : ''}`, 'data-id': id, 'aria-pressed': String(id === picked), title: `${who}: ${word}`, 'aria-label': `${who}, ${word}` }, h('b', {}, d.own ? r.name : tight && !r.shared && (sub || !wide) ? short(p.name, r.who) : p.name), sub && h('span', {}, sub)), d);
}
function sign({ room: r, side, me, ...d }, picked) {
  if (me) return place(h('span', { class: 'sign' }, h('b', {}, '내 자리')), d);
  const count = (word, k, ...states) => { const n = r.who.filter((p) => states.includes(p.state)).length; return n > 0 && h('em', { class: k }, `${word} ${n}`); };
  const now = side ? [] : [r.asks > 0 && h('em', { class: 'ask' }, `답할 것 ${r.asks}`), count('멈춤', 'stop', 'stop'), count('일하는 중', 'work', 'work', 'wait')].filter(Boolean), stage = r.shared && (side ? d.w > 60 : !now.length || d.w > 170) && h('em', {}, r.stage); // 좁으면 이름과 지금 모습만 적는다
  return place(h('button', { type: 'button', class: side ? 'sign side' : 'sign', 'data-id': r.id, 'aria-pressed': String(r.id === picked) }, h('b', {}, r.name), stage, now), d);
}
/** rooms는 { id, name, stage, shared, asks, who } */
export function drawPlan(el, rooms, me, picked, room) {
  const own = rooms.filter((r) => !r.shared || !r.who.length), team = (r) => r.who.length > 4, s = arrange(Math.floor(el.clientWidth), { big: own.filter(team), few: own.filter((r) => !team(r)), shared: rooms.filter((r) => r.shared && r.who.length), me }, room);
  el.className = s.kind; el.style.height = `${s.h}px`;
  fill(el, floor(s), s.signs.map((d) => sign(d, picked)), s.desks.map((d) => desk(d, picked, s.kind)));
  for (const b of [...el.querySelectorAll('.desk.two b')].filter((x) => x.scrollWidth > x.clientWidth)) { b.nextSibling.remove(); b.parentNode.classList.remove('two'); } // 이름이 한 줄에 안 들어가면 시각을 빼고 두 줄로 적는다. 지금 모습은 색이 말한다
}
