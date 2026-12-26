// 2초마다 지금 모습을 받아 바뀐 자리만 다시 그린다. 여기서는 보기만 한다. 쓰는 것은 papers.js에 있다
import { $, WORD, changed, fill, forget, h, tick, time } from './dom.js';
import { draw, leave } from './papers.js';
import { drawPlan } from './plan.js';

const KEY = { work: ['work', 'wait'], ask: ['ask'], stop: ['stop'], rest: ['rest'] }; // 맨 위에서 함께 세는 상태
const PAGES = { projects: '프로젝트', chart: '조직도', me: '나에 대해', docs: '공통 문서' };
const plan = $('#plan'), board = $('#board'), chart = $('#chart'), side = $('#side'), about = $('#about'), todo = $('#todo'), notice = $('#notice');

let view = null, picked = null, unfolded = false, people = new Map(), projects = new Map(), got = '', missed = 0, busy = false, timer = 0;
const seats = new Map(), me = h('button', { type: 'button', class: 'me' });
const route = () => { const [page, ...rest] = location.hash.slice(1).split('/'); let id = ''; try { id = decodeURIComponent(rest.join('/')); } catch { /* 깨진 주소 */ } return { page: Object.hasOwn(PAGES, page) ? page : 'projects', id }; };
const bars = (list, said) => list.length > 0 && h('span', { class: 'bar', role: 'img', 'aria-label': said }, list.map((s) => h('i', { class: s })));

/** 그 프로젝트에서 내가 손으로 할 일 */
const tasks = (p) => view.todo.filter((t) => t.team === p.name);
/** 프로젝트 한 칸. 여럿이 맡았으면 급한 것부터 본다: 답할 것, 멈춘 것, 일하는 것 */
function tile(p) {
  const who = p.people.map((id) => people.get(id)), of = (s) => who.filter((x) => KEY[s].includes(x.state)), asks = of('ask'), works = of('work'), state = asks.length ? 'ask' : of('stop').length ? 'stop' : works.length ? 'work' : who.some((x) => x.state === 'rest') ? 'rest' : 'empty';
  const word = state === 'ask' ? `답할 것 ${asks.length}` : state === 'empty' ? '세션 없음' : state === 'work' && who.length > 1 ? `${works.length}명 일하는 중` : WORD[state], near = who.filter((x) => (KEY[state] ?? []).includes(x.state)).sort((a, b) => b.at - a.at)[0];
  const hand = tasks(p).length > 0;
  return h('button', { type: 'button', 'data-id': p.id, class: `tile ${state}`, 'aria-pressed': String(p.id === picked), 'aria-label': `${p.name}, ${word}` },
    h('span', { class: 'top' }, h('b', {}, p.name), hand && h('em', { title: '직접 할 일이 있어요' }, '할 일'), h('span', {}, word), near ? time(near.at, state === 'work') : ''),
    who.length > 1 && h('span', { class: 'crew', role: 'img', 'aria-label': `${who.length}명 가운데 ${works.length}명이 일하고 있어요` }, who.map((x) => h('i', { class: x.state }))),
    h('span', { class: 'line' }, p.now || near?.line), hand && h('span', { class: 'hand' }, '직접 할 일이 있어요'));
}
/** 맨 위의 사무실. 창의 너비와 남는 높이에 맞춰 놓는다 */
function drawOffice() {
  const rooms = [...projects.values()].map((p) => ({ ...p, who: p.people.map((id) => people.get(id)) })), me = { asks: view.asks.length, todo: view.todo.length }, room = Math.floor(innerHeight * .65 - plan.getBoundingClientRect().top - scrollY); // 아래에 붙은 답할 것 위로 남는 높이
  if (changed('plan', [plan.clientWidth, room, picked, me, rooms.map((r) => [r.name, r.stage, r.shared, r.who.map((x) => [x.id, x.name, x.lead, x.state, x.at])])])) drawPlan(plan, rooms, me, picked, room);
}
function drawBoard() {
  const list = [...projects.values()];
  if (!changed('board', [picked, list, list.map((p) => tasks(p).length > 0), list.map((p) => p.people.map((id) => { const { state, at, line } = people.get(id); return [state, at, p.now ? '' : line]; }))])) return;
  fill(board, list.length ? [...new Set(list.map((p) => p.stage))].map((s) => h('section', { class: 'lane' }, h('h2', {}, s || (list.some((p) => p.stage) ? '적지 않은 것' : '')), h('ul', {}, list.filter((p) => p.stage === s).map((p) => h('li', {}, tile(p)))))) : h('p', { class: 'dim' }, '보일 세션이 없어요.'));
}

