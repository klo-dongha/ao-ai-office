import test from 'node:test';
import assert from 'node:assert/strict';
import { appOf, askOf, asking, buildOffice, modelName, personOf, pick, stateOf } from '../office.mjs';

const NOW = new Date(2026, 11, 25, 12, 0).getTime(), MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR; // 금요일 낮
const meta = (more = {}) => ({ id: 'local_a', title: '지어낸 세션', folder: '/x/work', model: 'claude-opus-5-6', effort: 'high', archived: false, scheduled: false, task: null, createdAt: 1, lastAt: NOW - 20 * MIN, turnAt: null, alive: true, waiting: null, asked: false, shell: false, summary: '', ...more });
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
    ['물은 뒤에 물을 것 없이 마침', { asked: true, askedAt: NOW - HOUR }, { recaps: [{ at: NOW, text: '다 했어요.' }] }, {}, 'rest', '다 했어요.'],
    ['마치면서 글로만 물음', { asked: true, askedAt: NOW }, { recaps: [{ at: NOW - 10_000, text: '다 했어요.' }] }, {}, 'ask', '답을 기다리고 있어요.'],
    ['물은 뒤에 다시 물음', { asked: true, askedAt: NOW - HOUR }, { recaps: [{ at: NOW, text: '어느 쪽으로 할까요?' }] }, {}, 'ask', '어느 쪽으로 할까요?'],
    ['물은 뒤에 이어진 차례를 앱이 할 것 없다고 적음', { asked: true, askedAt: NOW - HOUR, needs: '' }, { toldAt: NOW - MIN }, {}, 'rest', '아직 적어 둔 일이 없어요.'],
    ['물은 뒤로 이어진 차례가 없음', { asked: true, askedAt: NOW - HOUR, needs: '' }, { toldAt: NOW - 2 * HOUR }, {}, 'ask', '답을 기다리고 있어요.'],
    ['앱이 할 것을 적었는지 모름', { asked: true, askedAt: NOW - HOUR, needs: null }, { toldAt: NOW - MIN }, {}, 'ask', '답을 기다리고 있어요.'],
    ['물음은 없고 앱이 할 것을 적음', { asked: true, askedAt: NOW - HOUR, needs: '로그인하기' }, { toldAt: NOW - MIN }, {}, 'ask', '로그인하기'],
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
  assert.deepEqual(personOf(meta({ turnAt: NOW - 10_000 }), detail(old), { now: NOW }).steps, []);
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

test('직원의 이름에는 부서 이름을 되풀이하지 않는다', () => {
  const names = (title) => { const p = personOf(meta({ title }), detail(), { apps: [{ name: '지도 앱', words: ['지도 앱'] }], root: '/x/work', now: NOW }); return [p.team, p.name]; };
  assert.deepEqual([names('지도 앱 광고'), names('지도 앱'), names('다른 것')], [['지도 앱', '광고'], ['지도 앱', '지도 앱'], ['', '다른 것']]);
});

test('모델 이름', () => {
  assert.deepEqual(['claude-opus-5-6', 'claude-fable-5-2[1m]', 'claude-haiku-4-5-20251001', 'claude-opus-5', 'gpt', ''].map(modelName), ['Opus 5.6', 'Fable 5.2', 'Haiku 4.5', 'Opus 5', 'gpt', '']);
});

test('조직도에 앉을 세션을 고른다: 오래 쉬어도 앉고, 예약 작업은 작업마다 하나, 보관한 것과 빼기로 한 것은 없다', () => {
  const got = pick([
    meta({ id: 'new' }), meta({ id: 'old', lastAt: NOW - 90 * DAY }), meta({ id: 'kept', archived: true }), meta({ id: 'try', title: '시험 (버릴 것)' }),
    meta({ id: 'run1', scheduled: true, task: 'day', lastAt: NOW - DAY }), meta({ id: 'run2', scheduled: true, task: 'day', lastAt: NOW - 2 * DAY }),
    meta({ id: 'week', scheduled: true, task: 'week', lastAt: NOW - 7 * DAY - HOUR }), meta({ id: 'gone', scheduled: true, task: 'gone', lastAt: NOW - 9 * DAY }), meta({ id: 'long', scheduled: true, task: 'long', lastAt: NOW - 9 * DAY, turnAt: NOW - 9 * DAY }),
  ], { hide: ['(버릴 것)'], now: NOW }).map((m) => m.id);
  assert.deepEqual(got, ['new', 'run1', 'week', 'long', 'old']);
  assert.equal(pick(Array.from({ length: 120 }, (_, i) => meta({ id: `${i}` })), { now: NOW }).length, 80);
});

