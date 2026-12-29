import test from 'node:test';
import assert from 'node:assert/strict';
import { stateOf } from '../office.mjs';

/** 브라우저 없이 목록의 모습만 본다. 화면이 쓰는 만큼만 흉내 낸다 */
class El {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.kids = []; }
  setAttribute(k, v) { this.attrs[k] = v; }
  append(...kids) { this.kids.push(...kids); }
  get text() { return this.kids.map((k) => k.text ?? String(k)).join(''); }
  all(f) { return [...(f(this) ? [this] : []), ...this.kids.flatMap((k) => k.all?.(f) ?? [])]; }
  of(name) { return this.all((e) => (e.attrs.class ?? '').split(' ').includes(name)); }
}
const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set('document', { createElement: (tag) => new El(tag), querySelector: () => null, activeElement: null }); set('localStorage', { getItem: () => null, setItem() {} });
let opened = 0; const page = () => import(`../page/inbox.js?${++opened}`); // 펼친 것과 고른 것이 앞의 시험에서 넘어오지 않게 새로 연다

const NOW = Date.now(), MIN = 60_000, boss = { name: '팀장', link: 'claude://boss' }, two = [{ label: '왼쪽', line: '빨라요', best: true }, { label: '오른쪽', line: '예뻐요', best: false }];
const item = (team, q, more = {}) => ({ id: q, kind: 'pick', team, q, why: '', options: two, say: '', last: '', by: '', at: NOW, link: 'claude://x', stuck: true, here: true, paper: false, said: null, ...more });
const said = (more = {}) => ({ text: '왼쪽', at: NOW, got: NOW, allow: false, did: '', ok: true, ...more });
const panels = (box) => box.of('query').map((x) => x.of('head')[0].all((e) => e.tag === 'b')[0].text), folded = (box, name) => box.all((e) => e.tag === 'details' && e.kids[0].text.startsWith(name))[0];

/** 누를 수 있는 목록 하나. 보낸 답은 다시 읽을 때 적혀 있다 */
async function press(all) {
  const { inbox, listen } = await page(), on = {}, sent = []; let box; const draw = () => { box = inbox(all, boss); };
  listen({ addEventListener: (name, f) => { on[name] = f; } }, { draw, refresh: async () => { for (const s of sent) all.find((x) => x.id === s.id).said = said({ text: s.text, got: 0 }); } }); draw();
  set('fetch', async (url, { body }) => { sent.push(JSON.parse(body)); return { ok: true, json: async () => ({}) }; });
  return { get box() { return box; }, sent, async click(what, { detail = 1, ...data } = {}) {
    const [b] = box.all((e) => e.attrs['data-do'] === what && Object.entries(data).every(([k, v]) => e.attrs[`data-${k}`] === v)); assert.ok(b, `${what} 단추가 없음`);
    on.click({ detail, preventDefault() {}, target: { closest: () => ({ dataset: { do: what, k: b.attrs['data-k'], text: b.attrs['data-text'] }, getAttribute: (k) => b.attrs[k] }) } }); await new Promise((ok) => setTimeout(ok, 0));
  } };
}

test('물음 하나가 한 칸이다. 칸마다 앱의 이름이 붙고, 칸의 수가 제목의 수와 같다', async () => {
  const { inbox, left } = await page();
  const all = [item('일기', '어느 쪽?'), item('일기', '언제?'), item('지도', '올릴까요?', { kind: 'allow', say: '올리기' }), item('지도', '로그인해 주시겠어요?', { kind: 'go' }), item('지도', '끝난 것?', { said: said() }), item('일기', '써 보기', { kind: 'todo' })], box = inbox(all, boss);
  assert.deepEqual(panels(box), ['어느 쪽?', '언제?', '올릴까요?', '로그인해 주시겠어요?']);
  assert.deepEqual(box.of('query').map((x) => x.of('app')[0].text), ['일기', '일기', '지도', '지도']);
  assert.equal(left(all), 4); assert.equal(box.all((e) => e.tag === 'h2')[0].text, '답할 것 4');
});

test('앱의 아이콘을 붙이고, 없으면 이름의 첫 글자를 둔다. 물은 때를 모르면 적지 않는다', async () => {
  const { inbox } = await page();
  const box = inbox([item('일기', '어느 쪽?'), item('constructor', '언제?', { at: 0 })], boss, undefined, new Map([['일기', 'data:image/png;base64,AA']])), [a, b] = box.of('icon');
  assert.deepEqual([a.tag, a.attrs.src, b.tag, b.text], ['img', 'data:image/png;base64,AA', 'i', 'c']); assert.deepEqual(box.of('query').map((x) => x.all((e) => e.tag === 'time').length), [1, 0]);
});

