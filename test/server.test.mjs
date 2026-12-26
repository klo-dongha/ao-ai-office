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
  const ask = (at, { method = 'GET', headers = {} } = {}) => new Promise((ok, no) => {
    const q = http.request({ host: '127.0.0.1', port: new URL(s.url).port, path: at, method, headers: { host: new URL(s.url).host, ...headers } }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => ok({ status: r.statusCode, body: b, headers: r.headers })); });
    q.on('error', no); q.end();
  });
  return { world, ask, rows: async () => JSON.parse((await ask('/api/rows')).body) };
}

test('페이지와 줄을 준다', async (t) => {
  const { ask, rows } = await open(t);
  for (const [at, type] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/style.css', 'text/css']]) { const r = await ask(at); assert.equal(r.status, 200, at); assert.ok(r.headers['content-type'].startsWith(type)); }
  const v = await rows();
  assert.deepEqual([v.notice, v.rows.map((r) => [r.app, r.name, r.state])], [[], [['app', 'local_a', 'rest']]]);
});

test('이 맥이 아닌 이름으로 온 요청, GET이 아닌 요청, 정해 둔 셋이 아닌 파일은 거절한다', async (t) => {
  const { ask } = await open(t);
  for (const host of ['evil.test', '127.0.0.1', 'localhost:1']) assert.equal((await ask('/api/rows', { headers: { host } })).status, 403, host);
  for (const method of ['POST', 'PUT', 'DELETE', 'HEAD', 'OPTIONS']) assert.equal((await ask('/api/rows', { method })).status, 405, method);
  for (const at of ['/server.mjs', '/../server.mjs', '/..%2fserver.mjs', '/page/app.js', '/index.html', '/constructor', '/__proto__', '/%E0%A4%A']) assert.equal((await ask(at)).status, 404, at);
});

test('다른 사이트가 읽거나 품지 못하게 하고, 밖으로 나가는 길을 막는다', async (t) => {
  const { ask } = await open(t), { headers } = await ask('/');
  assert.match(headers['content-security-policy'], /default-src 'none'.*connect-src 'self'.*frame-ancestors 'none'/);
  assert.deepEqual([headers['access-control-allow-origin'], headers['cross-origin-resource-policy'], headers['cache-control']], [undefined, 'same-origin', 'no-store']);
});

test('요약에 섞인 코드 표시는 뺀다', async (t) => {
  const { world, rows } = await open(t);
  world.sessions = [meta('a', { title: '`main`에 합치기', summary: '`a.ts`를 고쳤어요.' })];
  assert.deepEqual((await rows()).rows.map((r) => [r.name, r.line]), [['main에 합치기', 'a.ts를 고쳤어요.']]);
});

test('앱이 꺼졌거나 모양이 바뀌었거나 읽다가 멈추면 추측하지 않고 말한다', async (t) => {
  const { world, rows } = await open(t);
  world.app = false; assert.deepEqual((await rows()).notice, ['Claude 앱이 꺼져 있어요.']);
  world.trouble = '모양이 바뀜'; let v = await rows(); assert.deepEqual([v.notice, v.rows], [['세션을 읽지 못해요. Claude 앱이 바뀐 것 같아요.'], []]);
  Object.assign(world, { app: true, trouble: null, broken: true }); v = await rows(); assert.deepEqual([v.notice.length, v.rows], [1, []]);
  world.broken = false; v = await rows(); assert.deepEqual([v.notice, v.rows.length], [[], 1]);
});

test('잠깐 사이에 여러 번 물어도 한 번만 읽는다', async (t) => {
  const { world, rows } = await open(t, { keepMs: 60_000 });
  await Promise.all([rows(), rows(), rows()]); await rows();
  assert.equal(world.reads, 1);
});

test('설정 파일로 이름을 붙이고 줄을 더한다. 더하는 쪽이 깨져도 나머지는 보인다', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ao-ai-office-')); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, 'config.json'), JSON.stringify({ root: '..', apps: [{ name: '일기', folders: ['diary'] }], extra: 'more.mjs' }));
  await fs.writeFile(path.join(dir, 'more.mjs'), "export const look = ({ sessions }) => { if (sessions.length > 1) throw new Error('깨짐'); return { names: { local_a: { app: '일기', name: '개발' } }, todo: [{ id: '1', app: '일기', title: '써 보기', at: 1 }], notice: ['알릴 것'] }; };");
  const config = await openConfig(path.join(dir, 'config.json'));
  assert.equal(config.root, path.dirname(dir));
  t.mock.method(console, 'error', () => {});
  const { world, rows } = await open(t, config); let v = await rows();
  assert.deepEqual([v.notice, v.rows.map((r) => [r.group, r.app, r.name, r.line])], [['알릴 것'], [['rest', '일기', '개발', '아직 적어 둔 일이 없어요.'], ['todo', '일기', '', '써 보기']]]);
  world.sessions = [meta('local_a'), meta('b')]; v = await rows();
  assert.deepEqual([v.notice, v.rows.length], [['설정의 extra를 읽지 못해요.'], 2]);
});