const chart = (list, more = {}, o = {}) => buildOffice({ details: new Map(list.map((x) => (Array.isArray(x) ? x : [x, detail()]))), more, now: NOW, root: '/x/work', ...o });
const lay = (v) => v.teams.map((t) => [t.name, t.people.map((p) => p.id)]);

test('여럿이 있는 부서가 먼저, 그다음이 혼자 맡은 앱이다. 차례는 설정에 적은 대로고, 모르는 것은 이름대로 뒤에 온다', () => {
  const at = (id, folder, createdAt = 1) => meta({ id, title: id, folder: `/x/work/${folder}`, createdAt }), apps = [{ name: '지도', folders: ['maps'] }, { name: '사진', folders: ['photos'] }, { name: '일기', folders: ['diary'] }];
  const v = chart([at('p', 'photos'), at('z', 'zoo'), at('d2', 'diary', 5), at('d1', 'diary', 3), at('b', 'book'), at('m', 'maps'), meta({ id: 'none', title: '가운데' })], {}, { apps });
  assert.deepEqual(lay(v), [['일기', ['d1', 'd2']], ['지도', ['m']], ['사진', ['p']], ['', ['none']], ['book', ['b']], ['zoo', ['z']]]); // 부서를 모르는 세션은 제 이름으로 따로 앉는다
});

test('자리는 일하든 쉬든 그대로다: 만든 차례로 앉고, 예약 작업은 맨 뒤다', () => {
  const at = (id, createdAt, more = {}) => meta({ id, title: id, folder: '/x/work/diary', createdAt, ...more }), cron = (id, task) => at(id, 0, { scheduled: true, task });
  const still = lay(chart([at('a', 1), at('b', 2), at('c', 3), cron('r1', 'week'), cron('r2', 'day')]));
  assert.deepEqual(still, [['diary', ['a', 'b', 'c', 'task:day', 'task:week']]]);
  assert.deepEqual(lay(chart([cron('r9', 'day'), at('c', 3, { turnAt: NOW - MIN, lastAt: NOW }), at('b', 2, { asked: true }), cron('r1', 'week'), at('a', 1, { lastAt: NOW - 9 * DAY })])), still); // 새로 돈 예약 작업도 같은 자리다
});

test('이름을 붙인 예약 작업도 맨 뒤에 앉는다', () => {
  const run = meta({ id: 'local_run', title: '밤마다 하는 일', scheduled: true, task: 'night' }), one = meta({ id: 'local_one', title: '맡은 이', createdAt: 5 });
  const chart = buildOffice({ details: new Map([[run, detail()], [one, detail()]]), more: { names: { local_run: { name: '밤 일' } } }, now: NOW });
  assert.deepEqual(chart.teams[0].people.map((p) => p.name), ['맡은 이', '밤 일']);
});

test('더한 것이 있으면 그 차례대로 앉히고, 이끄는 사람을 맨 앞에, 빈자리도 자리에 둔다', () => {
  const who = (name, more = {}) => ({ app: '일기', name, role: `${name}을 맡아요`, ...more });
  const v = chart([meta({ id: 'etc', title: '일기 옮기기', folder: '/x/work/diary', createdAt: 0 }), meta({ id: 'dev' }), meta({ id: 'boss' }), meta({ id: 'plan' })], { names: { plan: who('기획'), boss: who('팀장', { lead: true }), none: who('분석', { empty: true }), dev: who('개발') } }, { apps: [{ name: '일기', folders: ['diary'] }] });
  assert.deepEqual(v.teams[0].people.map((p) => [p.id, p.name, p.lead, p.state]), [['boss', '팀장', true, 'rest'], ['plan', '기획', false, 'rest'], ['none', '분석', false, 'empty'], ['dev', '개발', false, 'rest'], ['etc', '옮기기', false, 'rest']]);
  assert.deepEqual([v.teams.length, v.teams[0].people[2].link, v.teams[0].people[1].role], [1, '', '기획을 맡아요']);
});

