// 앱과 Claude Code가 이 맥에 남기는 파일을 읽어 세션마다 지금 모습을 만든다.
// 공개된 형식이 아니라서 앱이 바뀌면 깨질 수 있다. 그때는 여기만 고친다. 읽기만 하고 아무것도 고치지 않는다.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const MB = 1024 * 1024;
const SPANS = [4 * MB, 16 * MB, 64 * MB]; // 처음 여는 기록은 끝에서 이만큼씩 넓혀 찾는다
const CHUNK = 4 * MB;
const RECAPS = 6;
const QUIET = 15 * 60_000; // 하위 에이전트는 일하는 동안 길어야 10분쯤 조용하다. 이보다 오래 조용하면 끊긴 것으로 본다
const NEEDED = ['sessionId', 'isArchived', 'lastActivityAt', 'cwd']; // cliSessionId는 막 열었거나 대화를 비운 세션에는 없다
const APP = /\/Claude\.app\/Contents\/MacOS\/Claude(\s|$)/;

const needle = (s) => Buffer.from(s);
const N = {
  assistant: needle('"type":"assistant"'), user: needle('"type":"user"'), side: needle('"isSidechain":true'), result: needle('"type":"tool_result"'),
  turn: needle('"mcp__ccd_turn__'), dialog: needle('"name":"AskUserQuestion"'), failed: needle('"isApiErrorMessage":true'), made: needle('"model":"<synthetic>"'), time: needle('"timestamp":"'),
};
const has = (line, n) => line.indexOf(n) !== -1;
const list = (x) => (Array.isArray(x) ? x : []);
const words = (x) => (typeof x === 'string' ? x.trim() : '');

/** claude-opus-5-6 → opus. 모르면 null */
export const familyOf = (s) => /(opus|sonnet|haiku|fable|mythos)/.exec(s ?? '')?.[1] ?? null;

/** 일하는 중인가. 앱이나 프로세스가 죽으며 남긴 옛 차례(turnAt)는 믿지 않는다. 막 켜지는 1분은 봐준다 */
export const working = (m, now) => !!m && m.turnAt !== null && (m.alive || now - m.turnAt < 60_000);

/** 켜져 있는 프로세스. 한 번 부르는 데 0.05초쯤 들어 3초에 한 번만 새로 본다 */
function processList(everyMs = 3000) {
  let at = 0, last = Promise.resolve([]);
  return () => {
    if (Date.now() - at < everyMs) return last;
    at = Date.now();
    last = new Promise((ok) => execFile('/bin/ps', ['-axo', 'pid=,ppid=,command='], { maxBuffer: 32 * MB }, (_, out) =>
      ok(String(out || '').split('\n').flatMap((l) => { const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l); return m ? [{ pid: +m[1], ppid: +m[2], command: m[3] }] : []; }))));
    return last;
  };
}

