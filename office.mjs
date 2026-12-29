// 읽은 것을 조직도로 바꾼다. 파일도 시계도 보지 않는 셈만 둔다
import path from 'node:path';
import { optionOf } from './papers.mjs';
import { working } from './sessions.mjs';

const MIN = 60_000, DAY = 864e5, MOST = 80;

/** 글에 든 마지막 물음. 물음을 따로 적어 두지 않고 마친 세션은 앱의 요약에만 물음이 남는다 */
export const asking = (s) => (s ?? '').split(/(?<=[.!?])\s+/).findLast((x) => x.endsWith('?')) ?? '';

/** 물음 하나를 물음 한 문장, 고를 것, 까닭으로 나눈다. "- 이름 (추천) | 고르면 되는 일" 줄이 고를 것이다. short는 세션이 마치며 따로 적은 짧은 물음과 고를 것 */
export function askOf(text, short = null) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean), own = lines.filter((l) => /^[-*] /.test(l)).map((l) => optionOf(l.slice(2))), said = lines.filter((l) => !/^[-*] /.test(l)).join(' ');
  const all = short?.q && !own.length ? short.q : said, q = /^[^?]*\?/.exec(all)?.[0] ?? all, options = own.length ? own : (short?.options ?? []).map((o, i, all) => ({ label: o.label, line: o.line ?? '', best: o.best ?? (i === 0 && all.length > 1) }));
  return { q, why: /\?/.test(said) ? said.replace(/^[^?]*\?\s*/, '') : '', options };
}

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

/** 앱은 그 세션에서 답할 때까지 물음 표시를 남겨 둔다. 물은 뒤에 물을 것 없이 마쳤다고 적었거나, 새로 시킨 말로 이어진 차례를 앱이 할 것 없다고 요약했으면, 답이 다른 길로 와서 끝난 물음이다 */
const settled = (m, d) => m.askedAt > 0 && !d.ask && ((d.recaps[0]?.at > m.askedAt && !asking(d.recaps[0].text)) || (d.toldAt > m.askedAt && m.needs === ''));