test('세션마다 마지막에 움직인 때와 물음, 모델을 준다. 직접 할 일도 준다', () => {
  const v = chart([
    [meta({ id: 'asked', asked: true, lastAt: NOW }), detail({ ask: { at: NOW - MIN, q: '어느 쪽?', options: [{ label: '왼쪽', line: '' }] } })], meta({ id: 'work', turnAt: NOW - 3 * MIN }), meta({ id: 'rest' }),
    [meta({ id: 'stop' }), detail({ stop: { why: 'limit', until: null, at: NOW - 30 * MIN } })], meta({ id: 'permit', turnAt: NOW - HOUR, lastAt: NOW - HOUR, waiting: 'permission' }), meta({ id: 'cron', scheduled: true, task: 'week', lastAt: NOW - 2 * HOUR, asked: true }),
  ], { todo: [{ id: 't', app: '일기', title: '폰에서 써 보기', text: '두 폰에서', at: NOW - DAY, session: 'rest' }] });
  const by = Object.fromEntries(v.teams.flatMap((t) => t.people).map((p) => [p.id, p]));
  assert.deepEqual([by.work.at, by.asked.at, by.stop.at, by.rest.at], [NOW - 3 * MIN, NOW - MIN, NOW - 30 * MIN, NOW - 20 * MIN]);
  assert.deepEqual([by.asked.ask, by.permit.ask], [{ q: '어느 쪽?', why: '', options: [{ label: '왼쪽', line: '', best: false }] }, null]);
  assert.deepEqual([by.work.model, by.work.link, by['task:week'].link], ['Opus 5.6, high', 'claude://claude.ai/epitaxy/work', 'claude://claude.ai/epitaxy/cron']);
  assert.deepEqual(v.todo, [{ id: 't', team: '일기', title: '폰에서 써 보기', text: '두 폰에서', at: NOW - DAY, link: 'claude://claude.ai/epitaxy/rest' }]);
});

/** 답할 것에서 볼 것만: 어떻게 답하는지, 무엇인지 */
const box = (v, ...more) => v.inbox.map((x) => [x.kind, x.id, x.q, ...more.map((k) => x[k])]);
const asks = (id, title, q, more = {}) => [meta({ id, title, folder: `/x/work/${title}`, asked: true }), detail({ ask: { at: NOW - MIN, q, options: [{ label: '왼쪽', line: '빨라요' }, { label: '오른쪽', line: '' }], ...more } })];

test('세션이 제 대화에서 물은 것: 고를 것은 여기서 답하고, 창과 허락과 멈춘 것은 그 세션에 가야 한다', () => {
  const v = chart([asks('a', '글', '어느 쪽?'), asks('b', '그림', '스토어에 올릴까요?'), [meta({ id: 'c', title: '표', folder: '/x/work/표', turnAt: NOW - HOUR, waiting: 'permission', waitAt: NOW - 2 * MIN }), detail()], [meta({ id: 'd', title: '소리', folder: '/x/work/소리' }), detail({ stop: { why: 'error', until: null, at: NOW - MIN } })],
    [meta({ id: 'e', title: '팀원', folder: '/x/work/팀' }), detail({ stop: { why: 'error', until: null, at: NOW - MIN } })], meta({ id: 'f', title: '모르는 물음', folder: '/x/work/모름', asked: true }), asks('g', '모으는 이', '어느 것부터 답할까요?'), meta({ id: 'h', title: '쉼' })],
  { direct: /올릴까요/, boss: { id: 'g', name: '모으는 이' }, names: { e: { app: '팀', name: '팀원', watched: true } } });
  assert.deepEqual(box(v, 'here').sort(), [['go', 'b', '스토어에 올릴까요?', false], ['go', 'c', '허락해 주세요.', false], ['go', 'd', '오류로 멈췄어요. 한마디 하면 이어 가요.', false], ['go', 'f', '답을 기다리고 있어요.', false], ['pick', 'a', '어느 쪽?', true]].sort(), '이끄는 이가 깨울 세션(e)과 모으는 세션(g)은 빼고, 쉬는 세션(h)은 답할 것이 없다');
  const a = v.inbox.find((x) => x.id === 'a'); assert.deepEqual([a.team, a.by, a.options.map((o) => [o.label, o.best]), a.stuck, a.link, a.said], ['글', 'a', [['왼쪽', true], ['오른쪽', false]], true, 'claude://claude.ai/epitaxy/a', null]);
  assert.deepEqual(v.boss, { name: '모으는 이', link: 'claude://claude.ai/epitaxy/g' }); assert.equal(chart([meta()]).boss, null);
});

