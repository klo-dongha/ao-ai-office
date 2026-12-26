import test from 'node:test';
import assert from 'node:assert/strict';
import { appOf, asking, buildRows, modelName, pick, rowOf, stateOf } from '../rows.mjs';

const NOW = new Date(2026, 11, 25, 12, 0).getTime(), MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR; // 금요일 낮
const meta = (more = {}) => ({ id: 'local_a', title: '지어낸 세션', folder: '/x/work', model: 'claude-opus-5-6', effort: 'high', archived: false, scheduled: false, task: null, lastAt: NOW - 20 * MIN, turnAt: null, alive: true, waiting: null, asked: false, shell: false, summary: '', ...more });
const detail = (more = {}) => ({ plan: null, recaps: [], ask: null, stop: null, toldAt: 0, ...more });
const plan = (at, ...s) => ({ at, steps: s.map(([text, state]) => ({ text, state })) });
const see = (m, d = {}, o = {}) => stateOf(meta(m), detail(d), { app: true, now: NOW, ...o });
const said = (...a) => Object.values(see(...a));
const working = { turnAt: NOW - 5 * MIN };

test('상태의 차례', () => {
  const stop = { why: 'limit', until: new Date(2026, 11, 30, 3).getTime(), at: NOW - MIN };
  for (const [name, m, d, o, state, line] of [
    ['일하는 중', working, { plan: plan(NOW - MIN, ['가', 'done'], ['나 하기', 'now']) }, {}, 'work', '나 하기'],
    ['허락 창', { ...working, waiting: 'permission' }, { plan: plan(NOW - MIN, ['나 하기', 'now']) }, {}, 'ask', '허락해 주세요: 나 하기'],
    ['허락 창, 적어 둔 것 없이', { ...working, waiting: 'permission' }, {}, {}, 'ask', '허락해 주세요.'],
    ['물음 창', { ...working, waiting: 'input' }, { ask: { at: NOW, q: '어느 쪽?', options: [] } }, {}, 'ask', '어느 쪽?'],
    ['물어 두고 마침', { asked: true }, { ask: { at: NOW, q: '어느 쪽?', options: [] } }, {}, 'ask', '어느 쪽?'],
    ['물었지만 다시 일함', { asked: true, ...working }, {}, {}, 'work', '무엇을 하는지 적어 두지 않았어요.'],
    ['한도로 멈춤', {}, { stop }, {}, 'stop', '한도가 차서 멈췄어요. 수요일 3시에 풀려요.'],
    ['오류로 멈춤', {}, { stop: { why: 'error', until: null, at: NOW } }, {}, 'stop', '오류로 멈췄어요. 한마디 하면 이어 가요.'],
    ['멈췄다가 다시 일함', working, { stop }, {}, 'work', '무엇을 하는지 적어 두지 않았어요.'],
    ['뒤에서 명령이 돈다', { shell: true }, {}, {}, 'wait', '켜 둔 명령이 끝나기를 기다려요.'],
    ['쉬는 중', {}, { recaps: [{ at: NOW, text: '다 했어요.' }] }, {}, 'rest', '다 했어요.'],
    ['아무것도 적지 않음', {}, {}, {}, 'rest', '아직 적어 둔 일이 없어요.'],
  ]) assert.deepEqual(said(m, d, o), [state, line], name);
});

test('더한 것이 있으면 그것도 본다: 하는 일의 이름, 따로 물은 것, 기다리는 까닭', () => {
  const steps = { plan: plan(NOW, ['나 하기', 'now']) };
  assert.deepEqual(said(working, steps, { more: { job: '지도 돌리기' } }), ['work', '지도 돌리기: 나 하기']);
  assert.deepEqual(said(working, {}, { more: { job: '지도 돌리기' } }), ['work', '지도 돌리기']);
  assert.deepEqual(said(working, steps, { more: { ask: { q: '어느 쪽?', at: NOW } } }), ['ask', '어느 쪽?']);
  assert.deepEqual(said({}, {}, { more: { hold: { until: NOW + HOUR, why: '빌드를 기다려요' } } }), ['wait', '빌드를 기다려요. 오늘 13시까지예요.']);
  assert.equal(see({}, {}, { more: { hold: { until: NOW - MIN, why: '빌드를 기다려요' } } }).state, 'rest');
});

