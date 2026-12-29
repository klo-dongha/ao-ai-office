import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { openConfig, startServer } from '../server.mjs';

const NOW = Date.now(), none = { plan: null, recaps: [], ask: null, stop: null, toldAt: 0 };
const meta = (id, more = {}) => ({ id, title: id, folder: '/x/app', model: 'claude-opus-5-6', effort: 'high', archived: false, scheduled: false, task: null, lastAt: NOW, turnAt: null, alive: true, waiting: null, asked: false, shell: false, summary: '', ...more });

async function open(t, more = {}) {
  const world = { app: true, trouble: null, sessions: [meta('local_a')], reads: 0, broken: false };
  const reader = { async list() { world.reads++; if (world.broken) throw new Error('읽다가 멈춤'); return { app: world.app, trouble: world.trouble, sessions: world.sessions }; }, detail: async () => none };
  const s = await startServer({ reader, port: 0, keepMs: 0, ...more });
  t.after(s.close);
  const ask = (at, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: new URL(s.url).port, path: at, method, headers: { host: new URL(s.url).host, ...headers } }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => ok({ status: r.statusCode, body: b, headers: r.headers })); });
    q.on('error', no); q.end(body);
  });
  const send = (at, v, headers = {}) => ask(at, { method: 'POST', body: typeof v === 'string' ? v : JSON.stringify(v), headers: { origin: s.url.slice(0, -1), 'content-type': 'application/json', ...headers } });
  return { world, ask, send, see: async () => { const v = JSON.parse((await ask('/api/office')).body); return { ...v, people: v.teams.flatMap((x) => x.people) }; } };
}