test('접은 물음에는 고를 것이 몇 개인지, 고를 것이 없으면 글로 쓰라고 적는다. 펼친 물음에만 단추가 나온다', async () => {
  const { inbox } = await page();
  const [a, b, c] = inbox([item('일기', '어느 쪽?'), item('지도', '언제?'), item('지도', '이름은?', { options: [] })], boss).of('query');
  assert.deepEqual([a, b, c].map((x) => [x.of('picks').length, x.of('peek')[0]?.text]), [[1, undefined], [0, '고를 것 2개'], [0, '답 쓰기']]);
});

test('답한 것은 맨 아래에 접는다. 아무도 받지 못했거나 하지 못한 것만 위에 남는다', async () => {
  const { inbox } = await page();
  const late = item('일기', '늦은 것?', { said: said({ at: NOW - 6 * MIN, got: 0 }) }), failed = item('지도', '실패한 것?', { said: said({ allow: true, did: '올리지 못했어요', ok: false }) }), fine = [item('일기', '받은 것?', { said: said() }), item('지도', '갓 보낸 것?', { said: said({ got: 0 }) }), item('지도', '문서의 것?', { paper: true, said: said({ at: NOW - 9 * MIN, got: 0 }) })];
  const box = inbox([item('일기', '어느 쪽?'), late, failed, ...fine], boss), fold = folded(box, '답한 것'), top = box.kids.slice(0, box.kids.findIndex((k) => k.of('asks').length)).map((k) => k.text).join(' ');
  assert.equal(fold.kids[0].text, '답한 것 3'); for (const x of fine) assert.ok(fold.text.includes(x.q), x.q); assert.deepEqual(panels(box), ['어느 쪽?']);
  assert.match(top, /아직 받지 못했어요/); assert.match(top, /하지 못했어요/); assert.ok(!fold.text.includes('늦은 것?') && !fold.text.includes('올리지 못했어요'));
});

test("'바꾸기'를 누르면 답한 물음이 다시 한 칸으로 펼쳐지고, 접으면 답한 것으로 돌아간다", async () => {
  const ui = await press([item('일기', '어느 쪽?'), item('지도', '색은?', { said: said() })]); assert.deepEqual(panels(ui.box), ['어느 쪽?']);
  await ui.click('again'); assert.deepEqual(panels(ui.box), ['어느 쪽?', '색은?']); assert.deepEqual(ui.box.of('query').map((x) => x.of('picks').length), [0, 1]); assert.equal(folded(ui.box, '답한 것'), undefined);
  await ui.click('open', { k: '색은? 색은?' }); assert.deepEqual(panels(ui.box), ['어느 쪽?']); assert.equal(folded(ui.box, '답한 것').kids[0].text, '답한 것 1');
});

test('누르면 제목 옆에 어디까지 갔는지 보이고 거기서 바꿀 수 있다', async () => {
  const ui = await press([item('일기', '어느 쪽?'), item('지도', '색은?')]); assert.equal(ui.box.of('sent').length, 0);
  await ui.click('pick', { text: '오른쪽' }); assert.deepEqual(ui.sent, [{ id: '어느 쪽?', q: '어느 쪽?', text: '오른쪽' }]);
  assert.equal(ui.box.of('sent')[0].text, '보냈어요 바꾸기'); assert.deepEqual(panels(ui.box), ['색은?']);
});

test('누른 자리에 다음 물음이 올라오므로, 잇따라 두 번 누른 것의 뒤엣것은 보내지 않는다', async () => {
  const ui = await press([item('일기', '어느 쪽?'), item('지도', '색은?')]); await ui.click('pick'); await ui.click('pick', { detail: 2 });
  assert.deepEqual(ui.sent.map((s) => s.q), ['어느 쪽?']); await ui.click('pick'); assert.deepEqual(ui.sent.map((s) => s.q), ['어느 쪽?', '색은?']);
});

test('여럿을 한꺼번에 추천대로 답하면 몇 개를 보냈는지 적는다', async () => {
  const ui = await press([item('일기', '어느 쪽?'), item('지도', '색은?')]); await ui.click('all');
  assert.deepEqual(ui.sent.map((s) => s.text), ['왼쪽', '왼쪽']); assert.equal(ui.box.of('sent')[0].text, '2개를 보냈어요'); assert.equal(ui.box.all((e) => e.tag === 'h2')[0].text, '답할 것이 없어요');
});

test('허락 창은 할 말을 제목으로, 하던 일을 그 아래에 적는다', async () => {
  const { inbox } = await page();
  const m = { asked: false, turnAt: NOW, alive: true, waiting: 'permission', lastAt: NOW }, line = (job) => stateOf(m, { plan: null, recaps: [], ask: null, stop: null, toldAt: 0 }, { more: { job }, now: NOW }).line, shut = { kind: 'go', here: false, options: [] };
  const [a, b] = inbox([item('일기', line('그림 고치기'), shut), item('지도', line(''), shut)], boss).of('query');
  assert.deepEqual([a, b].map((x) => [x.of('head')[0].all((e) => e.tag === 'b')[0].text, x.of('sub')[0]?.text]), [['도구를 쓰게 허락해 주세요', '그림 고치기'], ['도구를 쓰게 허락해 주세요', undefined]]);
});
