import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fakeHome, tool, plan, wrap, text, human, woken, result, broken, steps } from './fake-home.mjs';

const home = async (t) => { const h = await fakeHome(); t.after(h.cleanup); return h; };
const only = async (r) => { const l = await r.list(); return { ...l, one: l.sessions[0] }; };

test('일하는 중인 세션은 turnAt이 있다', async (t) => {
  const h = await home(t);
  await h.session('local_a', { turnOpenAt: 1000 });
  await h.session('local_b');
  const { sessions } = await h.reader().list();
  const at = Object.fromEntries(sessions.map((s) => [s.id, s.turnAt]));
  assert.deepEqual(at, { local_a: 1000, local_b: null });
});

test('알림으로 저절로 시작한 차례도 일하는 중이다. 앱은 그때 turnOpenAt을 적지 않는다', async (t) => {
  const h = await home(t), shell = (ppid) => h.processes.push({ pid: 900 + ppid, ppid, command: '/bin/zsh -c source /x/.claude/shell-snapshots/snap.sh && eval build' });
  await h.session('local_woken', { lastTurnEdgeAt: 5000 }); await h.live(31, 'local_woken', { status: 'busy', statusUpdatedAt: 4000 });
  await h.session('local_fresh', { lastTurnEdgeAt: 5000 }); await h.live(32, 'local_fresh', { status: 'busy', statusUpdatedAt: 6000 }); // 앱이 아직 적지 못한 1초 남짓
  await h.session('local_asks', { lastTurnEdgeAt: 5000 }); await h.live(33, 'local_asks', { status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: 5500 });
  await h.session('local_idle', { lastTurnEdgeAt: 5000 }); await h.live(34, 'local_idle', { status: 'idle', statusUpdatedAt: 5000 }); shell(34); // 켜 둔 명령만 돈다
  await h.session('local_said', { turnOpenAt: 3000, lastTurnEdgeAt: 5000 }); await h.live(35, 'local_said', { status: 'busy', statusUpdatedAt: 9000 });
  await h.session('local_gone', { lastTurnEdgeAt: 5000 }); await h.dead(36, 'local_gone', { status: 'busy', statusUpdatedAt: 5000 });
  const at = Object.fromEntries((await h.reader().list()).sessions.map((s) => [s.id, s.turnAt]));
  assert.deepEqual(at, { local_woken: 5000, local_fresh: 6000, local_asks: 5500, local_idle: null, local_said: 3000, local_gone: null });
});

test('알림으로 저절로 깨어난 하위 에이전트가 일하면 그 세션도 일하는 중이다. 그때 status는 idle이다', async (t) => {
  const h = await home(t), now = Math.floor(Date.now() / 1000) * 1000, ago = (m) => now - m * 60_000; let pid = 40;
  const open = async (id, helper, { alive = true } = {}) => {
    await h.session(`local_${id}`, { lastTurnEdgeAt: ago(50) }); await h.helper(`cli-local_${id}`, 'a1', helper);
    if (alive) await h.live(++pid, `local_${id}`, { statusUpdatedAt: ago(50), startedAt: ago(60) });
  };
  await open('long', { at: ago(40), wrote: ago(12) }); // 10분짜리 명령을 돌리는 동안은 적을 것이 없다
  await open('woke', { at: ago(20), wrote: ago(1) });
  await open('done', { at: ago(20), wrote: ago(1), finished: true });
  await open('stuck', { at: ago(40), wrote: ago(20) }); h.processes.push({ pid: 900, ppid: pid, command: '/bin/zsh -c source /x/.claude/shell-snapshots/snap.sh && eval watch' }); // 그보다 오래 조용하면 끊긴 것이다. 늘 켜 둔 명령이 있어도 그렇다
  await open('before', { at: ago(70), wrote: ago(1) }); // 프로세스가 켜지기 전에 시작한 것은 그때 함께 끊겼다
  await open('gone', { at: ago(20), wrote: ago(1) }, { alive: false });
  const at = Object.fromEntries((await h.reader().list()).sessions.map((s) => [s.id.slice(6), s.turnAt]));
  assert.deepEqual(at, { long: ago(40), woke: ago(20), done: null, stuck: null, before: null, gone: null });
});