/** 한 자리. 단추는 그대로 두고 속만 바꾼다 */
function seat(p, name = p.name) {
  if (!seats.has(p.id)) seats.set(p.id, h('button', { type: 'button', 'data-id': p.id }));
  const el = seats.get(p.id), done = p.steps.filter((s) => s.state === 'done').length;
  if (changed(`seat ${p.id}`, [name, p.state, p.at, p.steps, p.id === picked])) {
    el.className = `seat ${p.state}`; el.title = [name, p.role].filter(Boolean).join(': '); el.setAttribute('aria-label', `${name}, ${WORD[p.state]}`); el.setAttribute('aria-pressed', p.id === picked);
    fill(el, h('b', {}, name), p.state !== 'rest' && h('span', {}, WORD[p.state]), p.at ? time(p.at, p.state === 'work') : '', bars(p.steps.map((s) => s.state), `할 일 ${p.steps.length}가지 가운데 ${done}가지를 마쳤어요`));
  }
  return el;
}
const twig = (el) => h('li', {}, h('i', { class: 'trunk' }), el);
function team({ name, people: [first, ...others] }) {
  if (!others.length) return twig(seat(first, name || first.name));
  return twig(h('section', { class: 'team' }, h('h2', {}, name), first.lead ? [seat(first), h('ul', { class: 'branch' }, others.map((p) => twig(seat(p))))] : h('ul', { class: 'people' }, [first, ...others].map((p) => h('li', {}, seat(p))))));
}
function drawChart() {
  const { teams, asks, todo } = view;
  if (changed('me', [asks.length, todo.length, picked === null])) {
    me.setAttribute('aria-pressed', picked === null);
    fill(me, h('b', {}, '나'), h('span', { class: asks.length ? 'hot' : '' }, asks.length ? `답할 것 ${asks.length}` : '답할 것 없음'), todo.length ? h('span', {}, `직접 할 일 ${todo.length}`) : '');
  }
  if (changed('chart', teams.map((t) => [t.name, t.people.map((p) => [p.id, p.lead])]))) fill(chart, me, teams.length ? h('ul', { class: 'branch' }, teams.map(team)) : h('p', { class: 'dim' }, '보일 세션이 없어요.'));
  else for (const t of teams) for (const p of t.people) seat(p, t.people.length < 2 ? t.name || p.name : p.name);
  for (const id of seats.keys()) if (!people.has(id)) { seats.delete(id); forget(`seat ${id}`); }
}