test('허락 창은 어디에 떠 있어도 보인다: 물음을 올려 둔 세션도, 모으는 세션도', () => {
  const box1 = (id, title) => [meta({ id, title, folder: '/x/work/일기', turnAt: NOW - HOUR, waiting: 'permission', waitAt: NOW - 2 * MIN }), detail()], ask = { q: '어느 쪽?', at: NOW - 5 * MIN };
  const v = chart([box1('lead', '전달자'), box1('boss', '모으는 이')], { asks: [{ id: 'j/1', app: '일기', text: '어느 쪽?', at: NOW - 5 * MIN, by: 'lead', session: 'lead' }], boss: { id: 'boss', name: '모으는 이' }, names: { lead: { app: '일기', name: '전달자', lead: true, ask } } });
  assert.deepEqual(box(v, 'here').sort(), [['go', 'boss', '허락해 주세요.', false], ['go', 'lead', '허락해 주세요.', false], ['pick', 'j/1', '어느 쪽?', true]]);
});

const jobAsk = (id, text, more = {}) => ({ id, app: '일기', text, at: NOW - 5 * MIN, by: 'dev', session: 'lead', ...more });
test('일감으로 물은 것: 고를 것과 까닭으로 나누고, 허락은 모으는 세션에, 손으로 할 것은 그 세션에 이어 준다', () => {
  const say = { say: '1.2판을 심사에 내기', last: '단추 누르기' }, list = [jobAsk('j/1', '어느 쪽?\n- 왼쪽 (추천) | 빨라요\n- 오른쪽 | 예뻐요\n까닭이에요.'), jobAsk('j/2', '올릴까요?\n- 올리기 (추천) | 하루쯤 걸려요\n- 나중에 | 그대로예요', say), jobAsk('j/3', '로그인해 주실래요?', { hands: true, session: 'ops' })];
  const people = [asks('dev', '개발', '제 대화에서도 물은 것?'), meta({ id: 'boss' })], v = chart(people, { asks: list, boss: { id: 'boss', name: '총괄' } });
  assert.deepEqual(box(v, 'say', 'last', 'here', 'link'), [['pick', 'j/1', '어느 쪽?', '', '', true, 'claude://claude.ai/epitaxy/lead'], ['allow', 'j/2', '올릴까요?', say.say, say.last, true, 'claude://claude.ai/epitaxy/lead'], ['go', 'j/3', '로그인해 주실래요?', '', '', true, 'claude://claude.ai/epitaxy/ops']], '일감으로 물은 세션의 물음을 두 번 보이지 않는다');
  assert.deepEqual([v.inbox[0].why, v.inbox[0].options.map((o) => o.label)], ['까닭이에요.', ['왼쪽', '오른쪽']]);
  assert.deepEqual(box(chart(people, { asks: list.slice(1, 2) })), [['go', 'j/2', '올릴까요?']], '모으는 세션이 없으면 물은 쪽에 가서 허락한다');
});

test('문서의 물음과 직접 할 일도 같은 자리에 온다. 멈춘 일이 있는 프로젝트가 먼저고, 같은 프로젝트는 붙어 있다', () => {
  const card = (id, app, more = {}) => ({ id, app, why: '까닭', options: [], answer: undefined, at: '', when: 0, ...more }), project = (name, mine = '') => ({ name, stage: '', now: '지금', mine });
  const v = chart([meta({ id: 'lead', title: '일기', folder: '/x/work/일기' })], { asks: [jobAsk('j/1', '늦은 것?'), jobAsk('j/2', '이른 것?', { at: NOW - HOUR })], todo: [{ id: 'j/3', app: '일기', title: '써 보기', text: '두 폰에서', at: NOW - DAY, session: 'lead' }] },
    { projects: [project('지도', '색 보기'), project('일기')], cards: [card('이름은?', '지도'), card('느낌은?', '모두', { answer: '밝게', when: NOW - MIN }), card('나라는?', '일기'), card('예전 것?', '지도', { answer: '네', when: NOW - DAY })] });
  assert.deepEqual(box(v, 'team', 'stuck'), [['pick', 'j/2', '이른 것?', '일기', true], ['pick', 'j/1', '늦은 것?', '일기', true], ['pick', '나라는?', '나라는?', '일기', false], ['pick', '이름은?', '이름은?', '지도', false], ['pick', '느낌은?', '느낌은?', '모두', false], ['todo', 'mine/지도', '색 보기', '지도', false], ['todo', 'j/3', '써 보기', '일기', false]]);
  assert.deepEqual(v.inbox.find((x) => x.id === '느낌은?').said, { text: '밝게', at: NOW - MIN, got: 0, allow: false, did: '', ok: true }); assert.deepEqual([v.inbox.find((x) => x.id === '나라는?').paper, v.inbox[0].paper], [true, false]); assert.deepEqual([v.inbox.at(-1).why, v.inbox.at(-1).link], ['두 폰에서', 'claude://claude.ai/epitaxy/lead']);
});