test('하위 에이전트가 멈추고 깨어나는 것을 볼 때마다 안다', async (t) => {
  const h = await home(t), at = Math.floor(Date.now() / 1000) * 1000, r = h.reader(), cli = 'cli-local_a', look = async () => (await only(r)).one.turnAt;
  await h.session('local_a'); await h.live(41, 'local_a', { startedAt: at - 60_000 });
  assert.equal(await look(), null);
  await h.helper(cli, 'a1', { at }); assert.equal(await look(), at);
  await h.helper(cli, 'a1', { at: at + 1000, finished: true }); assert.equal(await look(), null);
  await h.helper(cli, 'a1', { at: at + 2000 }); await h.helper(cli, 'a2', { at: at + 3000 }); assert.equal(await look(), at + 2000); // 먼저 깨어난 쪽부터 센다
});

test('제목이 없으면 폴더 이름', async (t) => {
  const h = await home(t);
  await h.session('local_a', { title: undefined, cwd: '/x/my-app' });
  assert.equal((await only(h.reader())).one.title, 'my-app');
});

test('살아 있는 세션의 허락 창과 물음 창만 본다', async (t) => {
  const h = await home(t);
  for (const id of ['local_a', 'local_b', 'local_c', 'local_d']) await h.session(id);
  await h.live(11, 'local_a', { status: 'waiting', waitingFor: 'permission prompt' });
  await h.live(12, 'local_b', { status: 'waiting', waitingFor: 'input needed' });
  await h.dead(13, 'local_c', { status: 'waiting', waitingFor: 'permission prompt' });
  await h.live(14, 'local_d', { status: 'busy' });
  const by = Object.fromEntries((await h.reader().list()).sessions.map((s) => [s.id, [s.waiting, s.alive]]));
  assert.deepEqual(by, { local_a: ['permission', true], local_b: ['input', true], local_c: [null, false], local_d: [null, true] });
});

test('창이 뜬 때를 안다. 차례를 시작한 때가 아니다', async (t) => {
  const h = await home(t), turn = { turnOpenAt: 3000, lastTurnEdgeAt: 5000 };
  await h.session('local_a', turn); await h.live(11, 'local_a', { status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: 9000 });
  await h.session('local_b', turn); await h.live(12, 'local_b', { status: 'waiting', waitingFor: 'input needed', statusUpdatedAt: 8000 });
  await h.session('local_c', turn); await h.live(13, 'local_c', { status: 'busy', statusUpdatedAt: 9000 });
  await h.session('local_d', turn); await h.dead(14, 'local_d', { status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: 9000 });
  const by = Object.fromEntries((await h.reader().list()).sessions.map((s) => [s.id, [s.turnAt, s.waitAt]]));
  assert.deepEqual(by, { local_a: [3000, 9000], local_b: [3000, 8000], local_c: [3000, null], local_d: [3000, null] });
});

test('뒤에서 도는 명령을 안다', async (t) => {
  const h = await home(t);
  await h.session('local_a'); await h.session('local_b');
  await h.live(21, 'local_a'); await h.live(22, 'local_b');
  h.processes.push({ pid: 90, ppid: 21, command: '/bin/zsh -c source /x/.claude/shell-snapshots/snap.sh && eval build' }, { pid: 91, ppid: 22, command: '/bin/sh -c some mcp server' });
  const by = Object.fromEntries((await h.reader().list()).sessions.map((s) => [s.id, s.shell]));
  assert.deepEqual(by, { local_a: true, local_b: false });
});

test('앱이 켜져 있는지 안다', async (t) => {
  const h = await home(t);
  await h.session('local_a');
  assert.equal((await h.reader().list()).app, true);
  h.processes.length = 0;
  assert.equal((await h.reader().list()).app, false);
});