test('페이지와 조직도를 준다', async (t) => {
  const { ask, see } = await open(t);
  for (const [at, type] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/dom.js', 'text/javascript'], ['/papers.js', 'text/javascript'], ['/inbox.js', 'text/javascript'], ['/plan.js', 'text/javascript'], ['/style.css', 'text/css']]) { const r = await ask(at); assert.equal(r.status, 200, at); assert.ok(r.headers['content-type'].startsWith(type)); }
  const v = await see();
  assert.deepEqual([v.has, v.projects.map((p) => [p.name, p.stage, p.people])], [{ me: false, docs: false }, [['app', '', ['local_a']]]]);
  assert.deepEqual([v.notice, v.inbox, v.todo, v.people.map((p) => [p.team, p.name, p.state])], [[], [], [], [['app', 'local_a', 'rest']]]);
});

test('이 맥이 아닌 이름으로 온 요청, 정하지 않은 방법, 정해 두지 않은 파일은 거절한다', async (t) => {
  const { ask } = await open(t);
  for (const host of ['evil.test', '127.0.0.1', 'localhost:1']) assert.equal((await ask('/api/office', { headers: { host } })).status, 403, host);
  for (const method of ['POST', 'PUT', 'DELETE', 'HEAD', 'OPTIONS']) assert.equal((await ask('/api/office', { method })).status, 405, method);
  for (const at of ['/server.mjs', '/../server.mjs', '/..%2fserver.mjs', '/page/app.js', '/index.html', '/constructor', '/__proto__', '/%E0%A4%A']) assert.equal((await ask(at)).status, 404, at);
});

test('다른 사이트가 읽거나 품지 못하게 하고, 밖으로 나가는 길을 막는다', async (t) => {
  const { ask } = await open(t), { headers } = await ask('/');
  assert.match(headers['content-security-policy'], /default-src 'none'.*connect-src 'self'.*frame-ancestors 'none'/);
  assert.deepEqual([headers['access-control-allow-origin'], headers['cross-origin-resource-policy'], headers['cache-control']], [undefined, 'same-origin', 'no-store']);
});

test('요약에 섞인 코드 표시는 뺀다', async (t) => {
  const { world, see } = await open(t);
  world.sessions = [meta('a', { title: '`main`에 합치기', summary: '`a.ts`를 고쳤어요.' })];
  assert.deepEqual((await see()).people.map((p) => [p.name, p.line]), [['main에 합치기', 'a.ts를 고쳤어요.']]);
});

test('앱이 꺼졌거나 모양이 바뀌었거나 읽다가 멈추면 추측하지 않고 말한다', async (t) => {
  const { world, see } = await open(t);
  world.app = false; assert.deepEqual((await see()).notice, ['Claude 앱이 꺼져 있어요.']);
  world.trouble = '모양이 바뀜'; let v = await see(); assert.deepEqual([v.notice, v.people], [['세션을 읽지 못해요. Claude 앱이 바뀐 것 같아요.'], []]);
  Object.assign(world, { app: true, trouble: null, broken: true }); v = await see(); assert.deepEqual([v.notice.length, v.people], [1, []]);
  world.broken = false; v = await see(); assert.deepEqual([v.notice, v.people.length], [[], 1]);
});

test('잠깐 사이에 여러 번 물어도 한 번만 읽는다', async (t) => {
  const { world, see } = await open(t, { keepMs: 60_000 });
  await Promise.all([see(), see(), see()]); await see();
  assert.equal(world.reads, 1);
});

test('설정 파일로 부서를 정하고, 빼고, 더한다. 더하는 쪽이 깨져도 나머지는 보인다', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ao-ai-office-')); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'config.json'), JSON.stringify({ root: '..', apps: [{ name: '일기', folders: ['diary'] }], hide: ['버릴 것'], extra: 'more.mjs', done: 'done.md' })); await fs.writeFile(path.join(dir, 'done.md'), '# 끝낸 일\n\n## 일기\n- 12-28 첫 화면을 그림\n');
  await fs.writeFile(path.join(dir, 'more.mjs'), "export const look = ({ sessions }) => { if (sessions.length > 1) throw new Error('깨짐'); return { names: { local_a: { app: '일기', name: '개발' } }, todo: [{ id: '1', app: '일기', title: '써 보기', at: 1 }], notice: ['알릴 것'] }; };");
  const config = await openConfig(path.join(dir, 'config.json'));
  assert.equal(config.root, path.dirname(dir));
  t.mock.method(console, 'error', () => {});
  const { world, see } = await open(t, config); let v = await see();
  assert.deepEqual([v.notice, v.people.map((p) => [p.team, p.name, p.line]), v.todo.map((x) => [x.team, x.title])], [['알릴 것'], [['일기', '개발', '아직 적어 둔 일이 없어요.']], [['일기', '써 보기']]]); assert.deepEqual(v.done, [{ name: '일기', items: [{ day: '12.28', text: '첫 화면을 그림' }] }]);
  world.sessions = [meta('local_a'), meta('b'), meta('c', { title: '버릴 것' })]; v = await see();
  assert.deepEqual([v.notice, v.people.map((p) => p.id)], [['설정의 extra를 읽지 못해요.'], ['b', 'local_a']]);
});

test('설정에 적은 아이콘을 앱의 이름으로 준다. 없는 파일과 그림이 아닌 것은 건너뛴다', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ao-ai-office-')), app = (name, icon) => ({ name, folders: [name], icon }); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'a.PNG'), 'png'); await fs.writeFile(path.join(dir, 'b.svg'), '<svg/>'); await fs.writeFile(path.join(dir, 'c.txt'), '비밀'); await fs.writeFile(path.join(dir, 'config.json'), JSON.stringify({ apps: [app('일기', 'a.PNG'), app('지도', 'b.svg'), app('글', 'c.txt'), app('빈 것', 'd.png'), app('안 적음')] }));
  const { ask } = await open(t, await openConfig(path.join(dir, 'config.json'))), url = (type, text) => `data:image/${type};base64,${Buffer.from(text).toString('base64')}`;
  assert.deepEqual(JSON.parse((await ask('/api/icons')).body), { 일기: url('png', 'png'), 지도: url('svg+xml', '<svg/>') });
  assert.deepEqual(JSON.parse((await (await open(t)).ask('/api/icons')).body), {}, '설정이 없으면 비어 있다');
});

