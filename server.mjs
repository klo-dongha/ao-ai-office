// ao-ai office. 이 맥에서 도는 Claude 세션을 프로젝트마다 한눈에 보여 준다.
// 이 맥 안에서만 열리고, 밖으로 아무것도 보내지 않는다. 세션은 읽기만 한다. 쓰는 것은 설정에 적은 문서뿐이다(papers.mjs).
// 켜는 법: node server.mjs [--open] [--port 4748] [--config 설정.json]
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { buildOffice, pick } from './office.mjs';
import { Clash, openPapers } from './papers.mjs';
import { createReader } from './sessions.mjs';

const PAGE = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/dom.js': ['dom.js', 'text/javascript'], '/papers.js': ['papers.js', 'text/javascript'], '/plan.js': ['plan.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] }; // 내주는 파일은 이것뿐이다
const BIG = 1_000_000; // 받는 글의 끝
const HEAD = {
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/** 설정 파일. 자리는 모두 설정 파일에서부터 적는다. 무엇을 적는지는 README에 있다 */
export async function openConfig(file) {
  const at = (p) => (p ? path.resolve(path.dirname(path.resolve(file)), p) : ''), c = JSON.parse(await fs.readFile(file, 'utf8')), extra = c.extra ? await import(pathToFileURL(at(c.extra))) : {};
  return {
    apps: c.apps ?? [], hide: c.hide ?? [], root: at(c.root), look: extra.look ?? null,
    papers: openPapers({ root: at(c.root), projects: at(c.projects), about: at(c.about), questions: at(c.questions), docs: (c.docs ?? []).map((d) => ({ ...d, path: at(d.path) })), saved: extra.saved ?? null }),
  };
}

/** 화면이 보낸 글. 다른 사이트가 몰래 보낸 것은 받지 않는다 */
async function bodyOf(req) {
  if (req.headers.origin !== `http://${req.headers.host}` || !/^application\/json\b/.test(req.headers['content-type'] ?? '')) return null;
  const parts = []; let size = 0;
  for await (const c of req) { size += c.length; if (size <= BIG) parts.push(c); } // 너무 크면 끝까지 받되 버린다
  if (size > BIG) return null;
  try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); return typeof v?.id === 'string' && typeof v.text === 'string' ? v : null; } catch { return null; }
}

export async function startServer({ port = 4748, reader = createReader(), apps = [], hide = [], root = '', look = null, papers = openPapers(), keepMs = 1000 } = {}) {
  let last = null, at = 0;
  async function read() {
    const now = Date.now(), list = await reader.list().catch(() => null), blind = !list || !!list.trouble, sessions = blind ? [] : list.sessions, app = list?.app ?? true, notice = [], details = new Map();
    let more = {};
    if (blind) notice.push('세션을 읽지 못해요. Claude 앱이 바뀐 것 같아요.');
    else if (!app) notice.push('Claude 앱이 꺼져 있어요.');
    if (look) { try { more = (await look({ sessions, app, blind, now })) ?? {}; } catch (e) { console.error(e); notice.push('설정의 extra를 읽지 못해요.'); } }
    for (const m of pick(sessions, { hide, now })) details.set(m, await reader.detail(m.id));
    const view = { notice: [...notice, ...(more.notice ?? [])], ...buildOffice({ details, more, apps, root, app, now, projects: await papers.projects() }), has: papers.has, open: await papers.open() };
    return JSON.stringify(view, (_, x) => (typeof x === 'string' ? x.replaceAll('`', '') : x)); // 요약에 섞인 코드 표시는 뺀다
  }
  const GET = { '/api/me': () => papers.me(), '/api/docs': () => papers.list(), '/api/doc': (id) => papers.doc(id) };
  const POST = { '/api/answer': (v) => papers.answer(v.id, v.text), '/api/doc': (v) => papers.write(v.id, v.text, v.at) };

  const server = http.createServer(async (req, res) => {
    const say = (status, body, type = 'text/plain') => { res.writeHead(status, { ...HEAD, 'content-type': `${type}; charset=utf-8` }); res.end(body); };
    const here = server.address()?.port, { pathname: url, searchParams } = new URL(req.url, 'http://localhost'), json = (v) => (v ? say(200, JSON.stringify(v), 'application/json') : say(404, '없어요.'));
    if (![`127.0.0.1:${here}`, `localhost:${here}`].includes(req.headers.host)) return say(403, '이 맥에서만 열 수 있어요.'); // 다른 사이트가 이름을 바꿔 들여다보지 못하게
    try {
      if (req.method === 'POST' && Object.hasOwn(POST, url)) { const v = await bodyOf(req); return v ? json(await POST[url](v)) : say(400, '받지 않아요.'); }
      if (req.method !== 'GET') return say(405, '할 수 없어요.');
      if (Object.hasOwn(GET, url)) return json(await GET[url](searchParams.get('id') ?? ''));
      if (url === '/api/office') { if (!last || Date.now() - at >= keepMs) { at = Date.now(); last = read(); } return say(200, await last, 'application/json'); }
      if (!Object.hasOwn(PAGE, url)) return say(404, '없어요.');
      return say(200, await fs.readFile(path.join(import.meta.dirname, 'page', PAGE[url][0])), PAGE[url][1]);
    } catch (e) { if (e instanceof Clash) return say(409, '그 사이에 바뀌었어요.'); console.error(e); return say(500, '하지 못했어요.'); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return { url: `http://localhost:${server.address().port}/`, close: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }) };
}

if (import.meta.filename === (await fs.realpath(process.argv[1] ?? '').catch(() => ''))) {
  const { values } = parseArgs({ options: { open: { type: 'boolean' }, port: { type: 'string' }, config: { type: 'string' } } });
  const port = Number(values.port ?? process.env.PORT) || 4748, url = `http://localhost:${port}/`;
  try {
    await startServer({ port, ...(values.config ? await openConfig(values.config) : {}) });
    console.log(`ao-ai office를 켰어요: ${url}\n끄려면 Ctrl+C를 누르세요.`);
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    console.log(`이미 켜져 있어요: ${url}`);
  }
  if (values.open) execFile('/usr/bin/open', [url]);
}
