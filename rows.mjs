// 읽은 것을 화면의 줄로 바꾼다. 파일도 시계도 보지 않는 셈만 둔다
import path from 'node:path';
import { working } from './sessions.mjs';

const MIN = 60_000, DAY = 864e5, MOST = 40;
const GROUP = { ask: 'ask', stop: 'ask', work: 'work', wait: 'work', rest: 'rest' };

/** 글에 든 마지막 물음. 물음을 따로 적어 두지 않고 마친 세션은 앱의 요약에만 물음이 남는다 */
export const asking = (s) => (s ?? '').split(/(?<=[.!?])\s+/).findLast((x) => x.endsWith('?')) ?? '';

/** claude-opus-5-6 → Opus 5.6 */
export function modelName(id) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(id ?? '');
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? '.' + m[3] : ''}` : id || '';
}

/** 오늘 18시 30분, 수요일 3시 */
export function clockName(at, now) {
  const d = new Date(at), day = d.toDateString() === new Date(now).toDateString() ? '오늘' : `${'일월화수목금토'[d.getDay()]}요일`;
  return `${day} ${d.getHours()}시${d.getMinutes() ? ` ${d.getMinutes()}분` : ''}`;
}

function stopped({ why, until }, now) {
  if (why !== 'limit') return '오류로 멈췄어요. 한마디 하면 이어 가요.';
  if (!until) return '한도가 차서 멈췄어요.';
  return until <= now ? '한도가 차서 멈췄어요. 이제 풀렸으니 한마디 하면 이어 가요.' : `한도가 차서 멈췄어요. ${clockName(until, now)}에 풀려요.`;
}

/** 적어 둔 할 일이 지금 차례의 것인가. 새 말로 시작한 차례에 남은 앞의 것은 아니고, 알림으로 저절로 이어진 차례에 남은 것은 맞다 */
const current = (m, d) => !!d.plan && m.turnAt !== null && d.plan.at >= Math.min(m.turnAt, d.toldAt || m.turnAt);

/** 위에서부터 보고 맞는 것 하나를 고른다. more는 설정의 extra가 이 세션에 더한 것 */
export function stateOf(m, d, { app = true, more = {}, now }) {
  const busy = app && working(m, now), steps = busy && current(m, d) ? d.plan.steps : [];
  const step = (steps.find((s) => s.state === 'now') ?? steps.find((s) => s.state === 'next'))?.text, doing = [more.job, step].filter(Boolean).join(': ');
  const q = more.ask?.q || d.ask?.q || asking(m.summary) || asking(d.recaps[0]?.text) || '답을 기다리고 있어요.';
  if (more.ask) return { state: 'ask', line: q };
  if (app && m.waiting === 'permission') return { state: 'ask', line: `허락해 주세요${doing ? `: ${doing}` : '.'}` };
  if (app && m.waiting) return { state: 'ask', line: q };
  if (busy) return { state: 'work', line: doing || (steps.length && d.plan.at >= m.turnAt ? '마무리하고 있어요.' : now - m.turnAt < 1.5 * MIN ? '방금 시작했어요.' : '무엇을 하는지 적어 두지 않았어요.') };
  if (m.asked) return { state: 'ask', line: q };
  if (d.stop && now - Math.max(d.stop.at, d.stop.until ?? 0) < DAY) return { state: 'stop', line: stopped(d.stop, now) };
  if (more.hold?.until > now) return { state: 'wait', line: `${more.hold.why}. ${clockName(more.hold.until, now)}까지예요.` };
  if (app && m.shell) return { state: 'wait', line: '켜 둔 명령이 끝나기를 기다려요.' };
  return { state: 'rest', line: d.recaps[0]?.text || m.summary || '아직 적어 둔 일이 없어요.' };
}

/** 세션이 어느 앱의 것인가: 설정에 적은 폴더, 제목에 든 말, 없으면 폴더 이름 */
export function appOf(m, { apps = [], root = '' } = {}) {
  const rel = root ? path.relative(root, m.folder || root) : '', inside = root && !rel.startsWith('..') && !path.isAbsolute(rel);
  const folder = inside ? rel.split(path.sep)[0] : path.basename(m.folder ?? ''), title = m.title.toLowerCase();
  return (apps.find((a) => folder && a.folders?.includes(folder)) ?? apps.find((a) => a.words?.some((w) => title.includes(w.toLowerCase()))))?.name ?? folder;
}

/** 보일 세션: 이레 안에 쓴 것과 일하는 것. 예약 작업이 연 것은 작업마다 마지막 것 하나만 */
export function pick(sessions, names = {}, now) {
  const seen = new Set();
  return sessions.filter((m) => !m.archived && (names[m.id] || m.turnAt !== null || now - m.lastAt < 7 * DAY)).sort((a, b) => b.lastAt - a.lastAt)
    .filter((m) => { if (!m.scheduled) return true; const again = seen.has(m.task); seen.add(m.task); return !again; }).slice(0, MOST);
}

const linkOf = (id) => `claude://claude.ai/epitaxy/${encodeURIComponent(id)}`;

export function rowOf(m, d, { more = {}, app = true, now, ...config }) {
  const me = { ...m, ...more.set }, s = stateOf(me, d, { app, more, now }), name = more.app ?? appOf(m, config), last = Math.max(m.lastAt, m.turnAt ?? 0);
  const asked = more.ask ?? (me.waiting === 'permission' ? null : d.ask), title = more.name ?? (name && m.title.startsWith(name) ? m.title.slice(name.length).replace(/^[\s:,-]+/, '') : m.title);
  return {
    id: m.id, group: GROUP[s.state], state: s.state, app: title ? name : '', name: title || name, line: s.line,
    at: s.state === 'work' ? m.turnAt : s.state === 'stop' ? d.stop.at : s.state === 'ask' && asked?.at && !me.waiting ? asked.at : last,
    ask: asked && { q: asked.q, options: asked.options ?? [] }, steps: current(me, d) && app && working(me, now) ? d.plan.steps : [],
    log: d.recaps.length ? d.recaps : m.summary ? [{ at: m.lastAt, text: m.summary }] : [], model: [modelName(m.model), m.effort].filter(Boolean).join(', '), link: linkOf(m.id),
  };
}

/** 줄 전부. 창을 띄우고 기다리는 것이 먼저고, 그다음은 새것부터다. details는 세션 → 읽은 것 */
export function buildRows({ details, more = {}, now, ...rest }) {
  const rows = [...details].map(([m, d]) => ({ first: !!m.waiting, scheduled: m.scheduled, row: rowOf(m, d, { more: more.names?.[m.id], now, ...rest }) }))
    .filter((x) => !(x.scheduled && x.row.state === 'rest')).sort((a, b) => b.first - a.first || b.row.at - a.row.at).map((x) => x.row);
  const todo = (more.todo ?? []).map((t) => ({ id: `todo:${t.id}`, group: 'todo', state: 'todo', app: t.app, name: '', line: t.title, at: t.at, ask: null, steps: [], log: t.text ? [{ at: t.at, text: t.text }] : [], model: '', link: t.session ? linkOf(t.session) : '' }));
  return [...rows, ...todo];
}
