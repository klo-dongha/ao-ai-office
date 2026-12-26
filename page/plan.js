// 사무실을 위에서 내려다본 도면. 벽 없이 프로젝트마다 책상을 모아 둔다. 자리를 셈하는 arrange는 화면을 만지지 않아 따로 시험한다
import { WORD, fill, h, time } from './dom.js';

const WALL = 3, WIDE = 860; // 바깥벽 두께의 반, 넓은 창이 시작되는 너비
const ROOMY = { dw: 70, dh: 42, gap: 3, aisle: 4, chair: 12, sign: 23, lead: 54, me: 118, least: 84 }; // 팀이 하나일 때
const SNUG = { dw: 66, dh: 38, gap: 3, aisle: 4, chair: 10, sign: 20, lead: 52, me: 84, least: 78 };
const CROWD = { dh: 38, gap: 3, aisle: 4, chair: 10, sign: 24, lead: 50, pad: 10, row: 38, label: 78, seat: 75, least: 84, foot: 9, edge: 7, apart: 4 }; // 팀이 여럿일 때
const TINY = { gap: 2, aisle: 2, chair: 7, sign: 18, lead: 41, pad: 7, row: 30, label: 62, seat: 54, least: 66, foot: 3, edge: 5, apart: 3 };
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0), most = (list, f) => Math.max(0, ...list.map(f));
const lit = (r) => r.who.some((p) => p.state === 'work' || p.state === 'wait');
const put = (s, block, x, y, room) => { for (const d of block.desks) s.desks.push({ ...d, x: d.x + x, y: d.y + y, room }); };
const rug = (s, r, x, y, w, h) => s.rugs.push({ x, y, w, h, on: lit(r) });