test('누른 답: 물은 뒤의 답만 보이고, 물음이 사라진 뒤에도 반 시간은 받았다고 보인다', () => {
  const row = (id, q, more = {}) => ({ id, app: '일기', q, text: '왼쪽', at: NOW - 2 * MIN, got: null, ...more }), said = (rows, list = [jobAsk('j/1', '어느 쪽?')]) => chart([meta()], { asks: list, said: rows }).inbox.map((x) => [x.id, x.kind, x.said && [x.said.text, x.said.got, x.said.allow, x.said.did]]);
  assert.deepEqual(said([row('j/1', '어느 쪽?')]), [['j/1', 'pick', ['왼쪽', 0, false, '']]]); assert.deepEqual(said([row('j/1', '앞의 물음?', { got: NOW - 40 * MIN })]), [['j/1', 'pick', null]]);
  assert.deepEqual(said([row('j/1', '어느 쪽?', { at: NOW - HOUR, got: NOW - 50 * MIN })]), [['j/1', 'pick', null]], '답한 뒤에 다시 물은 것은 새 물음이다');
  assert.deepEqual(said([row('j/1', '어느 쪽?', { got: NOW - MIN, kind: 'todo' })], []), [['j/1', 'todo', ['왼쪽', NOW - MIN, false, '']]]); assert.deepEqual(said([row('j/1', '어느 쪽?', { at: NOW - HOUR, got: NOW - 31 * MIN })], []), []);
  assert.deepEqual(said([row('j/1', '올릴까요?', { allow: true, did: { at: NOW, text: '냈어요' } })], []), [['j/1', 'pick', ['왼쪽', 0, true, '냈어요']]]);
  const mark = (did) => chart([meta()], { said: [row('j/1', '올릴까요?', { allow: true, did })] }).inbox[0].said.ok; assert.deepEqual([mark({ at: NOW, text: '냈어요' }), mark({ at: NOW, text: '못 냈어요', ok: false })], [true, false]);
  assert.deepEqual(said([row('j/1', '가와 나 가운데 어느 쪽?')], [jobAsk('j/1', '`가`와 `나` 가운데 어느 쪽?')]), [['j/1', 'pick', ['왼쪽', 0, false, '']]], '물음의 코드 표시는 보이지 않고 견줄 때도 치지 않는다');
});

test('더한 것이 세션의 모습을 바꿀 수 있다', () => {
  const m = meta({ asked: true }), see = (more) => personOf(m, detail(), { more, now: NOW });
  assert.equal(see({}).state, 'ask');
  const p = see({ app: '일기', name: '개발', job: '지도 돌리기', set: { asked: false } });
  assert.deepEqual([p.team, p.name, p.job, p.state], ['일기', '개발', '지도 돌리기', 'rest']);
});

test('긴 물음도 물음 한 문장, 고를 것, 까닭으로 나뉜다', () => {
  const box = { q: '어디로 할까요?', options: [{ label: '무료 사이트', line: '' }, { label: '도메인', line: '8달러' }] };
  assert.deepEqual(askOf('처리방침을 어디에 실을까요? 추천은 무료예요. 나중에 바꿀 수 있어요.', box), { q: '어디로 할까요?', why: '추천은 무료예요. 나중에 바꿀 수 있어요.', options: [{ label: '무료 사이트', line: '', best: true }, { label: '도메인', line: '8달러', best: false }] });
  assert.deepEqual(askOf('어디에 실을까요?\n- 무료 (추천) | 돈이 안 들어요\n- 도메인 | 8달러예요\n까닭이에요.', box), { q: '어디에 실을까요?', why: '까닭이에요.', options: [{ label: '무료', line: '돈이 안 들어요', best: true }, { label: '도메인', line: '8달러예요', best: false }] });
  assert.deepEqual(askOf('어느 쪽? 왼쪽이 빨라요.', { q: '어느 쪽? 왼쪽이 빨라요.', options: [] }), { q: '어느 쪽?', why: '왼쪽이 빨라요.', options: [] }); // 세션이 물은 것도 한 문장만 앞에 둔다
  assert.deepEqual([askOf('골라 주세요'), askOf(''), askOf('할까요?', { q: '할까요?', options: [{ label: '네' }] })], [{ q: '골라 주세요', why: '', options: [] }, { q: '', why: '', options: [] }, { q: '할까요?', why: '', options: [{ label: '네', line: '', best: false }] }]);
});