test('반쯤 쓰인 세션 파일은 앞의 값을 쓴다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a', { title: '처음 제목' });
  await r.list();
  await h.write(h.file('local_a'), '{"sess');
  const l = await only(r);
  assert.equal(l.one.title, '처음 제목');
  assert.equal(l.trouble, null);
  await h.session('local_a', { title: '다음 제목' });
  assert.equal((await only(r)).one.title, '다음 제목');
});

test('지운 세션은 사라진다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a'); await h.session('local_b');
  await r.list();
  await fs.rm(h.file('local_a'));
  assert.deepEqual((await r.list()).sessions.map((s) => s.id), ['local_b']);
});

test('모양이 바뀌면 추측하지 않고 말한다', async (t) => {
  const h = await home(t);
  assert.equal(typeof (await h.reader().list()).trouble, 'string', '파일이 하나도 없음');
  await h.session('local_a');
  assert.equal((await h.reader().list()).trouble, null);
  await h.session('local_b', { drop: ['lastActivityAt'] });
  assert.equal((await h.reader().list()).trouble, null, '하나만 이상하면 그 세션만 덜 보인다');
  for (let i = 0; i < 20; i++) await h.session(`local_old${i}`);
  for (let i = 0; i < 6; i++) await h.session(`local_new${i}`, { drop: ['cwd'] });
  assert.equal(typeof (await h.reader().list()).trouble, 'string', '앱이 새로 쓴 파일들에 있어야 할 항목이 없음. 옛 파일이 많아도 알아챈다');
});

test('대화를 비웠거나 막 연 세션은 대화 번호가 없다. 그래도 나머지는 그대로 읽는다', async (t) => {
  const h = await fakeHome(); t.after(h.cleanup);
  await h.session('local_a'); await h.session('local_b', { drop: ['cliSessionId'], turnOpenAt: 5 });
  const r = h.reader(), l = await r.list();
  assert.equal(l.trouble, null);
  assert.equal(l.sessions.find((s) => s.id === 'local_b').turnAt, 5);
  assert.deepEqual(await r.detail('local_b'), { plan: null, recaps: [], ask: null, stop: null, okAt: 0, toldAt: 0 });
  await h.session('local_a', { drop: ['cliSessionId'] });
  assert.equal(typeof (await r.list()).trouble, 'string', '어느 파일에도 없으면 모양이 바뀐 것');
});

test('할 일은 items에 advance, done, start를 차례로 얹은 모습이다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await h.say('cli-local_a', plan({ items: steps(['가', 'in_progress'], ['나', 'pending'], ['다', 'pending'], ['라', 'pending']) }));
  const now = async () => (await r.detail('local_a')).plan.steps.map((s) => s.state);
  await r.list();
  assert.deepEqual(await now(), ['now', 'next', 'next', 'next']);
  await h.say('cli-local_a', plan({ advance: true }));
  assert.deepEqual(await now(), ['done', 'now', 'next', 'next']);
  await h.say('cli-local_a', plan({ done: [2], start: 4 }));
  assert.deepEqual(await now(), ['done', 'done', 'next', 'now']);
  await h.say('cli-local_a', plan({ done: [3] }), plan({ advance: true }));
  assert.deepEqual(await now(), ['done', 'done', 'done', 'done']);
  assert.equal((await r.detail('local_a')).plan.steps[0].text, '가');
});

test('마무리 뒤에는 모두 끝냄이고 물음이 남는다. 사람이 말하면 물음이 사라진다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await h.say('cli-local_a', plan({ items: steps(['가', 'in_progress'], ['나', 'pending']) }), wrap({ recap: '다 했어요. 나머지는 이래요.', ask: '무엇부터 할까요?', actions: [{ label: '가', line: '가부터 해요' }, { label: '나' }] }));
  await r.list();
  let d = await r.detail('local_a');
  assert.deepEqual(d.plan.steps.map((s) => s.state), ['done', 'done']);
  assert.equal(d.ask.q, '무엇부터 할까요?');
  assert.deepEqual(d.ask.options, [{ label: '가', line: '가부터 해요' }, { label: '나', line: '' }]);
  assert.equal(d.recaps[0].text, '다 했어요. 나머지는 이래요.');
  await h.say('cli-local_a', result('t9'), human('가부터 해 줘'));
  d = await r.detail('local_a');
  assert.equal(d.ask, null);
});