/** 맞붙은 책상: 이끄는 사람이 머리에 앉고 나머지는 두 줄로 마주 본다 */
function island(seats, S, room) {
  const lead = seats[0]?.lead ? seats[0] : null, others = lead ? seats.slice(1) : seats, dx = lead ? S.chair + S.lead + S.gap : 0, step = S.dw + S.gap, desks = [];
  const cols = Math.max(1, Math.min(Math.ceil(others.length / 2), Math.floor((room - dx + S.gap) / step))), rows = Math.ceil(others.length / cols);
  let y = 0;
  for (let r = 0; r < rows; r++) {
    const up = r % 2 === 0 && r + 1 < rows; // 윗줄은 의자가 위에, 아랫줄은 아래에 있다
    if (up) y += S.chair;
    others.slice(r * cols, (r + 1) * cols).forEach((p, i) => desks.push({ p, x: dx + i * step, y, w: S.dw, h: S.dh, face: up ? 'up' : 'down' }));
    y += S.dh + (up ? S.gap : S.chair + (r + 1 < rows ? S.aisle : 0));
  }
  if (lead) desks.unshift({ p: lead, x: S.chair, y: rows > 1 ? S.chair : 0, w: S.lead, h: rows > 1 ? S.dh * 2 + S.gap : S.dh, face: 'left' });
  return { desks, w: dx + cols * step - S.gap, h: Math.max(y, S.dh) };
}
/** 창가: 혼자 맡은 프로젝트가 한 자리씩 앉는다. 이름이 들어가지 않으면 줄을 늘린다 */
function bench(s, seats, x, y, w, S, high = S.dh) {
  const per = Math.ceil(seats.length / Math.ceil(seats.length / Math.max(1, Math.floor((w + S.gap) / (S.least + S.gap))))) || 1, dw = Math.min(180, (w - (per - 1) * S.gap) / per), step = high + S.chair + 4;
  seats.forEach((d, i) => s.desks.push({ ...d, x: d.me ? x + w - dw : x + (i % per) * (dw + S.gap), y: y + Math.floor(i / per) * step + S.chair, w: dw, h: high, face: 'up' }));
  return Math.ceil(seats.length / per) * step;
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
    const block = island(team.who, S, 9999), fw = block.w + 28, ow = most(shared, size), top = Math.max(S.sign + block.h + 12, unit * shared.length + 8 * (shared.length - 1)), x = X + 10 + fw + 24;
    if (fw + ow + 60 + S.me > R - X) return null;
    rug(s, team, X + 10, y + 10, fw, top); s.signs.push({ x: X + 23, y: y + 15, w: fw - 28, room: team }); put(s, block, X + 22, y + 11 + S.sign, team);
    s.lines.push({ x: x - 11, y: y + 10, h: top }); shared.forEach((g, i) => group(s, g, x + 12, y + 14 + i * (unit + 8), S, ow));
    mine(s, me, x + 28 + ow, y + 6, R - x - 36 - ow, top, S);
    y += top + 22; y += bench(s, alone(few), X + 14, y, R - X - 28, S) + 4;
  } else {
    const block = island(team.who, S, R - X - 26), high = S.sign + block.h + 6, mw = S.me + 16, cw = R - X - mw, beside = W >= 480 && sum(shared, size) * 0.88 + 18 * (shared.length - 1) + 28 <= cw, tall = beside ? unit + 4 : unit * shared.length + 8 * (shared.length - 1) + 4;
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

/** 이름표를 왼쪽에 단 묶음들: 함께 쓰는 세션. 사람이 많으면 줄을 바꾼다 */
const rowsOf = (groups, w, S) => groups.map((g) => { const per = Math.max(1, Math.floor((w - 17 - S.label + S.gap) / (S.seat + S.gap))); return { g, per: Math.min(per, most(groups, (x) => x.who.length)), rows: Math.ceil(g.who.length / per) }; });
const spare = (list, S) => sum(list, (l) => l.rows * (S.chair + 2) - 2 + S.edge + S.apart) - S.apart; // 책상을 뺀 높이
const lowest = (groups, w, S) => { const l = rowsOf(groups, w, S); return spare(l, S) + sum(l, (x) => x.rows) * (S.row - 2) + 8; };
function shelf(s, groups, x, y, w, h, S) {
  const list = rowsOf(groups, w, S), rows = sum(list, (l) => l.rows), dh = Math.min(S.row + 4, Math.floor((h - 8 - spare(list, S)) / rows)); let at = y + (h - spare(list, S) - dh * rows) / 2;
  for (const { g, per, rows } of list) {
    const high = rows * (dh + S.chair + 2) - 2 + S.edge, dw = Math.min(150, (w - 17 - S.label - (per - 1) * S.gap) / per);
    rug(s, g, x + 6, at, w - 12, high); s.signs.push({ x: x + 12, y: at + 3, w: S.label - 6, room: g, side: true });
    g.who.forEach((p, i) => s.desks.push({ p, room: g, x: x + 6 + S.label + (i % per) * (dw + S.gap), y: at + 2 + Math.floor(i / per) * (dh + S.chair + 2), w: dw, h: dh, face: 'down' })); at += high + S.apart;
  }
}
/** 팀 하나의 바닥과 책상 */
function cell(s, r, x, y, w, h, S, middle) {
  const block = island(r.who, S, w - S.pad * 2), left = middle ? (w - block.w) / 2 : S.pad;
  rug(s, r, x + 4, y + 4, w - 8, h - 8); s.signs.push({ x: x + Math.min(left, S.pad + 8) + 1, y: y + (middle ? 4 : 3) + 1, w: w - S.pad * 2 - 2, room: r }); put(s, block, x + left, y + S.sign + (block.desks.some((d) => d.face === 'up') ? 0 : S.chair), r);
}
const tall = (r, S, w) => { const b = island(r.who, S, w - S.pad * 2); return S.sign + b.h + (b.desks.some((d) => d.face === 'up') ? 0 : S.chair) + S.foot; };
/** 팀이 여럿일 때: 바둑판처럼 놓는다. 넓은 창에서는 줄 수가 가장 적은 것 가운데 가장 큰 책상으로 */
function abreast(W, { big, few, shared, me }) {
  const cells = [...big, ...(shared.length ? [{ common: true, who: [] }] : [])], s = scene(W, 'wide tight'), X = WALL, R = W - WALL, need = (S) => (r) => (r.common ? 17 + S.label + Math.min(4, most(shared, (g) => g.who.length)) * (S.seat + S.gap) : Math.min(R - X, island(r.who, S, R - X - S.pad * 2).w + S.pad * 2));
  const tries = Array.from({ length: 17 }, (_, i) => { const S = { ...CROWD, dw: 56 - i }; return { S, lines: split(cells, R - X, need(S)) }; }), { S, lines } = tries.find((t) => t.lines.length === Math.min(...tries.map((x) => x.lines.length))); let y = WALL;
  for (const l of lines) {
    const more = (R - X - sum(l, need(S))) / l.length, wide = (r) => need(S)(r) + more, h = most(l, (r) => (r.common ? lowest(shared, wide(r), S) : tall(r, S, wide(r)))); let at = X;
    for (const r of l) { if (r.common) shelf(s, shared, at, y, wide(r), h, S); else cell(s, r, at, y, wide(r), h, S, true); at += wide(r); }
    y += h + 2;
  }
  y += 2; y += bench(s, [...alone(few), { me }], X + 14, y, R - X - 28, S) + 5;
  s.h = y + WALL; return s;
}
function stacked(W, { big, few, shared, me }, dh) {
  const s = scene(W, 'tight'), X = WALL, R = W - WALL, per = W >= 480 ? 2 : 1, cw = (R - X) / per, free = cw - TINY.pad * 2 - TINY.chair - TINY.lead, cells = [...big, ...(shared.length ? [{ common: true, who: [] }] : [])]; // free: 이끄는 사람 옆에 남는 너비
  const cols = Math.max(1, Math.min(Math.ceil((most(big, (r) => r.who.length) - 1) / 2), Math.floor(free / (38 + TINY.gap)))), S = { ...TINY, dh, dw: Math.min(48, Math.floor(free / cols) - TINY.gap) }; let y = WALL; // 이름 세 글자가 들어가는 가장 좁은 책상은 38이다
  for (let i = 0; i < cells.length; i += per) {
    const l = cells.slice(i, i + per), wide = l.length < per && l[0].common ? R - X : cw, h = most(l, (r) => (r.common ? lowest(shared, wide, S) : tall(r, S, cw)));
    l.forEach((r, j) => (r.common ? shelf(s, shared, X + j * cw, y, wide, h, S) : cell(s, r, X + j * cw, y, cw, h, S, false))); y += h;
  }
  y += 3; y += bench(s, [...alone(few), { me }], X + 8, y, R - X - 16, S, S.row) + 3;
  s.h = y + WALL; return s;
}
/** 책상과 이름표의 자리. big은 팀, few는 혼자 맡은 프로젝트, shared는 함께 쓰는 세션, room은 좁은 창에서 도면이 쓸 수 있는 높이 */
export function arrange(W, data, room = 0) {
  const single = data.big.length === 1 && data.shared.length ? one(W, data) : null;
  if (single) return single;
  if (W >= WIDE) return abreast(W, data);
  for (let dh = 30; dh >= 20; dh--) { const s = stacked(W, data, dh); if (s.h <= room) return s; } // 한 창에 다 들어가는 가장 큰 책상
  return stacked(W, data, 28);
}

/** 바깥벽과 창문, 바닥 */
function floor(s) {
  const NS = 'http://www.w3.org/2000/svg', el = document.createElementNS(NS, 'svg'), add = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); el.append(e); };
  const rect = (r, cls, more) => add('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: cls, ...more }), all = { x: WALL, y: WALL, w: s.w - WALL * 2, h: s.h - WALL * 2 }, n = Math.max(2, Math.round(all.w / 170));
  for (const [k, v] of Object.entries({ width: s.w, height: s.h, 'aria-hidden': 'true' })) el.setAttribute(k, v);
  rect(all, 'hall'); for (const r of s.rugs) rect(r, r.on ? 'rug lit' : 'rug', { rx: 3 }); rect(all, 'wall');
  for (const y of [WALL, s.h - WALL]) for (let i = 0; i < n; i++) { const x = Math.round(all.x + (all.w * (i + 0.5)) / n - 48); rect({ x, y: y - 3, w: 96, h: 6 }, 'glass'); add('path', { d: `M${x} ${y}h96`, class: 'sash' }); }
  for (const l of s.lines) add('path', { d: `M${l.x} ${l.y}${l.h ? `v${l.h}` : `h${l.w}`}`, class: 'screen' });
  return el;
}
const place = (el, d) => { Object.assign(el.style, { left: `${d.x}px`, top: `${d.y}px`, width: `${d.w}px` }); if (d.h) el.style.height = `${d.h}px`; return el; };
/** 좁은 책상에는 이름의 첫 낱말만. 같은 팀에 첫 낱말이 같은 사람이 있으면 그대로 둔다 */
const short = (name, who) => { const [first] = name.split(' '); return who.filter((x) => x.name.split(' ')[0] === first).length > 1 ? name : first; };
function desk(d, picked, kind) {
  if (d.me) return place(h('button', { type: 'button', class: `desk ${d.face} ${d.me.asks ? 'ask' : 'rest'} two`, 'data-id': '', 'aria-label': `내 자리, 답할 것 ${d.me.asks}, 직접 할 일 ${d.me.todo}` }, h('b', {}, d.me.asks ? `답할 것 ${d.me.asks}` : '답할 것 없음'), h('span', {}, d.me.todo ? `직접 할 일 ${d.me.todo}` : '내 자리')), d);
  const { p, room: r } = d, only = r.who.length < 2, state = p?.state ?? 'empty', id = only ? r.id : p.id, word = p ? WORD[state] : '세션 없음', busy = state !== 'rest' && state !== 'empty', wide = kind.includes('wide'), tight = kind.includes('tight'), going = p?.at ? time(p.at, state === 'work') : word;
  const sub = tight && !wide ? '' : d.own ? (!only && p.name !== r.name ? p.name : busy ? going : wide ? word : '') : busy ? going : '', who = only ? r.name : `${r.name} ${p.name}`;
  return place(h('button', { type: 'button', class: `desk ${d.face} ${state} ${sub ? 'two' : ''}`, 'data-id': id, 'aria-pressed': String(id === picked), title: `${who}: ${word}`, 'aria-label': `${who}, ${word}` }, h('b', {}, d.own ? r.name : tight && !r.shared && (sub || !wide) ? short(p.name, r.who) : p.name), sub && h('span', {}, sub)), d);
}
function sign({ room: r, side, me, ...d }, picked) {
  if (me) return place(h('span', { class: 'sign' }, h('b', {}, '내 자리')), d);
  const count = (word, k, ...states) => { const n = r.who.filter((p) => states.includes(p.state)).length; return n > 0 && h('em', { class: k }, `${word} ${n}`); };
  const now = side ? [] : [count('답할 것', 'ask', 'ask'), count('멈춤', 'stop', 'stop'), count('일하는 중', 'work', 'work', 'wait')].filter(Boolean), stage = r.shared && (side || !now.length || d.w > 170) && h('em', {}, r.stage); // 좁으면 지금 모습만 적는다
  return place(h('button', { type: 'button', class: side ? 'sign side' : 'sign', 'data-id': r.id, 'aria-pressed': String(r.id === picked) }, h('b', {}, r.name), stage, now), d);
}
/** rooms는 { id, name, stage, shared, who } */
export function drawPlan(el, rooms, me, picked, room) {
  const own = rooms.filter((r) => !r.shared || !r.who.length), team = (r) => r.who.length > 4, s = arrange(Math.floor(el.clientWidth), { big: own.filter(team), few: own.filter((r) => !team(r)), shared: rooms.filter((r) => r.shared && r.who.length), me }, room);
  el.className = s.kind; el.style.height = `${s.h}px`;
  fill(el, floor(s), s.signs.map((d) => sign(d, picked)), s.desks.map((d) => desk(d, picked, s.kind)));
}