/** 대화 기록 하나. 처음에는 끝부분만, 그다음부터는 늘어난 만큼만 읽는다 */
class Talk {
  constructor(file) { this.file = file; this.clear(); }
  clear() { this.pos = null; this.rest = null; this.plan = null; this.recaps = []; this.ask = null; this.dialog = null; this.stop = null; this.ok = ''; this.told = 0; }
  async update() {
    const size = (await fs.stat(this.file)).size;
    if (this.pos !== null && size < this.pos) this.clear(); // 다시 쓰인 기록
    if (this.pos !== null) { if (size > this.pos) await this.read(this.pos, size); return; }
    for (const span of SPANS) {
      this.clear();
      const from = Math.max(0, size - span);
      await this.read(from, size, from > 0);
      if (!from || (this.plan && this.recaps.length >= RECAPS)) break;
    }
  }
  async read(from, to, cut = false) {
    const h = await fs.open(this.file, 'r');
    try {
      const buf = Buffer.allocUnsafe(Math.min(CHUNK, to - from));
      let pos = from, skip = cut; // cut: 줄 중간부터 읽기 시작했으면 첫 줄은 버린다
      while (pos < to) {
        const { bytesRead } = await h.read(buf, 0, Math.min(buf.length, to - pos), pos);
        if (!bytesRead) break;
        pos += bytesRead;
        const got = buf.subarray(0, bytesRead), all = this.rest ? Buffer.concat([this.rest, got]) : got;
        let a = 0;
        for (let b; (b = all.indexOf(10, a)) !== -1; a = b + 1) { if (skip) skip = false; else if (b > a) this.take(all.subarray(a, b)); }
        this.rest = a < all.length ? Buffer.from(all.subarray(a)) : null; // 끝나지 않은 줄은 다음에 이어 읽는다
      }
      this.pos = pos;
    } finally { await h.close(); }
  }
  take(line) {
    const said = has(line, N.assistant);
    if (!said && !has(line, N.user)) return;
    if (has(line, N.side)) return; // 하위 에이전트의 말
    if (said) {
      const failed = has(line, N.failed);
      if (!failed) { this.stop = null; const t = line.lastIndexOf(N.time); if (t >= 0 && !has(line, N.made)) this.ok = line.toString('latin1', t + 13, t + 37); }
      if (!failed && !has(line, N.turn) && !has(line, N.dialog)) return;
    } else if (has(line, N.result)) {
      if (this.dialog && has(line, needle(this.dialog.id))) this.dialog = null;
      return;
    }
    let r;
    try { r = JSON.parse(line.toString('utf8')); } catch { return; }
    const at = Date.parse(r.timestamp) || 0;
    if (r.type === 'user') {
      const body = r.message?.content, text = typeof body === 'string' ? body : list(body).find((b) => b?.type === 'text')?.text ?? '';
      const from = r.origin?.kind ?? (/^\s*(<system-reminder>|\[Request interrupted)/.test(text) ? 'app' : 'human'); // 앱이 스스로 넣은 알림에는 누구의 말인지 적혀 있지 않다
      const spoke = from === 'human' && !r.isMeta && !r.isCompactSummary && !list(body).some((b) => b?.type === 'tool_result');
      if (spoke) { this.ask = null; this.dialog = null; }
      if (spoke || from === 'peer') this.told = at; // 새로 시킨 말. 뒤에서 돌던 명령이 끝났다는 알림은 하던 일을 잇게 할 뿐이다
      return;
    }
    if (r.type !== 'assistant') return;
    if (r.isApiErrorMessage) {
      const until = r.quotaLimits?.resetsAt;
      // 한도에는 모두에게 걸리는 것(five_hour, seven_day)과 모델 하나에만 걸리는 것(seven_day_sonnet)이 있다
      this.stop = { why: r.error === 'rate_limit' ? 'limit' : 'error', until: typeof until === 'number' ? until * 1000 : null, at, model: familyOf(r.quotaLimits?.rateLimitType) };
      return;
    }
    for (const b of list(r.message?.content)) {
      if (b?.type !== 'tool_use' || !b.input) continue;
      if (b.name === 'mcp__ccd_turn__update_plan') this.step(b.input, at);
      else if (b.name === 'mcp__ccd_turn__wrap_up') this.wrap(b.input, at);
      else if (b.name === 'AskUserQuestion') {
        const q = list(b.input.questions)[0];
        if (q) this.dialog = { id: String(b.id), at, q: words(q.question), options: list(q.options).map((o) => ({ label: words(o?.label), line: words(o?.description) })) };
      }
    }
  }
  /** 할 일 목록은 마지막 items에 그 뒤의 advance, done, start를 차례로 얹은 것이 지금 모습이다 */
  step({ items, advance, done, start }, at) {
    if (Array.isArray(items)) this.plan = { at, steps: items.map((i) => ({ text: words(i?.content), state: i?.status === 'completed' ? 'done' : i?.status === 'in_progress' ? 'now' : 'next' })) };
    if (!this.plan) return;
    const s = this.plan.steps;
    this.plan.at = at;
    for (const n of list(done)) if (s[n - 1]) s[n - 1].state = 'done';
    if (s[start - 1]) { for (const x of s) if (x.state === 'now') x.state = 'next'; s[start - 1].state = 'now'; }
    if (advance) {
      const i = s.findIndex((x) => x.state === 'now');
      if (i >= 0) s[i].state = 'done';
      const next = s.find((x, k) => k > i && x.state === 'next') ?? s.find((x) => x.state === 'next');
      if (next) next.state = 'now';
    }
  }
  wrap({ recap, ask, actions, steps }, at) {
    if (this.plan) { this.plan.at = at; for (const x of this.plan.steps) x.state = 'done'; }
    if (words(recap)) { this.recaps.unshift({ at, text: words(recap) }); this.recaps.length = Math.min(this.recaps.length, RECAPS); }
    const options = list(actions).map((a) => ({ label: words(a?.label), line: words(a?.line) })).concat(list(steps).map((s) => ({ label: words(s?.text), line: '' })));
    this.ask = words(ask) ? { at, q: words(ask), options: options.filter((o) => o.label) } : null;
  }
  view() {
    const ask = this.dialog ?? this.ask;
    return {
      plan: this.plan && { at: this.plan.at, steps: this.plan.steps.map((s) => ({ ...s })) }, recaps: [...this.recaps],
      ask: ask && { at: ask.at, q: ask.q, options: ask.options }, stop: this.stop, okAt: Date.parse(this.ok) || 0, toldAt: this.told,
    };
  }
}

export function createReader({
  appDir = path.join(os.homedir(), 'Library/Application Support/Claude'),
  claudeDir = path.join(os.homedir(), '.claude'),
  ps = processList(),
} = {}) {
  const files = new Map(); // 세션 파일 → { stamp, data, lacks }
  const talks = new Map(); // 대화 번호 → Talk
  const looked = new Map(); // 대화 번호 → 기록을 마지막으로 찾아본 때
  const helpers = new Map(); // 하위 에이전트의 폴더 → { at, open }
  let metas = new Map();

  const names = async (dir) => { try { return await fs.readdir(dir); } catch { return []; } };
  async function sessionFiles() {
    const root = path.join(appDir, 'claude-code-sessions'), out = [];
    for (const a of await names(root)) for (const b of await names(path.join(root, a))) for (const f of await names(path.join(root, a, b))) if (/^local_.*\.json$/.test(f)) out.push(path.join(root, a, b, f));
    return out;
  }
  async function readSessions() {
    const now = await sessionFiles(), here = new Set(now);
    for (const f of files.keys()) if (!here.has(f)) files.delete(f);
    await Promise.all(now.map(async (f) => {
      try {
        const st = await fs.stat(f), stamp = `${st.mtimeMs}:${st.size}`, old = files.get(f);
        if (old?.stamp === stamp) return;
        const d = JSON.parse(await fs.readFile(f, 'utf8')); // 반쯤 쓰인 파일이면 여기서 그만두고 앞의 값을 쓴다
        const lacks = NEEDED.filter((k) => d[k] === undefined);
        files.set(f, { stamp, lacks, wrote: st.mtimeMs, data: {
          id: d.sessionId, cli: d.cliSessionId, title: words(d.title) || path.basename(d.cwd ?? '') || '이름 없는 세션', folder: d.cwd ?? '', model: words(d.model), effort: words(d.effort),
          archived: !!d.isArchived, scheduled: !!d.scheduledTaskId, task: d.scheduledTaskId ?? null, createdAt: d.createdAt ?? 0, lastAt: d.lastActivityAt ?? 0, edgeAt: d.lastTurnEdgeAt ?? 0,
          turnAt: typeof d.turnOpenAt === 'number' ? d.turnOpenAt : null, failedAt: d.error && typeof d.errorAt === 'number' ? d.errorAt : null, asked: !!d.standingAsk, askedAt: typeof d.standingAsk?.at === 'number' ? d.standingAsk.at : null, summary: words(d.turnWrapUp?.description) || words(d.postTurnSummary?.status_detail),
          needs: d.postTurnSummary && d.postTurnSummaryFor === d.lastAssistantUuid && typeof d.postTurnSummary.needs_action === 'string' ? d.postTurnSummary.needs_action.trim() : null, // 앱이 마지막 차례를 요약하며 적은, 사람이 할 것. 없으면 ''이고 모르면 null이다
        } });
      } catch { /* 다음 차례에 다시 읽는다 */ }
    }));
    return [...files.values()];
  }
  /** 켜져 있는 세션 프로세스: 앱의 세션 번호 → { waiting, shell, since, busyAt } */
  async function readLive(processes) {
    const byPid = new Map(processes.map((p) => [p.pid, p])), shells = new Set(processes.filter((p) => p.command.includes('shell-snapshots')).map((p) => p.ppid)), live = new Map();
    const dir = path.join(claudeDir, 'sessions');
    await Promise.all((await names(dir)).map(async (f) => {
      const pid = Number(path.basename(f, '.json'));
      if (!/claude/i.test(byPid.get(pid)?.command ?? '')) return; // 죽은 프로세스가 남긴 파일
      try {
        const d = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'));
        if (d.hostSessionId) live.set(d.hostSessionId, { waiting: d.status !== 'waiting' ? null : d.waitingFor === 'permission prompt' ? 'permission' : 'input', shell: shells.has(pid), since: d.startedAt ?? 0, busyAt: ['busy', 'waiting'].includes(d.status) ? d.statusUpdatedAt ?? 0 : null });
      } catch { /* 쓰이는 도중 */ }
    }));
    return live;
  }

  /** 저절로 깨어난 하위 에이전트가 일하기 시작한 때. 없으면 null. 앱은 하위 에이전트가 멈추면 meta에 finished를 적고, 깨우면 지운다.
   *  그때마다 파일을 통째로 바꿔 끼워서 폴더의 고친 때만 보면 된다. 프로세스가 켜지기 전에 시작한 것은 그때 함께 끊겼다 */
  async function helpedAt(meta, since) {
    const talk = meta.cli && await find(meta), dir = talk && path.join(talk.file.slice(0, -'.jsonl'.length), 'subagents'), when = async (f) => { try { return (await fs.stat(f)).mtimeMs; } catch { return 0; } };
    const at = dir ? await when(dir) : 0;
    if (!at) return null;
    if (helpers.get(dir)?.at !== at) {
      const open = await Promise.all((await names(dir)).filter((f) => f.endsWith('.meta.json')).map(async (f) => { try { return JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')).finished ? null : path.join(dir, f); } catch { return null; } }));
      helpers.set(dir, { at, open: open.filter(Boolean) });
    }
    const on = await Promise.all(helpers.get(dir).open.map(async (f) => { const from = await when(f); return from >= since && Date.now() - await when(f.replace(/\.meta\.json$/, '.jsonl')) < QUIET ? from : null; }));
    const first = Math.min(...on.filter(Boolean));
    return Number.isFinite(first) ? Math.round(first) : null;
  }

  return {
    /** 앱은 앱이 보낸 말로 시작한 차례에만 turnOpenAt을 적는다. 명령이 끝났다는 알림이나 하위 에이전트의 보고로 저절로 시작한 차례는
     *  프로세스가 적는 status로 안다. 시작한 때는 앱이 차례의 앞뒤에 적는 lastTurnEdgeAt이고, 아직 적지 못했으면 status가 바뀐 때다.
     *  차례를 마친 뒤 하위 에이전트만 저절로 깨어나 일하면 status도 idle이라 하위 에이전트의 파일로 안다. waitAt은 창이 뜬 때다 */
    async list() {
      const [read, processes] = await Promise.all([readSessions(), ps()]), live = await readLive(processes);
      const sessions = await Promise.all(read.filter((f) => f.data.id).map(async ({ data }) => { const { edgeAt, ...m } = data, l = live.get(m.id); return { ...m, turnAt: m.turnAt ?? (!l ? null : l.busyAt !== null ? Math.max(edgeAt, l.busyAt) : await helpedAt(m, l.since)), alive: !!l, waiting: l?.waiting ?? null, waitAt: l?.waiting ? l.busyAt : null, shell: l?.shell ?? false }; }));
      metas = new Map(sessions.map((s) => [s.id, s]));
      const newest = [...read].sort((a, b) => b.wrote - a.wrote).slice(0, 10), odd = newest.filter((f) => f.lacks.length).length * 2 > newest.length; // 한두 파일이 이상한 것은 앱이 바뀐 것이 아니다
      return { at: Date.now(), app: processes.some((p) => APP.test(p.command)), trouble: odd || !read.some((f) => f.data.cli) ? '세션 파일의 모양이 바뀌었어요' : null, sessions };
    },
    async detail(id) {
      const meta = metas.get(id);
      const talk = meta?.cli && await find(meta);
      if (talk) { try { await talk.update(); } catch { /* 기록이 옮겨졌으면 다음에 다시 찾는다 */ talks.delete(meta.cli); looked.delete(meta.cli); } }
      const seen = talk ? talk.view() : { plan: null, recaps: [], ask: null, stop: null, okAt: 0, toldAt: 0 };
      if (!seen.stop && meta?.failedAt) seen.stop = { why: 'error', until: null, at: meta.failedAt }; // 프로세스가 죽으면 기록에는 아무것도 남지 않는다
      return seen;
    },
  };

  async function find({ cli, folder }) {
    if (talks.has(cli)) return talks.get(cli);
    const root = path.join(claudeDir, 'projects'), name = `${cli}.jsonl`;
    const exists = async (f) => { try { await fs.access(f); return f; } catch { return null; } };
    let file = await exists(path.join(root, folder.replace(/[^A-Za-z0-9]/g, '-'), name));
    if (!file && Date.now() - (looked.get(cli) ?? 0) > 10_000) {
      looked.set(cli, Date.now());
      for (const d of await names(root)) if ((file = await exists(path.join(root, d, name)))) break;
    }
    if (!file) return null;
    const talk = new Talk(file);
    talks.set(cli, talk);
    return talk;
  }
}