test('앱이 스스로 넣은 알림은 사람의 말이 아니다. 남겨 둔 물음이 그대로 있다', async (t) => {
  const h = await home(t), r = h.reader(), note = (s, at) => ({ ...human(s, at), origin: undefined });
  await h.session('local_a'); await r.list();
  await h.say('cli-local_a', human('해 줘', 1000), wrap({ recap: '했어요.', ask: '넘길까요?' }));
  await h.say('cli-local_a', note('<system-reminder>\nThe session "시험" you started finished', 5000), note([{ type: 'text', text: '[Request interrupted by user]' }], 6000));
  let d = await r.detail('local_a'); assert.deepEqual([d.ask.q, d.toldAt], ['넘길까요?', 1000]);
  await h.say('cli-local_a', note('응', 7000)); d = await r.detail('local_a'); assert.deepEqual([d.ask, d.toldAt], [null, 7000]); // 옛 기록에는 누구의 말인지 적혀 있지 않다
});

test('마지막으로 새 말을 들은 때를 안다. 명령이 끝났다는 알림과 요약은 새 말이 아니다', async (t) => {
  const h = await home(t), r = h.reader(), told = async () => (await r.detail('local_a')).toldAt;
  await h.session('local_a'); await r.list(); assert.equal(await told(), 0);
  await h.say('cli-local_a', human('해 줘', 1000)); assert.equal(await told(), 1000);
  await h.say('cli-local_a', result('t1'), woken('task-notification', 2000), { ...human('앞선 대화의 요약', 2500), origin: undefined, isCompactSummary: true }); assert.equal(await told(), 1000);
  await h.say('cli-local_a', woken('peer', 3000)); assert.equal(await told(), 3000); // 다른 세션이 일을 맡겼다
});

test('물음 창은 답할 때까지 물음으로 남는다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await h.say('cli-local_a', tool('AskUserQuestion', { questions: [{ question: '어느 쪽이 좋아요?', options: [{ label: '왼쪽', description: '넓어요' }] }] }, { id: 'q1' }));
  await r.list();
  assert.deepEqual((await r.detail('local_a')).ask.options, [{ label: '왼쪽', line: '넓어요' }]);
  await h.say('cli-local_a', result('q1'));
  assert.equal((await r.detail('local_a')).ask, null);
});

test('요약은 새것부터 여섯', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await h.say('cli-local_a', ...Array.from({ length: 8 }, (_, i) => wrap({ recap: `요약 ${i + 1}` })));
  await r.list();
  assert.deepEqual((await r.detail('local_a')).recaps.map((x) => x.text), ['요약 8', '요약 7', '요약 6', '요약 5', '요약 4', '요약 3']);
});

test('마지막 답이 오류일 때만 멈춘 것이다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await h.say('cli-local_a', text('하는 중'), broken('rate_limit', { quotaLimits: { resetsAt: 1797962400, rateLimitType: 'seven_day' } }));
  await r.list();
  let { stop } = await r.detail('local_a');
  assert.deepEqual([stop.why, stop.until, stop.model], ['limit', 1797962400000, null]);
  await h.say('cli-local_a', broken('rate_limit', { quotaLimits: { resetsAt: 1797962400, rateLimitType: 'seven_day_sonnet' } }));
  assert.equal((await r.detail('local_a')).stop.model, 'sonnet'); // Sonnet에만 걸린 한도
  const at = Date.parse('2026-12-25T09:00:00Z');
  await h.say('cli-local_a', human('이어서 해 줘'), text('이어서 할게요', at));
  assert.deepEqual([(await r.detail('local_a')).stop, (await r.detail('local_a')).okAt], [null, at]); // 답을 받은 때
  await h.say('cli-local_a', broken('server_error'));
  ({ stop } = await r.detail('local_a'));
  assert.deepEqual([stop.why, stop.until], ['error', null]);
});