test('한도가 풀리는 때를 말하고, 하루가 지난 멈춤은 답할 것에서 내린다', () => {
  const at = (until, stopAt = NOW - MIN) => see({}, { stop: { why: 'limit', until, at: stopAt } });
  assert.equal(at(new Date(2026, 11, 25, 18, 30).getTime()).line, '한도가 차서 멈췄어요. 오늘 18시 30분에 풀려요.');
  assert.equal(at(NOW - HOUR).line, '한도가 차서 멈췄어요. 이제 풀렸으니 한마디 하면 이어 가요.');
  assert.equal(at(null).line, '한도가 차서 멈췄어요.');
  assert.deepEqual([at(NOW + 2 * DAY, NOW - 3 * DAY).state, at(NOW - 2 * DAY, NOW - 3 * DAY).state], ['stop', 'rest']);
});

test('앱이 꺼지면 아무도 일하지 않는다', () => {
  assert.equal(see(working, {}, { app: false }).state, 'rest');
  assert.equal(see({ ...working, waiting: 'permission' }, {}, { app: false }).state, 'rest');
  assert.equal(see({ asked: true }, {}, { app: false }).state, 'ask');
});

test('프로세스가 없는 옛 차례는 일하는 중이 아니다', () => {
  assert.equal(see({ turnAt: NOW - 5 * MIN, alive: false }).state, 'rest');
  assert.equal(see({ turnAt: NOW - 20_000, alive: false }).state, 'work', '막 켜지는 중');
});

test('지난 차례의 할 일을 지금 하는 일로 보이지 않는다', () => {
  const old = { plan: plan(NOW - HOUR, ['지난 일', 'now']) };
  assert.equal(see({ turnAt: NOW - 10_000 }, old).line, '방금 시작했어요.');
  assert.equal(see({ turnAt: NOW - 10 * MIN }, old).line, '무엇을 하는지 적어 두지 않았어요.');
  assert.deepEqual(rowOf(meta({ turnAt: NOW - 10_000 }), detail(old), { now: NOW }).steps, []);
});

test('적어 둔 일을 다 마치고 끝나기까지는 마무리하는 중이다', () => {
  const all = (at, turnAt) => see({ turnAt }, { plan: plan(at, ['가', 'done'], ['나', 'done']), toldAt: NOW - HOUR }).line;
  assert.equal(all(NOW - 2000, NOW - 20_000), '마무리하고 있어요.');
  assert.equal(all(NOW - 30 * MIN, NOW - 20_000), '방금 시작했어요.'); // 마치고 쉬다가 알림으로 깼다. 앞의 일을 마무리하는 것이 아니다
});

test('알림으로 저절로 이어진 차례에서는 앞서 적은 할 일이 그대로 지금 하는 일이다', () => {
  const kept = (toldAt) => see({ turnAt: NOW - MIN }, { plan: plan(NOW - 30 * MIN, ['빌드하기', 'done'], ['폰에 깔기', 'now']), toldAt }).line;
  assert.equal(kept(NOW - 40 * MIN), '폰에 깔기'); // 말을 듣고, 적고, 명령을 켜 두고 쉬었다가 이어서 한다
  assert.equal(kept(NOW - MIN), '방금 시작했어요.'); // 새 말을 들었다
  assert.equal(see({ turnAt: NOW - 50 * MIN }, { plan: plan(NOW - 30 * MIN, ['가', 'now']), toldAt: NOW - MIN }).line, '가'); // 일하는 도중에 온 말은 적은 것을 지우지 않는다
});

test('물음을 따로 적어 두지 않고 마쳤으면 앱의 요약에서 물음을 찾는다', () => {
  assert.deepEqual(['다 했어요. 새 판을 올릴까요?', '올릴까요? 추천은 올리기예요.', '왼쪽? 오른쪽?', '물음이 없어요.', '', undefined].map(asking), ['새 판을 올릴까요?', '올릴까요?', '오른쪽?', '', '', '']);
  const line = (more, d) => see({ asked: true, ...more }, d).line;
  assert.equal(line({ summary: '네 가지를 골랐어요. 이대로 바꿀까요?' }), '이대로 바꿀까요?');
  assert.equal(line({ summary: '짧은 줄' }, { recaps: [{ at: NOW, text: '했어요. 이어서 할까요?' }] }), '이어서 할까요?');
  assert.equal(line({ summary: '이대로 바꿀까요?' }, { ask: { at: NOW, q: '적어 둔 물음?', options: [] } }), '적어 둔 물음?'); // 적어 둔 것이 먼저다
  assert.equal(line({ summary: '물음이 없는 요약' }), '답을 기다리고 있어요.');
});

test('앱의 이름은 폴더로 정하고, 폴더로 모르면 제목의 말로, 그래도 모르면 폴더 이름으로 정한다', () => {
  const apps = [{ name: '일기', folders: ['diary'] }, { name: '지도', folders: ['maps'], words: ['Map'] }], at = (folder, title, more = { apps, root: '/x/work' }) => appOf(meta({ folder, title }), more);
  assert.equal(at('/x/work/diary/app', 'map 이야기'), '일기');
  assert.equal(at('/x/work', '새 MAP'), '지도');
  assert.equal(at('/x/work', '모르는 것'), '');
  assert.equal(at('/x/work/new-app/src', '모르는 것'), 'new-app');
  assert.equal(at('/y/maps', '모르는 것'), '지도');
  assert.equal(at('/y/other', '모르는 것', {}), 'other');
});

