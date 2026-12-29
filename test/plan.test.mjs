import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange } from '../page/plan.js';
import { tally } from '../page/dom.js';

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

test('이끄는 사람은 머리에 앉는다. 바닥의 색은 답할 것이 먼저고, 없으면 누가 일하는지다', () => {
  const data = office([6, 7], [1], [2]); for (const p of data.big[1].who) p.state = 'rest';
  const s = arrange(1200, data), [lead, ...others] = s.desks.filter((d) => d.room === data.big[0]);
  assert.equal(lead.p.lead, true); assert.ok(others.every((d) => d.x > lead.x + lead.w)); assert.deepEqual(s.rugs.map((r) => r.on), ['lit', '', 'lit']);
  data.big[0].asks = data.shared[0].asks = 1; assert.deepEqual(arrange(1200, data).rugs.map((r) => r.on), ['ask', '', 'ask']);
  assert.ok(arrange(1200, office([7, 6], [1], [2], { flat: true })).desks.every((d) => d.face !== 'left'), '이끄는 사람이 없으면 아무도 머리에 앉지 않는다');
});

test('좁은 창에서 팀이 여럿이면 남는 높이에 들어가게 책상을 낮춘다', () => {
  const data = office([13, 8, 10, 6, 7], [1, 1, 1, 1, 1, 1], [3, 3]), high = arrange(529, data, 380).h;
  assert.ok(high <= 380, `${high}`); assert.ok(arrange(529, data, 700).h > high); assert.ok(arrange(529, data, 100).h > high, '어차피 넘치면 읽기 좋은 크기로');
});

test('팀이 여럿이면 바닥의 너비와 책상의 자리가 어느 팀이나 같아 위아래와 양옆의 줄이 맞는다', () => {
  const bad = [];
  for (const [teams, few, shared] of [[[12, 9, 9, 9, 9, 9], 5, [2, 5]], [[12, 9, 9, 9], 6, [2, 5]], [[12, 9, 9, 9, 9], 5, [2, 5]], [[13, 8, 10, 6, 7], 6, [3, 3]], [[9, 9], 3, [1]], [[9, 9, 9], 0, []]]) for (const W of WIDTHS) for (const high of [0, 420]) {
    const data = office(teams, Array(few).fill(1), shared), s = arrange(W, data, high), say = (what) => bad.push(`팀 ${teams}, 너비 ${W}: ${what}`);
    const seats = (r) => s.desks.filter((d) => d.room === r), cells = data.big.map((r) => { const desks = seats(r); return { desks, rug: s.rugs.find((g) => hit(g, desks[0])), sign: s.signs.find((d) => d.room === r) }; }), [first] = cells;
    const left = Math.min(...s.rugs.map((g) => g.x)), right = Math.max(...s.rugs.map((g) => g.x + g.w)), [x0, x1 = W] = [...new Set(cells.map((c) => c.rug.x))].sort((m, n) => m - n), column = (d) => (d.x - x0) % (x1 - x0), columns = new Set(cells.flatMap((c) => c.desks.map(column))); // 옆 바닥까지의 거리로 나누면 어느 바닥에서나 같은 자리다
    if (cells.some((c) => c.rug.w !== first.rug.w)) say('바닥의 너비가 다름');
    if (cells.some((c) => cells.some((o) => o.rug.y === c.rug.y && o.rug.h !== c.rug.h))) say('한 줄에 선 바닥의 높이가 다름');
    if (cells.some((c) => c.sign.x - c.rug.x !== first.sign.x - first.rug.x)) say('이름표의 자리가 다름');
    if (cells.some((c) => c.desks.some((d, i) => d.x - c.rug.x !== first.desks[i].x - first.rug.x || d.w !== first.desks[i].w))) say('책상의 자리가 다름');
    if (Math.abs(left - (W - right)) > 1) say(`좌우가 다름 ${left}, ${W - right}`);
    if (data.shared.some((r) => seats(r).some((d) => !columns.has(column(d))))) say('함께 쓰는 세션이 팀의 줄에 맞지 않음');
    const bench = s.desks.filter((d) => d.own), mine = s.desks.find((d) => d.me);
    if (bench.length && Math.min(...bench.map((d) => d.x)) !== left || Math.abs(mine.x + mine.w - right) > 1) say('창가 자리의 양 끝이 바닥과 다름');
  }
  assert.deepEqual(bad.slice(0, 12), []);
});

test('넓은 창에서 아홉 명인 팀은 네 사람씩 두 줄로 앉고, 여섯 팀이면 셋씩 두 줄이다', () => {
  const data = office([12, 9, 9, 9, 9, 9], [1, 1, 1, 1, 1], [2, 5]), s = arrange(1020, data), seats = s.desks.filter((d) => d.room === data.big[1]).slice(1);
  assert.deepEqual([...new Set(seats.map((d) => d.y))].map((y) => seats.filter((d) => d.y === y).length), [4, 4]);
  assert.equal(new Set(s.rugs.slice(0, 6).map((r) => r.y)).size, 2); assert.equal(new Set(s.rugs.slice(0, 6).map((r) => r.x)).size, 3);
});

test('혼자 맡은 것이 여섯이면 좁은 창에서도 내 자리까지 한 줄에 앉는다', () => {
  const s = arrange(512, office([12, 9, 9, 9, 9], [1, 1, 1, 1, 1, 1], [2, 5]));
  assert.equal(new Set(s.desks.filter((d) => d.own || d.me).map((d) => d.y)).size, 1);
});

test('맨 위의 숫자는 답할 것과 같은 수를 보인다. 묻고 쉬는 사람은 답을 기다리는 상태가 아니어서 사람을 세면 0이 된다', () => {
  const people = ['work', 'wait', 'rest', 'rest', 'empty'].map((state) => ({ state }));
  assert.deepEqual(tally(people, 7), [['work', '일하는 중', 2], ['ask', '답할 것', 7], ['rest', '쉬는 중', 2]]);
  assert.deepEqual(tally([...people, { state: 'stop' }], 0)[2], ['stop', '멈춤', 1]);
});