test('프로세스가 죽어 끊긴 것도 오류로 멈춘 것이다', async (t) => {
  const h = await home(t);
  await h.session('local_a', { error: 'Claude Code process exited with code 143', errorAt: 5000 });
  const r = h.reader(); await r.list();
  assert.deepEqual((await r.detail('local_a')).stop, { why: 'error', until: null, at: 5000 });
  await h.session('local_a'); await r.list(); // 앱은 다시 잘 돌면 표시를 지운다
  assert.equal((await r.detail('local_a')).stop, null);
});

test('쓰이는 도중의 반쪽 줄은 다음에 읽는다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await h.say('cli-local_a', plan({ items: steps(['가', 'in_progress'], ['나', 'pending']) }));
  await r.list(); await r.detail('local_a');
  const line = JSON.stringify(plan({ advance: true })) + '\n';
  await h.append('cli-local_a', line.slice(0, 120));
  assert.equal((await r.detail('local_a')).plan.steps[0].state, 'now');
  await h.append('cli-local_a', line.slice(120));
  assert.equal((await r.detail('local_a')).plan.steps[0].state, 'done');
});

test('큰 기록은 끝에서 거꾸로 넓혀 찾는다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  const filler = (mb) => (JSON.stringify(result('x', '가'.repeat(100_000))) + '\n').repeat(Math.ceil((mb * 1e6) / 300_000));
  await h.append('cli-local_a', filler(20));
  await h.say('cli-local_a', plan({ items: steps(['멀리 있는 일', 'in_progress']) }));
  await h.append('cli-local_a', filler(6));
  await r.list();
  assert.equal((await r.detail('local_a')).plan.steps[0].text, '멀리 있는 일');
});

test('하위 에이전트의 줄은 뺀다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await h.say('cli-local_a', plan({ items: steps(['남의 일', 'in_progress']) }, { record: { isSidechain: true } }));
  await r.list();
  assert.equal((await r.detail('local_a')).plan, null);
});

test('대화 기록이 아직 없어도 괜찮다', async (t) => {
  const h = await home(t), r = h.reader();
  await h.session('local_a');
  await r.list();
  assert.deepEqual(await r.detail('local_a'), { plan: null, recaps: [], ask: null, stop: null, okAt: 0, toldAt: 0 });
  await h.say('cli-local_a', wrap({ recap: '이제 있어요.' }));
  assert.equal((await r.detail('local_a')).recaps.length, 1);
});

test('답을 기다리는 표시와 그때를 읽는다', async (t) => {
  const h = await home(t); await h.session('local_a', { standingAsk: { at: 7000, id: 'x' } }); await h.session('local_b');
  const by = Object.fromEntries((await h.reader().list()).sessions.map((s) => [s.id, [s.asked, s.askedAt]]));
  assert.deepEqual(by, { local_a: [true, 7000], local_b: [false, null] });
});

test('앱이 차례를 요약하며 적은 할 것을 읽는다. 마지막 말의 요약이 아니면 모르는 것이다', async (t) => {
  const h = await home(t), sum = (needs_action, of) => ({ postTurnSummary: { status_detail: '했어요', needs_action }, postTurnSummaryFor: of, lastAssistantUuid: 'm2' });
  await h.session('local_a', sum('로그인하기', 'm2')); await h.session('local_b', sum('', 'm2')); await h.session('local_c', sum('', 'm1')); await h.session('local_d');
  assert.deepEqual(Object.fromEntries((await h.reader().list()).sessions.map((s) => [s.id, s.needs])), { local_a: '로그인하기', local_b: '', local_c: null, local_d: null });
});