test('이름에 앱 이름이 두 번 나오지 않는다', () => {
  const names = (title) => { const r = rowOf(meta({ title }), detail(), { apps: [{ name: '지도 앱', words: ['지도 앱'] }], root: '/x/work', now: NOW }); return [r.app, r.name]; };
  assert.deepEqual(names('지도 앱 광고'), ['지도 앱', '광고']);
  assert.deepEqual(names('지도 앱'), ['', '지도 앱']);
  assert.deepEqual(names('다른 것'), ['', '다른 것']);
});

test('모델 이름', () => {
  assert.deepEqual(['claude-opus-5-6', 'claude-fable-5-2[1m]', 'claude-haiku-4-5-20251001', 'claude-opus-5', 'gpt', ''].map(modelName), ['Opus 5.6', 'Fable 5.2', 'Haiku 4.5', 'Opus 5', 'gpt', '']);
});

test('보일 세션을 고른다', () => {
  const got = pick([
    meta({ id: 'new' }), meta({ id: 'old', lastAt: NOW - 8 * DAY }), meta({ id: 'long', lastAt: NOW - 8 * DAY, turnAt: NOW - 8 * DAY }), meta({ id: 'kept', archived: true }), meta({ id: 'desk', lastAt: NOW - 30 * DAY }),
    meta({ id: 'run1', scheduled: true, task: 'day', lastAt: NOW - DAY }), meta({ id: 'run2', scheduled: true, task: 'day', lastAt: NOW - 2 * DAY }),
  ], { desk: {} }, NOW).map((m) => m.id);
  assert.deepEqual(got, ['new', 'run1', 'long', 'desk']); // 예약 작업은 마지막에 돈 것만, 더한 세션은 오래 쉬어도
  assert.equal(pick(Array.from({ length: 90 }, (_, i) => meta({ id: `${i}` })), {}, NOW).length, 40);
});

test('줄의 차례: 창을 띄우고 기다리는 것이 먼저고, 그다음은 새것부터', () => {
  const list = [
    [meta({ id: 'rest' }), detail({ recaps: [{ at: NOW - DAY, text: '했어요.' }] })], [meta({ id: 'asked', asked: true, lastAt: NOW }), detail({ ask: { at: NOW - MIN, q: '어느 쪽?', options: [{ label: '왼쪽', line: '' }] } })],
    [meta({ id: 'work', turnAt: NOW - 3 * MIN }), detail()], [meta({ id: 'permit', turnAt: NOW - HOUR, lastAt: NOW - HOUR, waiting: 'permission' }), detail()],
    [meta({ id: 'cron', scheduled: true, task: 'day', lastAt: NOW }), detail()], [meta({ id: 'cron2', scheduled: true, task: 'week', lastAt: NOW - HOUR, asked: true }), detail()],
  ];
  const rows = buildRows({ details: new Map(list), now: NOW, more: { todo: [{ id: 't', app: '일기', title: '폰에서 써 보기', text: '두 폰에서', at: NOW - DAY, session: 'rest' }] } });
  assert.deepEqual(rows.map((r) => [r.id, r.group]), [['permit', 'ask'], ['asked', 'ask'], ['work', 'work'], ['rest', 'rest'], ['cron2', 'ask'], ['todo:t', 'todo']]); // 쉬는 예약 작업은 보이지 않는다
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual([by.work.at, by.asked.at, by.rest.at], [NOW - 3 * MIN, NOW - MIN, NOW - 20 * MIN]);
  assert.deepEqual([by.asked.ask, by.permit.ask], [{ q: '어느 쪽?', options: [{ label: '왼쪽', line: '' }] }, null]);
  assert.deepEqual([by.work.model, by.work.link, by['todo:t'].link, by['todo:t'].line], ['Opus 5.6, high', 'claude://claude.ai/epitaxy/work', 'claude://claude.ai/epitaxy/rest', '폰에서 써 보기']);
});

test('더한 것이 세션의 모습을 바꿀 수 있다', () => {
  const m = meta({ asked: true }), row = (more) => rowOf(m, detail(), { more, now: NOW });
  assert.equal(row({}).state, 'ask');
  const r = row({ app: '일기', name: '개발', set: { asked: false } });
  assert.deepEqual([r.app, r.name, r.state], ['일기', '개발', 'rest']);
});