/** 문서가 든 폴더 하나와 그것을 읽는 화면 */
async function withPapers(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ao-ai-office-')); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const put = (name, text) => fs.writeFile(path.join(dir, name), text), read = (name) => fs.readFile(path.join(dir, name), 'utf8');
  await put('projects.md', '| 프로젝트 | 단계 | 지금 | 직접 할 일 |\n|---|---|---|---|\n| 지도 | 만드는 중 | 그리는 중 | 색 고르기 |\n'); await put('me.md', '# 나\n\n## 바라는 것\n- 빨리'); await put('asks.md', '# 물음\n\n## 할까요?\n- 프로젝트: 지도\n- 고르기: 네 (추천) | 해요\n- 고르기: 아니요 | 안 해요\n'); await put('config.mjs', 'export const saved = 1;');
  await put('config.json', JSON.stringify({ root: '.', projects: 'projects.md', about: 'me.md', questions: 'asks.md', docs: [{ group: '함께', path: 'me.md' }] }));
  return { ...(await open(t, await openConfig(path.join(dir, 'config.json')))), put, read };
}

test('설정에 적은 문서로 프로젝트, 나에 대해, 공통 문서를 보인다', async (t) => {
  const { ask, see } = await withPapers(t), v = await see(), of = async (at) => JSON.parse((await ask(at)).body);
  assert.deepEqual([v.has, v.projects.map((p) => [p.name, p.stage, p.now, p.mine, p.people])], [{ me: true, docs: true }, [['지도', '만드는 중', '그리는 중', '색 고르기', []], ['app', '', '', '', ['local_a']]]]);
  assert.deepEqual(v.inbox.map((x) => [x.kind, x.id, x.team, x.here]), [['pick', '할까요?', '지도', true], ['todo', 'mine/지도', '지도', false]], '답을 받을 곳을 정하지 않았으면 문서의 물음만 여기서 답한다');
  assert.deepEqual((await of('/api/me')).questions.map((q) => [q.id, q.options.length]), [['할까요?', 2]]); assert.deepEqual((await of('/api/docs')).map((d) => d.id), ['me.md']);
  assert.match((await of('/api/doc?id=me.md')).text, /바라는 것/); assert.equal((await ask('/api/doc?id=asks.md')).status, 404); assert.equal((await ask('/api/doc')).status, 404);
});