/** 위에서부터 보고 맞는 것 하나를 고른다. more는 설정의 extra가 이 세션에 더한 것 */
export function stateOf(m, d, { app = true, more = {}, now }) {
  const busy = app && working(m, now), steps = busy && current(m, d) ? d.plan.steps : [];
  const step = (steps.find((s) => s.state === 'now') ?? steps.find((s) => s.state === 'next'))?.text, doing = [more.job, step].filter(Boolean).join(': ');
  const q = more.ask?.q || d.ask?.q || asking(m.summary) || asking(d.recaps[0]?.text) || m.needs || '답을 기다리고 있어요.';
  if (app && m.waiting === 'permission') return { state: 'ask', line: `허락해 주세요${doing ? `: ${doing}` : '.'}` }; // 올려 둔 물음이 있어도 이 창부터 눌러야 이어진다
  if (more.ask) return { state: 'ask', line: q };
  if (app && m.waiting) return { state: 'ask', line: q };
  if (busy) return { state: 'work', line: doing || (steps.length && d.plan.at >= m.turnAt ? '마무리하고 있어요.' : now - m.turnAt < 1.5 * MIN ? '방금 시작했어요.' : '무엇을 하는지 적어 두지 않았어요.') };
  if (m.asked && !settled(m, d)) return { state: 'ask', line: q };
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

/** 조직도에 앉을 세션. 예약 작업은 돌 때마다 새 세션이 열리므로 작업마다 마지막 것 하나만, 여드레 안에 돈 것만 앉힌다 */
export function pick(sessions, { hide = [], now }) {
  const seen = new Set();
  return sessions.filter((m) => !m.archived && !hide.some((w) => m.title.includes(w)) && (!m.scheduled || m.turnAt !== null || now - m.lastAt < 8 * DAY)).sort((a, b) => b.lastAt - a.lastAt)
    .filter((m) => { if (!m.scheduled) return true; const again = seen.has(m.task); seen.add(m.task); return !again; }).slice(0, MOST);
}

const linkOf = (id) => `claude://claude.ai/epitaxy/${encodeURIComponent(id)}`;

/** 직원 한 명. 예약 작업은 세션이 바뀌어도 같은 사람이다 */
export function personOf(m, d, { more = {}, app = true, now, ...config }) {
  const me = { ...m, ...more.set }, s = stateOf(me, d, { app, more, now }), team = more.app ?? appOf(m, config), last = Math.max(m.lastAt, m.turnAt ?? 0);
  const asked = me.waiting === 'permission' ? null : more.ask ?? d.ask, short = team && m.title.startsWith(team) ? m.title.slice(team.length).replace(/^[\s:,-]+/, '') : '';
  return {
    id: m.scheduled ? `task:${m.task}` : m.id, team, name: more.name ?? (short || m.title), title: m.title, role: more.role ?? '', lead: !!more.lead, scheduled: m.scheduled, state: s.state, line: s.line, job: more.job ?? '',
    at: s.state === 'work' ? m.turnAt : s.state === 'stop' ? d.stop.at : s.state !== 'ask' ? last : me.waiting ? me.waitAt : asked?.at || last,
    ask: asked && askOf(asked.q, more.ask ? more.ask.options ? more.ask : d.ask : asked), steps: current(me, d) && app && working(me, now) ? d.plan.steps : [],
    log: d.recaps.length ? d.recaps : m.summary ? [{ at: m.lastAt, text: m.summary }] : [], model: [modelName(m.model), m.effort].filter(Boolean).join(', '), link: linkOf(m.id),
  };
}
const vacant = (id, x) => ({ id, team: x.app, name: x.name, title: '', role: x.role ?? '', lead: !!x.lead, scheduled: false, state: 'empty', line: '', job: '', at: 0, ask: null, steps: [], log: [], model: '', link: '' });

const SEEN = 30 * MIN; // 받은 답을 화면에 두는 동안
/** 코드 표시를 뗀 글. 요약과 물음에 섞인 것은 화면에 보이지 않는다 */
export const bare = (s) => String(s ?? '').replaceAll('`', '');
/** 답할 것을 한 줄로 모은다. 세션마다 찾아가 답하지 않으려는 것이다. kind는 답하는 법이다: pick은 여기서 고르고, allow는 모으는 세션(more.boss)에 말로 허락하고, go는 그 세션에 가고, todo는 손으로 한 뒤 했다고 누른다.
 *  here는 여기서 적은 답이 그 팀에 가는 것이고, can은 그 답을 받을 곳이 있는 것이다. paper는 문서에 적힌 물음이라 늘 답할 수 있다. more.asks는 일감으로 물은 것, cards는 문서에 적힌 물음, more.said는 앞에서 누른 답이다 */
export function inboxOf({ seats, todo, cards = [], more = {}, order = [], can = true, now }) {
  const boss = more.boss?.id, held = new Set((more.asks ?? []).map((a) => a.by)), item = (x) => ({ id: '', kind: 'pick', team: '', q: '', why: '', options: [], say: '', last: '', by: '', at: 0, link: '', stuck: false, here: true, paper: false, said: null, ...x, q: bare(x.q) });
  const jobs = (more.asks ?? []).map((a) => item({ ...askOf(a.text), id: a.id, kind: a.say && boss ? 'allow' : a.say || a.hands ? 'go' : 'pick', team: a.app ?? '', say: a.say ?? '', last: a.last ?? '', by: a.by, at: a.at, link: linkOf(a.session), stuck: true }));
  const own = seats.filter(({ m, who }) => m && ['ask', 'stop'].includes(who.state) && (m.waiting === 'permission' || (m.id !== boss && !held.has(m.id))) && !(who.state === 'stop' && more.names?.[m.id]?.watched)).map(({ m, who }) => {
    const ask = who.state === 'ask' && who.ask?.q ? who.ask : null, here = !!ask && !m.waiting && !more.direct?.test(`${ask.q} ${ask.why}`); // 떠 있는 창은 그 세션에서만 닫힌다
    return item({ ...(ask ?? { q: who.line }), id: m.id, kind: here ? 'pick' : 'go', team: who.team || who.name, by: who.id, at: who.at, link: who.link, stuck: true, here });
  });
  const papers = cards.filter((c) => !c.answer || now - c.when < SEEN).map((c) => item({ id: c.id, team: c.app, q: c.id, why: c.why, options: c.options, paper: true, said: c.answer ? { text: c.answer, at: c.when, got: 0, allow: false, did: '', ok: true } : null }));
  const hands = todo.map((t) => item({ id: t.id, kind: 'todo', team: t.team, q: t.title, why: t.text, at: t.at, link: t.link }));
  // 물은 뒤에 적은 답만 그 물음의 답이다. 받은 지 오래인데도 물음이 그대로면 다시 답할 것이다
  const rows = (more.said ?? []).filter((r) => !r.got || now - r.got < SEEN), mark = (r) => r && { text: r.text, at: r.at, got: r.got ?? 0, allow: !!r.allow, did: r.did?.text ?? '', ok: r.did?.ok !== false }, same = (x) => (r) => r.id === x.id && r.q === x.q;
  const open = [...jobs, ...own, ...papers, ...hands].map((x) => ({ ...x, said: x.said ?? mark(rows.findLast((r) => same(x)(r) && r.at >= x.at)) ?? null }));
  const gone = rows.filter((r) => !open.some((x) => same(x)(r)) && rows.findLast(same(r)) === r).map((r) => item({ id: r.id, kind: r.kind ?? 'pick', team: r.app, q: r.q, at: r.at, stuck: true, said: mark(r) })), all = [...open, ...gone].map((x) => (can || x.paper ? x : { ...x, here: false, kind: x.kind === 'pick' ? 'go' : x.kind }));
  const hot = new Set(all.filter((x) => x.stuck).map((x) => x.team)), rank = (t) => (order.includes(t) ? order.indexOf(t) : order.length);
  return [...all.filter((x) => x.kind !== 'todo').sort((a, b) => hot.has(b.team) - hot.has(a.team) || rank(a.team) - rank(b.team) || a.team.localeCompare(b.team, 'ko') || b.stuck - a.stuck || a.at - b.at), ...all.filter((x) => x.kind === 'todo')];
}

/** 조직도 한 장. 여럿이 있는 부서가 먼저고 그다음이 혼자 맡은 앱이다. 일하든 쉬든 자리는 바뀌지 않는다. details는 세션 → 읽은 것 */
export function buildOffice({ details, more = {}, now, projects = [], done = [], cards = [], can, ...rest }) {
  const names = more.names ?? {}, desks = Object.keys(names), apps = (rest.apps ?? []).map((a) => a.name), at = (list, x) => (list.includes(x) ? list.indexOf(x) : list.length);
  const seats = [
    ...[...details].map(([m, d]) => ({ m, desk: m.scheduled ? desks.length : at(desks, m.id), born: m.scheduled ? Infinity : m.createdAt ?? 0, who: personOf(m, d, { more: names[m.id], now, ...rest }) })),
    ...desks.filter((id) => names[id].empty).map((id) => ({ m: null, desk: at(desks, id), born: 0, who: vacant(id, names[id]) })),
  ].sort((a, b) => b.who.lead - a.who.lead || a.desk - b.desk || (a.born === b.born ? a.who.id.localeCompare(b.who.id) : a.born - b.born));
  const teams = new Map();
  for (const { who } of seats) { const key = who.team || who.id; if (!teams.has(key)) teams.set(key, { name: who.team, people: [] }); teams.get(key).people.push(who); }
  const alone = (t) => t.people.length < 2, label = (t) => t.name || t.people[0].name, lastOf = (name) => teams.get(name)?.people.filter((p) => p.link && !p.scheduled).sort((a, b) => b.lead - a.lead || b.at - a.at)[0]?.link ?? '';
  const sorted = [...teams.values()].sort((a, b) => alone(a) - alone(b) || at(apps, a.name) - at(apps, b.name) || label(a).localeCompare(label(b), 'ko')), known = new Set(projects.map((p) => p.name)), shared = new Set((rest.apps ?? []).filter((a) => a.shared).map((a) => a.name));
  const todo = [...projects.filter((p) => p.mine).map((p) => ({ id: `mine/${p.name}`, team: p.name, title: p.mine, text: p.now, at: 0, link: lastOf(p.name) })), ...(more.todo ?? []).map((t) => ({ id: t.id, team: t.app ?? '', title: t.title, text: t.text ?? '', at: t.at, link: t.session ? linkOf(t.session) : '' }))];
  return {
    inbox: inboxOf({ seats, todo, cards, more, can, now, order: [...projects.map((p) => p.name), ...apps] }), boss: more.boss ? { name: more.boss.name, link: linkOf(more.boss.id) } : null,
    teams: sorted,
    // 표에 적은 프로젝트가 먼저고, 적지 않은 것은 단계 없이 뒤에 온다. 세션이 없는 프로젝트도 있다
    projects: [...projects, ...sorted.filter((t) => !known.has(t.name)).sort((a, b) => at(apps, a.name) - at(apps, b.name)).map((t) => ({ name: label(t), stage: '', now: '', mine: '', people: t.people }))].map((p) => ({ ...p, people: (p.people ?? teams.get(p.name)?.people ?? []).map((x) => x.id), shared: shared.has(p.name), link: lastOf(p.name) })),
    todo,
    done: done.filter((p) => !projects.length || known.has(p.name)).sort((a, b) => projects.findIndex((p) => p.name === a.name) - projects.findIndex((p) => p.name === b.name)).map((p) => ({ ...p, items: p.items.slice(0, 5) })),
  };
}