test('일감의 물음에도 세션이 마치며 적은 고를 것이 붙는다. 허락 창에는 붙지 않는다', () => {
  const d = detail({ ask: { at: NOW, q: '어느 쪽?', options: [{ label: '왼쪽', line: '빨라요' }, { label: '오른쪽', line: '' }] } }), more = { ask: { q: '왼쪽과 오른쪽 가운데 어느 쪽으로 할까요? 왼쪽을 권해요.', at: NOW } };
  const p = personOf(meta({ asked: true }), d, { more, now: NOW }); assert.deepEqual([p.ask.q, p.ask.why, p.ask.options.map((o) => o.label)], ['어느 쪽?', '왼쪽을 권해요.', ['왼쪽', '오른쪽']]);
  assert.equal(personOf(meta({ ...working, waiting: 'permission' }), d, { more: {}, now: NOW }).ask, null);
});

test('창이 떠 있으면 차례를 시작한 때가 아니라 창이 뜬 때를 보인다', () => {
  const at = (m, d) => personOf(meta({ ...working, ...m }), detail(d), { now: NOW }).at;
  assert.equal(at({ waiting: 'permission', waitAt: NOW - 2 * MIN }), NOW - 2 * MIN);
  assert.equal(at({ waiting: 'input', waitAt: NOW - MIN }, { ask: { at: NOW - HOUR, q: '앞에서 물은 것?', options: [] } }), NOW - MIN);
});

test('프로젝트: 표의 차례와 단계대로, 표에 없는 것은 뒤에, 세션이 없어도 보인다', () => {
  const details = new Map([[meta({ id: 'a', folder: '/x/map' }), detail()], [meta({ id: 'b', folder: '/x/map', lastAt: NOW - MIN }), detail()], [meta({ id: 'c', folder: '/x/none' }), detail()]]), row = (name, stage, mine = '') => ({ name, stage, now: '지금', mine });
  const v = buildOffice({ details, now: NOW, apps: [{ name: '지도', folders: ['map'] }], projects: [row('게임', '닫은 앱'), row('지도', '만드는 중', '색 고르기')] });
  assert.deepEqual(v.projects.map((p) => [p.name, p.stage, p.people, p.link]), [['게임', '닫은 앱', [], ''], ['지도', '만드는 중', ['a', 'b'], 'claude://claude.ai/epitaxy/b'], ['none', '', ['c'], 'claude://claude.ai/epitaxy/c']]);
  assert.deepEqual(v.todo.map((t) => [t.team, t.title, t.link]), [['지도', '색 고르기', 'claude://claude.ai/epitaxy/b']]);
  assert.deepEqual(buildOffice({ details, now: NOW }).projects.map((p) => [p.name, p.stage]).sort(), [['map', ''], ['none', '']]);
  assert.deepEqual(buildOffice({ details, now: NOW, apps: [{ name: '지도', folders: ['map'], shared: true }, { name: '글', shared: true }], projects: [row('글', '함께 하는 일')] }).projects.map((p) => [p.name, p.shared]), [['글', true], ['지도', true], ['none', false]], '함께 쓰는 프로젝트는 설정에서 정한다');
});

test('끝낸 일은 표의 차례대로 다섯 줄까지만 보이고, 표에 없는 프로젝트의 것은 보이지 않는다', () => {
  const items = Array.from({ length: 7 }, (_, i) => ({ day: `12.${20 - i}`, text: `일 ${i}` })), done = [{ name: '지도 앱', items }, { name: '뺀 앱', items }, { name: '날씨 앱', items: items.slice(0, 1) }], seen = (o) => buildOffice({ details: new Map(), now: 0, ...o }).done;
  const out = seen({ projects: [{ name: '날씨 앱' }, { name: '지도 앱' }], done });
  assert.deepEqual(out.map((p) => [p.name, p.items.length]), [['날씨 앱', 1], ['지도 앱', 5]]); assert.equal(out[1].items[0].text, '일 0');
  assert.deepEqual(seen({ done }).map((p) => p.name), ['지도 앱', '뺀 앱', '날씨 앱']); // 표를 쓰지 않으면 적힌 차례대로
  assert.deepEqual(seen({}), []);
});
