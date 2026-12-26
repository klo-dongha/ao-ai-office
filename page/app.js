// 2초마다 조직도를 받아 바뀐 자리만 다시 그린다. 보기만 하고 아무것도 보내지 않는다. 글은 모두 글자로만 넣는다
const WORD = { work: '일하는 중', wait: '명령 도는 중', ask: '답 기다림', stop: '멈춤', rest: '쉬는 중', empty: '빈자리' };
const KEY = { work: ['work', 'wait'], ask: ['ask'], stop: ['stop'], rest: ['rest'] }; // 맨 위에서 함께 세는 상태

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  el.append(...kids.flat().filter((k) => k != null && k !== false && k !== '' && k !== 0));
  return el;
}
/** 12분째, 3시간 전. 글은 tick이 채우고 그릴 때마다 새로 적는다 */
const time = (at, going = false) => h('time', { 'data-at': at, 'data-going': going });
function tick() {
  for (const t of document.querySelectorAll('time')) {
    const m = Math.floor((Date.now() - t.dataset.at) / 60_000), long = m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간` : `${Math.floor(m / 1440)}일`, text = m < 1 ? '방금' : 'going' in t.dataset ? `${long}째` : `${long} 전`;
    if (t.textContent !== text) t.textContent = text;
  }
}
/** 속을 갈아 끼워도 고르고 있던 자리는 그대로 둔다 */
function fill(box, ...kids) {
  const all = () => [...box.querySelectorAll('a, button, summary')], at = document.activeElement, i = all().indexOf(at);
  box.replaceChildren(...kids.flat().filter(Boolean));
  if (i >= 0 && at !== document.activeElement) (box.contains(at) ? at : all()[i])?.focus({ preventScroll: true });
}
const $ = (s) => document.querySelector(s), chart = $('#chart'), side = $('#side'), about = $('#about'), todo = $('#todo'), notice = $('#notice'), said = new Map();
/** 이 자리에 그린 것이 바뀌었나 */
const changed = (name, now) => { const text = JSON.stringify(now); if (said.get(name) === text) return false; said.set(name, text); return true; };

let view = null, picked = null, people = new Map(), got = '', missed = 0, busy = false, timer = 0;
const seats = new Map(), me = h('button', { type: 'button', class: 'me' });

/** 한 자리. 단추는 그대로 두고 속만 바꾼다 */
function seat(p, name = p.name) {
  if (!seats.has(p.id)) seats.set(p.id, h('button', { type: 'button', 'data-id': p.id }));
  const el = seats.get(p.id), done = p.steps.filter((s) => s.state === 'done').length;
  if (changed(`seat ${p.id}`, [name, p.state, p.at, p.steps, p.id === picked])) {
    el.className = `seat ${p.state}`; el.title = [name, p.role].filter(Boolean).join(': '); el.setAttribute('aria-label', `${name}, ${WORD[p.state]}`); el.setAttribute('aria-pressed', p.id === picked);
    fill(el, h('b', {}, name), p.state !== 'rest' && h('span', {}, WORD[p.state]), p.at ? time(p.at, p.state === 'work') : '', p.steps.length ? h('span', { class: 'bar', role: 'img', 'aria-label': `할 일 ${p.steps.length}가지 가운데 ${done}가지를 마쳤어요` }, p.steps.map((s) => h('i', { class: s.state }))) : '');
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
  for (const id of seats.keys()) if (!people.has(id)) { seats.delete(id); said.delete(`seat ${id}`); }
}

const link = (p) => p.link && h('a', { href: p.link, class: `go ${p.state}` }, p.state === 'ask' ? '답하기' : '세션 열기');
const mine = (asks) => [
  h('h2', {}, '답할 것 ', h('span', { class: 'n' }, asks.length)),
  asks.length ? h('ul', { class: 'asks' }, asks.map((p) => h('li', { class: p.state }, h('button', { type: 'button', 'data-id': p.id }, h('b', {}, p.full), ' ', time(p.at), h('span', {}, /^[^?]*\?/.exec(p.line)?.[0] ?? p.line)), link(p)))) : h('p', { class: 'dim' }, '답할 것이 없어요.'),
];
const one = (p) => [
  h('button', { type: 'button', class: 'shut' }, '닫기'),
  h('h2', {}, p.full),
  (p.role || p.scheduled) && h('p', { class: 'dim' }, p.role || '정해 둔 때에 저절로 켜지는 예약 작업이에요.'),
  h('p', { class: `now ${p.state}` }, h('i', {}), WORD[p.state], ' ', p.at ? time(p.at, p.state === 'work') : ''),
  p.state !== 'rest' && h('p', { class: 'q' }, p.state === 'empty' ? '아직 맡은 세션이 없어요.' : p.state === 'ask' && p.ask ? p.ask.q : p.steps.length ? p.job : p.line),
  p.state === 'ask' && p.ask?.options.length > 0 && h('ul', { class: 'options' }, p.ask.options.map((o) => h('li', {}, h('b', {}, o.label), o.line && ` ${o.line}`))),
  link(p),
  p.steps.length > 0 && h('ol', { class: 'steps' }, p.steps.map((s) => h('li', { class: s.state }, s.text))),
  p.log.length > 0 && [h('h3', {}, '최근에 한 일'), h('ul', { class: 'log' }, p.log.map((x) => h('li', {}, time(x.at), h('p', {}, x.text))))],
  p.model && h('p', { class: 'dim' }, p.title && p.title !== p.full ? `${p.model}, 세션 이름은 ${p.title}` : p.model),
];
function drawSide() {
  const p = people.get(picked), asks = view.asks.map((id) => people.get(id)), list = view.todo;
  if (changed('side', p ?? asks)) fill(about, ...(p ? one(p) : mine(asks)));
  todo.hidden = !!p || !list.length;
  if (changed('todo', list)) {
    todo.querySelector('.n').textContent = list.length;
    fill(todo.querySelector('ul'), list.map((t) => h('li', {}, h('details', {}, h('summary', {}, t.title), h('p', {}, t.text), h('p', { class: 'dim' }, t.team, ' ', time(t.at)), t.link && h('a', { href: t.link, class: 'go' }, '세션 열기')))));
  }
}

function show() {
  const lines = [missed > 1 && '연결이 끊겼어요. 다시 잇고 있어요.', ...(view?.notice ?? [])].filter(Boolean);
  if (changed('notice', lines)) notice.replaceChildren(...lines.map((t) => h('p', {}, t)));
  if (view) {
    people = new Map(view.teams.flatMap((t) => t.people.map((p) => [p.id, { ...p, full: t.people.length < 2 ? t.name || p.name : `${t.name} ${p.name}` }])));
    if (!people.has(picked)) picked = null;
    const count = Object.entries(KEY).map(([s, same]) => [s, [...people.values()].filter((p) => same.includes(p.state)).length]);
    if (changed('key', count)) $('#key').replaceChildren(...count.filter(([s, n]) => n || s !== 'stop').map(([s, n]) => h('li', { class: s }, h('i', {}), WORD[s], ' ', h('b', {}, String(n)))));
    drawChart(); drawSide();
    document.title = `${view.asks.length ? `(${view.asks.length}) ` : ''}ao-ai office`;
  }
  tick();
}
/** 누른 사람을 옆에 보인다. 다시 누르거나 닫으면 내 것으로 돌아온다 */
function choose(id) {
  const from = picked, inside = about.contains(document.activeElement);
  picked = !id || id === picked ? null : id; show(); side.scrollTop = 0;
  if (inside && from && !picked) seats.get(from)?.focus({ preventScroll: true });
}
document.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && view) choose(b.dataset.id); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked) choose(null); });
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
look();
