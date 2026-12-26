import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange } from '../page/plan.js';

const WIDTHS = [320, 345, 375, 390, 430, 479, 480, 529, 576, 640, 768, 859, 860, 960, 1040, 1200, 1420, 1900], EDGE = 6; // 바깥벽의 두께
let id = 0;
const room = (n, more = {}) => ({ id: `r${++id}`, name: `방${id}`, stage: '', shared: false, who: Array.from({ length: n }, (_, i) => ({ id: `p${++id}`, name: `사람${id}`, lead: i === 0 && n > 4 && !more.flat, state: i === 1 ? 'work' : 'rest' })), ...more });
const office = (teams, few, shared, more) => ({ big: teams.map((n) => room(n, more)), few: few.map((n) => room(n)), shared: shared.map((n) => room(n, { shared: true })), me: { asks: 1, todo: 2 } });
const hit = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > .5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > .5;
const round = (d) => `${d.me ? '내 자리' : d.p?.name ?? d.room.name} ${[d.x, d.y, d.w, d.h].map(Math.round)}`;

const CHAIR = { wide: 11, '': 10, 'wide tight': 9, tight: 6 }; // 의자가 책상 밖으로 나오는 길이(style.css)
/** 책상에 딸린 의자의 자리 */
const chair = (d, c) => (d.face === 'left' ? { x: d.x - c, y: d.y + d.h / 2 - 9, w: c, h: 18 } : { x: d.x + d.w / 2 - 9, y: d.face === 'up' ? d.y - c : d.y + d.h, w: 18, h: c });

/** 도면에서 틀린 것: 겹친 책상과 의자와 바닥, 벽 밖으로 나간 것, 이름표를 가린 것, 빠지거나 두 번 나온 사람 */
function wrong(s, W, data) {
  const out = [], inside = (r) => r.x >= EDGE - .5 && r.y >= EDGE - .5 && r.x + r.w <= W - EDGE + .5 && r.y + r.h <= s.h - EDGE + .5;
  s.desks.forEach((a, i) => {
    const seat = chair(a, CHAIR[s.kind]), mine = s.rugs.filter((r) => hit(r, a));
    if (!inside(a) || !inside(seat)) out.push(`벽 밖 ${round(a)}`);
    if (s.desks.some((b) => b !== a && (hit(seat, b) || hit(seat, chair(b, CHAIR[s.kind])))) || s.signs.some((b) => hit(seat, { ...b, w: 30, y: b.y + 2, h: 12 }))) out.push(`의자가 가림 ${round(a)}`);
    if (mine.length !== (a.me || a.own ? 0 : 1) || mine.some((r) => a.x < r.x || a.y < r.y || a.x + a.w > r.x + r.w || a.y + a.h > r.y + r.h)) out.push(`제 바닥이 아님 ${round(a)}`);
    if (!(a.w >= 34 && a.h >= 20)) out.push(`너무 작음 ${round(a)}`);
    for (const b of s.desks.slice(i + 1)) if (hit(a, b)) out.push(`겹침 ${round(a)} / ${round(b)}`);
    for (const b of s.signs) if (hit(a, { ...b, y: b.y + 1, h: b.side ? 26 : 14 })) out.push(`이름표를 가림 ${round(a)}`);
  });
  s.rugs.forEach((r, i) => { if (!inside(r)) out.push(`바닥이 벽 밖 ${[r.x, r.y, r.w, r.h].map(Math.round)}`); for (const b of [...s.rugs.slice(i + 1), ...s.lines.map((l) => ({ x: l.x, y: l.y, w: l.w ?? 1, h: l.h ?? 1 }))]) if (hit(r, b)) out.push(`바닥 겹침 ${[r.x, r.y, r.w, r.h].map(Math.round)}`); });
  const want = [...data.big, ...data.few, ...data.shared].flatMap((r) => (r.who.length ? r.who.map((p) => p.id) : [r.id])).sort(), got = s.desks.filter((d) => !d.me).map((d) => d.p?.id ?? d.room.id).sort();
  if (JSON.stringify(want) !== JSON.stringify(got)) out.push(`사람이 다름 ${want.length} / ${got.length}`);
  if (s.desks.filter((d) => d.me).length !== 1) out.push('내 자리가 하나가 아님');
  if (s.signs.filter((d) => d.room).length !== data.big.length + data.shared.length) out.push('이름표 수가 다름');
  return [...new Set(out)];
}

test('어느 너비, 몇 팀이어도 책상이 겹치거나 벽 밖으로 나가지 않고 모두가 한 번씩 앉는다', () => {
  const bad = [];
  for (const [name, data] of Object.entries({
    '팀 없음': office([], [1, 1, 2, 0], []), '혼자 하나': office([], [1], []), '아무도 없음': office([], [], []), '함께 하는 것만': office([], [], [3]), '팀 없이 함께': office([], [1, 1, 1], [2, 1]),
    '팀 하나': office([13], [1, 0, 1, 2, 1, 1, 1, 1, 0, 1], [3, 3]), '팀 하나만': office([6], [], []), '함께 하는 일 없음': office([6], [1, 1], []), '작은 팀 하나': office([5], [1], [1]), '큰 팀 하나': office([30], [1, 1, 1], [3]), '함께 하는 사람이 많음': office([8], [1, 1], [9, 4, 2]),
    '두 팀': office([13, 9], [1, 1, 1], [3, 3]), '세 팀': office([13, 9, 7], [1, 1, 1, 1], [3]), '다섯 팀': office([13, 8, 10, 6, 7], [1, 1, 0, 1, 1, 1], [3, 3]), '여덟 팀': office([13, 8, 10, 6, 7, 5, 9, 12], [1, 2, 3], [4, 3, 2]), '함께 하는 일 없는 세 팀': office([6, 6, 6], [1], []), '이끄는 사람 없는 팀': office([7, 6], [1], [2], { flat: true }), '혼자 맡은 것이 많음': office([6, 5], Array(40).fill(1), [2]),
  })) for (const W of WIDTHS) for (const high of [0, 420]) { const s = arrange(W, data, high), w = wrong(s, W, data); if (w.length) bad.push(`${name} ${W}: ${w.slice(0, 3).join(', ')}`); }
  assert.deepEqual(bad.slice(0, 12), []);
});

test('이끄는 사람은 머리에 앉고, 누가 일하는 곳만 바닥이 밝다', () => {
  const data = office([6, 7], [1], [2]); for (const p of data.big[1].who) p.state = 'rest';
  const s = arrange(1200, data), [lead, ...others] = s.desks.filter((d) => d.room === data.big[0]);
  assert.equal(lead.p.lead, true); assert.ok(others.every((d) => d.x > lead.x + lead.w)); assert.deepEqual(s.rugs.map((r) => r.on), [true, false, true]);
  assert.ok(arrange(1200, office([7, 6], [1], [2], { flat: true })).desks.every((d) => d.face !== 'left'), '이끄는 사람이 없으면 아무도 머리에 앉지 않는다');
});

test('좁은 창에서 팀이 여럿이면 남는 높이에 들어가게 책상을 낮춘다', () => {
  const data = office([13, 8, 10, 6, 7], [1, 1, 1, 1, 1, 1], [3, 3]), high = arrange(529, data, 380).h;
  assert.ok(high <= 380, `${high}`); assert.ok(arrange(529, data, 700).h > high); assert.ok(arrange(529, data, 100).h > high, '어차피 넘치면 읽기 좋은 크기로');
});
