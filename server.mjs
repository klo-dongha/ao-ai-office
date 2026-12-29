// ao-ai office. 이 맥에서 도는 Claude 세션을 프로젝트마다 한눈에 보여 준다.
// 이 맥 안에서만 열리고, 밖으로 아무것도 보내지 않는다. 세션은 읽기만 한다. 쓰는 것은 설정에 적은 문서(papers.mjs)뿐이고, 답할 것에 누른 답은 설정의 extra에 건넨다.
// 켜는 법: node server.mjs [--open] [--port 4748] [--config 설정.json]
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { bare, buildOffice, pick } from './office.mjs';
import { Clash, openPapers } from './papers.mjs';
import { createReader } from './sessions.mjs';

const PAGE = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/dom.js': ['dom.js', 'text/javascript'], '/papers.js': ['papers.js', 'text/javascript'], '/plan.js': ['plan.js', 'text/javascript'], '/inbox.js': ['inbox.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] }; // 내주는 파일은 이것뿐이다
const IMAGE = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp', '.svg': 'svg+xml' }; // 아이콘으로 받는 그림
const BIG = 1_000_000; // 받는 글의 끝
const HEAD = {
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

/** 설정 파일. 자리는 모두 설정 파일에서부터 적는다. 무엇을 적는지는 README에 있다 */
export async function openConfig(file) {
  const at = (p) => (p ? path.resolve(path.dirname(path.resolve(file)), p) : ''), c = JSON.parse(await fs.readFile(file, 'utf8')), extra = c.extra ? await import(pathToFileURL(at(c.extra))) : {};
  const icon = async ({ name, icon: file }) => { const type = IMAGE[path.extname(file ?? '').toLowerCase()], body = type && await fs.readFile(at(file)).catch(() => null); return body && [name, `data:image/${type};base64,${body.toString('base64')}`]; }; // 읽지 못한 것은 이름의 첫 글자로 나온다
  return {
    apps: c.apps ?? [], hide: c.hide ?? [], root: at(c.root), look: extra.look ?? null, answered: extra.answered ?? null, icons: Object.fromEntries((await Promise.all((c.apps ?? []).map(icon))).filter(Boolean)),
    papers: openPapers({ root: at(c.root), projects: at(c.projects), done: at(c.done), about: at(c.about), questions: at(c.questions), docs: (c.docs ?? []).map((d) => ({ ...d, path: at(d.path) })), saved: extra.saved ?? null }),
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

export async function startServer({ port = 4748, reader = createReader(), apps = [], hide = [], root = '', look = null, answered = null, icons = {}, papers = openPapers(), keepMs = 1000 } = {}) {
  let last = null, at = 0;
  async function see() {
    const now = Date.now(), list = await reader.list().catch(() => null), blind = !list || !!list.trouble, sessions = blind ? [] : list.sessions, app = list?.app ?? true, notice = [], details = new Map();
    let more = {};
    if (blind) notice.push('세션을 읽지 못해요. Claude 앱이 바뀐 것 같아요.');
    else if (!app) notice.push('Claude 앱이 꺼져 있어요.');
    if (look) { try { more = (await look({ sessions, app, blind, now })) ?? {}; } catch (e) { console.error(e); notice.push('설정의 extra를 읽지 못해요.'); } }
    for (const m of pick(sessions, { hide, now })) details.set(m, await reader.detail(m.id));
    return { notice: [...notice, ...(more.notice ?? [])], ...buildOffice({ details, more, apps, root, app, now, can: !!answered, projects: await papers.projects(), done: await papers.done(), cards: await papers.cards() }), has: papers.has };
  }
  const read = async () => JSON.stringify(await see(), (_, x) => (typeof x === 'string' ? bare(x) : x));
  /** 답할 것에 누른 답. 문서의 물음은 그 문서에 적고, 나머지는 받을 곳에 넘긴다. 이 맥의 어느 프로그램이든 누른 것처럼 보낼 수 있어서, 허락은 여기서 받지 않고 하지 않겠다는 답만 받는다 */
  async function answer({ id, q, text }) {
    if (await papers.answer(id, text)) return true;
    const x = (await see()).inbox.find((i) => bare(i.id) === id && (i.paper || answered)), say = text.trim(); if (!x) return false;
    if (x.paper) return papers.answer(x.id, say);
    if (x.q !== q || !x.here || !say || (x.kind === 'allow' && !x.options.slice(1).some((o) => bare(o.label) === say))) throw new Clash();
    await answered({ id, q: x.q, app: x.team, kind: x.kind, text: say }); return true;
  }
  const GET = { '/api/icons': () => icons, '/api/me': () => papers.me(), '/api/docs': () => papers.list(), '/api/doc': (id) => papers.doc(id) };
  const POST = { '/api/answer': (v) => answer(v).finally(() => { last = null; }), '/api/doc': (v) => papers.write(v.id, v.text, v.at) };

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