test('화면에서 고른 답과 고친 문서를 적는다. 그 사이에 바뀌었으면 409다', async (t) => {
  const { ask, send, see, read, put } = await withPapers(t);
  assert.equal((await send('/api/answer', { id: '할까요?', text: '네' })).status, 200); assert.match(await read('asks.md'), /- 답: 네 \(\d+월 \d+일 \d\d:\d\d\)/); assert.equal((await see()).inbox[0].said.text, '네');
  assert.equal((await send('/api/answer', { id: '없는 것?', text: '네' })).status, 404);
  await put('asks.md', '# 물음\n\n## `링`의 색은?\n- 프로젝트: 지도\n'); const [x] = (await see()).inbox; assert.equal(x.id, '링의 색은?'); assert.equal((await send('/api/answer', { id: x.id, q: x.q, text: '금색' })).status, 200, '코드 표시를 떼고 보인 물음에도 답한다'); assert.match(await read('asks.md'), /## `링`의 색은\?\n- 프로젝트: 지도\n- 답: 금색/);
  const { at } = JSON.parse((await ask('/api/doc?id=me.md')).body);
  assert.equal((await send('/api/doc', { id: 'me.md', text: '# 새로 적은 나', at })).status, 200); assert.equal(await read('me.md'), '# 새로 적은 나\n');
  await put('me.md', '다른 세션'); assert.equal((await send('/api/doc', { id: 'me.md', text: 'x', at })).status, 409); assert.equal(await read('me.md'), '다른 세션');
});

test('답할 것에 누른 답은 받을 곳에 넘긴다. 그사이 바뀐 물음과 여기서 답할 수 없는 것은 넘기지 않는다', async (t) => {
  const got = [], ask = (id, text, more = {}) => ({ id, app: '일기', text, at: NOW - 60_000, by: 'local_a', session: 'local_a', ...more }), asks = [ask('j/1', '`가`와 `나` 가운데 어느 쪽?\n- 가 (추천) | 빨라요\n- 나 | 예뻐요'), ask('j/2', '올릴까요?\n- 올리기 (추천) | 하루쯤 걸려요\n- 나중에 | 그대로예요', { say: '1.2판 올리기', last: '누르기' })];
  const { world, send, see } = await open(t, { keepMs: 60_000, look: () => ({ asks, said: got, boss: { id: 'boss', name: '모으는 이' }, todo: [{ id: 'j/3', app: '일기', title: '써 보기', at: 1 }] }), answered: async (row) => { got.push({ ...row, at: Date.now(), got: null }); } });
  world.sessions = [meta('local_a'), meta('b', { folder: '/x/map', turnAt: NOW, waiting: 'permission' })]; const inbox = async () => (await see()).inbox, row = ({ at: _, got: __, ...r }) => r;
  assert.deepEqual((await inbox()).map((x) => [x.id, x.kind, x.said]), [['j/1', 'pick', null], ['j/2', 'allow', null], ['b', 'go', null], ['j/3', 'todo', null]]);
  assert.equal((await send('/api/answer', { id: 'j/1', q: '가와 나 가운데 어느 쪽?', text: ' 나 ' })).status, 200); assert.deepEqual(row(got[0]), { id: 'j/1', q: '가와 나 가운데 어느 쪽?', app: '일기', kind: 'pick', text: '나' }); assert.equal((await inbox())[0].said.text, '나', '적은 뒤에는 새로 읽는다');
  for (const [name, v, status] of [['앞의 물음', { id: 'j/1', q: '다른 물음?', text: '나' }, 409], ['없는 것', { id: 'j/9', q: '?', text: '나' }, 404], ['빈 답', { id: 'j/1', q: '가와 나 가운데 어느 쪽?', text: ' ' }, 409], ['창이 떠 있는 것', { id: 'b', q: '허락해 주세요.', text: '네' }, 409], ['허락', { id: 'j/2', q: '올릴까요?', text: '올리기' }, 409], ['글로 쓴 허락', { id: 'j/2', q: '올릴까요?', text: '네, 올려 주세요' }, 409]]) assert.equal((await send('/api/answer', v)).status, status, name);
  assert.equal(got.length, 1); assert.equal((await send('/api/answer', { id: 'j/2', q: '올릴까요?', text: '나중에' })).status, 200); assert.equal((await send('/api/answer', { id: 'j/3', q: '써 보기', text: '했어요' })).status, 200); assert.deepEqual(got.slice(1).map((r) => [r.id, r.kind, r.text]), [['j/2', 'allow', '나중에'], ['j/3', 'todo', '했어요']]);
});

test('다른 사이트가 보낸 것, 글의 모양이 다른 것, 너무 큰 것은 적지 않는다', async (t) => {
  const { ask, send, read } = await withPapers(t), was = await read('asks.md'), good = { id: '할까요?', text: '네' };
  for (const [name, v, headers] of [['다른 사이트', good, { origin: 'https://evil.test' }], ['다른 포트', good, { origin: 'http://localhost:1' }], ['출처를 감춤', good, { origin: 'null' }], ['몰래 보낼 수 있는 종류', good, { 'content-type': 'text/plain' }], ['깨진 글', '{', {}], ['글이 아닌 것', { id: 1, text: [] }, {}], ['빈 것', 'null', {}], ['너무 큰 것', { id: '할까요?', text: 'x'.repeat(1_100_000) }, {}]]) assert.equal((await send('/api/answer', v, headers)).status, 400, name);
  assert.equal((await ask('/api/answer', { method: 'POST', body: JSON.stringify(good), headers: { 'content-type': 'application/json' } })).status, 400, '출처가 없음');
  assert.equal((await send('/api/answer', good, { host: 'evil.test' })).status, 403); assert.equal((await send('/api/office', good)).status, 405); assert.equal((await send('/constructor', good)).status, 405); assert.equal((await ask('/api/answer')).status, 404);
  assert.equal(await read('asks.md'), was);
});