const link = (p) => p.link && h('a', { href: p.link, class: `go ${p.state ?? ''}` }, p.state === 'ask' ? '답하기' : '세션 열기');
const options = (p, full) => p.ask?.options.length > 0 && h('ul', { class: `options ${full ? 'full' : ''}` }, p.ask.options.map((o) => h('li', { class: o.best && 'best' }, h('b', {}, o.label), o.best && !o.label.includes('추천') && h('em', {}, '추천'), full && o.line && h('span', {}, o.line))));
/** 답할 것 하나: 물음 한 문장과 고를 것. 까닭은 누르면 보인다 */
const question = (p) => h('li', { class: p.state }, h('button', { type: 'button', 'data-id': p.id }, h('b', {}, p.full), ' ', time(p.at), h('span', {}, p.state === 'ask' && p.ask ? p.ask.q : p.line)), p.state === 'ask' && options(p), link(p));
const mine = (asks) => [h('h2', {}, '답할 것 ', h('span', { class: 'n' }, asks.length)), asks.length ? h('ul', { class: 'asks' }, asks.map(question)) : h('p', { class: 'dim' }, '답할 것이 없어요.')];
const state = (p) => h('p', { class: `now ${p.state}` }, h('i', {}), WORD[p.state], ' ', p.at ? time(p.at, p.state === 'work') : '');
const detail = (p) => [
  state(p),
  p.state !== 'rest' && h('p', { class: 'q' }, p.state === 'empty' ? '아직 맡은 세션이 없어요.' : p.state === 'ask' && p.ask ? p.ask.q : p.steps.length ? p.job : p.line),
  p.state === 'ask' && [options(p, true), p.ask?.why && h('details', {}, h('summary', {}, '까닭 보기'), h('p', {}, p.ask.why))],
  link(p),
  p.steps.length > 0 && h('ol', { class: 'steps' }, p.steps.map((s) => h('li', { class: s.state }, s.text))),
  p.log.length > 0 && [h('h3', {}, '최근에 한 일'), h('ul', { class: 'log' }, p.log.map((x) => h('li', {}, time(x.at), h('p', {}, x.text))))],
  p.model && h('p', { class: 'dim' }, p.title && p.title !== p.full ? `${p.model}, 세션 이름은 ${p.title}` : p.model),
];
const task = (t) => h('li', {}, h('details', {}, h('summary', {}, t.team && [h('b', {}, t.team), ' '], t.title), h('p', {}, t.text), t.at > 0 && h('p', { class: 'dim' }, time(t.at)), t.link && h('a', { href: t.link, class: 'go' }, '세션 열기')));
const hands = (list) => (list.length === 1 && (!list[0].text || list[0].id.startsWith('mine/')) ? h('p', { class: 'mine' }, h('b', {}, '직접 할 일'), ' ', list[0].title) : list.length > 0 && h('details', { class: 'mine', open: unfolded }, h('summary', {}, h('b', {}, '직접 할 일'), ' ', h('span', { class: 'n' }, list.length)), h('ul', {}, list.map((t) => task({ ...t, team: '' })))));
const shut = () => h('button', { type: 'button', class: 'shut' }, '닫기');
const one = (p) => [shut(), h('h2', {}, p.full), (p.role || p.scheduled) && h('p', { class: 'dim' }, p.role || '정해 둔 때에 저절로 켜지는 예약 작업이에요.'), detail(p)];
/** 프로젝트 하나. 혼자 맡았으면 그 세션의 일까지, 여럿이면 누가 무엇을 하는지 보인다 */
function whole(p) {
  const who = p.people.map((id) => people.get(id)), asks = who.filter((x) => KEY.ask.includes(x.state) || KEY.stop.includes(x.state));
  return [shut(), h('h2', {}, p.name), p.now && h('p', {}, p.now), hands(tasks(p)), who.length === 1 ? detail(who[0]) : [
    asks.length > 0 && h('ul', { class: 'asks' }, asks.map(question)),
    who.length > 0 && h('ul', { class: 'roll' }, who.map((x) => h('li', {}, h('button', { type: 'button', 'data-id': x.id, class: `now ${x.state}` }, h('i', {}), h('b', {}, x.name), h('span', {}, WORD[x.state]), x.at ? time(x.at, x.state === 'work') : '')))), !who.length && h('p', { class: 'dim' }, '맡은 세션이 없어요.')]];
}
function drawSide() {
  const p = projects.get(picked), who = people.get(picked), asks = view.asks.map((id) => people.get(id)), list = view.todo;
  if (changed('side', p ? [p, tasks(p), p.people.map((id) => people.get(id))] : who ?? asks)) fill(about, p ? whole(p) : who ? one(who) : mine(asks));
  todo.hidden = !!(p ?? who) || !list.length;
  if (changed('todo', list)) {
    todo.querySelector('.n').textContent = list.length;
    fill(todo.querySelector('ul'), list.map(task));
  }
}

let was = '';
function show() {
  const { page, id } = route(), papers = page === 'me' || page === 'docs', lines = [missed > 1 && '연결이 끊겼어요. 다시 잇고 있어요.', ...(view?.notice ?? [])].filter(Boolean);
  if (was !== page) { if (was) leave(); was = page; $('#floor').hidden = papers; $('#paper').hidden = !papers; plan.hidden = board.hidden = page !== 'projects'; chart.hidden = page !== 'chart'; scrollTo(0, 0); }
  if (changed('notice', lines)) notice.replaceChildren(...lines.map((t) => h('p', {}, t)));
  if (view) {
    people = new Map(view.teams.flatMap((t) => t.people.map((p) => [p.id, { ...p, full: t.people.length < 2 ? t.name || p.name : `${t.name} ${p.name}` }])));
    projects = new Map(view.projects.map((p) => [`project/${p.name}`, { ...p, id: `project/${p.name}` }]));
    if (!people.has(picked) && !projects.has(picked)) picked = null;
    const count = Object.entries(KEY).map(([s, same]) => [s, [...people.values()].filter((p) => same.includes(p.state)).length]);
    if (changed('key', count)) $('#key').replaceChildren(...count.filter(([s, n]) => n || s !== 'stop').map(([s, n]) => h('li', { class: s }, h('i', {}), WORD[s], ' ', h('b', {}, String(n)))));
    if (changed('menu', [page, view.has, view.open])) fill($('#menu'), Object.entries(PAGES).filter(([k]) => view.has[k] ?? true).map(([k, name]) => h('a', { href: `#${k}`, 'aria-current': k === page && 'page' }, name, k === 'me' && view.open ? h('span', { class: 'badge', 'aria-label': `여쭐 것 ${view.open}` }, view.open) : '')));
    if (!papers) { if (page === 'chart') drawChart(); else { drawOffice(); drawBoard(); } drawSide(); fit(); }
    document.title = `${view.asks.length ? `(${view.asks.length}) ` : ''}ao-ai office`;
  }
  if (papers) draw(page, id);
  tick();
}
/** 한 창에 다 들어갈 때까지 칸을 두 번 줄인다. 좁은 창은 옆자리가 아래에 붙으므로 그만큼을 뺀다. 누를 때마다 바뀌지 않게 가장 클 때로 셈한다 */
function fit() {
  for (const el of [board, chart]) for (const size of ['', 'mid', 'small']) { el.className = size; if (el.hidden || el.getBoundingClientRect().bottom + scrollY <= (innerWidth > 960 ? innerHeight - 20 : innerHeight * .58)) break; }
}
/** 누른 것을 옆에 보인다. 다시 누르거나 닫으면 내 것으로 돌아온다 */
function choose(id) {
  const from = picked, inside = about.contains(document.activeElement);
  picked = !id || id === picked ? null : id; show(); side.scrollTop = 0;
  if (inside && from && !picked) document.querySelector(`.column > :not([hidden]) [data-id="${CSS.escape(from)}"]`)?.focus({ preventScroll: true });
}
$('#floor').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && view) choose(b.dataset.id); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked) choose(null); });
about.addEventListener('toggle', (e) => { if (e.target.matches('.mine')) unfolded = e.target.open; }, true); // 펼친 것은 다시 그려도 그대로 둔다
todo.open = localStorage.getItem('todo') === 'open';
todo.addEventListener('toggle', () => localStorage.setItem('todo', todo.open ? 'open' : 'shut'));

async function look() {
  if (busy) return;
  busy = true; clearTimeout(timer);
  try {
    const r = await fetch('api/office', { signal: AbortSignal.timeout(8000) }), text = r.ok ? await r.text() : null;
    if (text === null) throw new Error(r.status);
    if (text !== got) { view = JSON.parse(text); got = text; }
    missed = 0;
  } catch { missed++; }
  busy = false; show();
  timer = setTimeout(look, document.hidden ? 15_000 : 2_000);
}
addEventListener('resize', fit);
new ResizeObserver(() => { if (view && !plan.hidden) { drawOffice(); tick(); fit(); } }).observe(plan);
addEventListener('hashchange', () => { picked = null; show(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
look();
