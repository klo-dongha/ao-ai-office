// 2초마다 줄을 받아 바뀐 줄만 다시 그린다. 보기만 하고 아무것도 보내지 않는다. 글은 모두 글자로만 넣는다
const GROUPS = [['ask', '답할 것'], ['work', '일하는 중'], ['todo', '직접 할 일'], ['rest', '쉬는 중']];
const WORD = { ask: '답을 기다려요', stop: '멈췄어요', work: '일하는 중', wait: '기다리는 중', rest: '쉬는 중', todo: '할 일' };

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  el.append(...kids.flat().filter((k) => k != null && k !== false && k !== ''));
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

const head = (r) => h('summary', {},
  h('i', { role: 'img', 'aria-label': WORD[r.state] }),
  h('span', { class: 'who' }, r.app && h('span', { class: 'app' }, r.app), r.app && r.name && ' ', r.name),
  h('span', { class: 'line' }, r.line),
  h('span', { class: 'n' }, r.steps.length > 0 && `${r.steps.filter((s) => s.state === 'done').length}/${r.steps.length}`),
  time(r.at, r.state === 'work'),
  r.link && h('a', { href: r.link }, r.state === 'ask' ? '답하기' : '열기'));

const body = (r) => h('div', { class: 'more' },
  r.ask && h('p', { class: 'q' }, r.ask.q),
  r.ask?.options.length > 0 && h('ul', { class: 'options' }, r.ask.options.map((o) => h('li', {}, h('b', {}, o.label), o.line && ` ${o.line}`))),
  r.steps.length > 0 && h('ol', { class: 'steps' }, r.steps.map((s) => h('li', { class: s.state }, s.text))),
  r.log.length > 0 && h('ul', { class: 'log' }, r.log.map((x) => h('li', {}, time(x.at), h('p', {}, x.text)))),
  r.model && h('p', { class: 'model' }, r.model));

const lines = new Map(); // 줄 번호 → { el, key }
/** 펼친 줄과 읽던 자리가 그대로 있게, 바뀐 줄의 속만 갈아 끼운다 */
function draw(r) {
  const key = JSON.stringify(r), l = lines.get(r.id) ?? { el: h('details', {}), key: '' };
  lines.set(r.id, l);
  if (l.key !== key) {
    const here = l.el.contains(document.activeElement);
    l.key = key; l.el.className = `row ${r.state}`; l.el.replaceChildren(head(r), body(r));
    if (here) l.el.firstChild.focus({ preventScroll: true });
  }
  return l.el;
}
function put(box, els) {
  if (els.length === box.childElementCount && els.every((e, i) => box.children[i] === e)) return;
  const at = document.activeElement;
  box.replaceChildren(...els);
  if (at !== document.activeElement && box.contains(at)) at.focus({ preventScroll: true });
}

const main = document.querySelector('main'), notice = document.querySelector('#notice'), none = h('p', { class: 'none' }, '답할 것이 없어요.');
const groups = GROUPS.map(([id, name]) => {
  const n = h('span', { class: 'n' }), rows = h('div', {}), el = h('details', { class: 'group', hidden: true, open: (localStorage.getItem(id) ?? (id === 'todo' ? 'shut' : 'open')) === 'open' }, h('summary', {}, h('h2', {}, name), ' ', n), rows);
  el.addEventListener('toggle', () => localStorage.setItem(id, el.open ? 'open' : 'shut'));
  main.append(el);
  return { id, el, n, rows };
});

let view = null, got = '', missed = 0, busy = false, timer = 0;
function show() {
  const said = [missed > 1 && '연결이 끊겼어요. 다시 잇고 있어요.', ...(view?.notice ?? [])].filter(Boolean);
  if (notice.dataset.said !== said.join('\n')) { notice.dataset.said = said.join('\n'); notice.replaceChildren(...said.map((t) => h('p', {}, t))); }
  if (view) {
    for (const g of groups) {
      const mine = view.rows.filter((r) => r.group === g.id);
      g.n.textContent = mine.length || ''; g.el.hidden = !mine.length && g.id !== 'ask';
      put(g.rows, mine.length ? mine.map(draw) : [none]);
      if (g.id === 'ask') document.title = `${mine.length ? `(${mine.length}) ` : ''}ao-ai office`;
    }
    const ids = new Set(view.rows.map((r) => r.id));
    for (const id of lines.keys()) if (!ids.has(id)) lines.delete(id);
  }
  tick();
}
async function look() {
  if (busy) return;
  busy = true; clearTimeout(timer);
  try {
    const r = await fetch('api/rows', { signal: AbortSignal.timeout(8000) }), text = r.ok ? await r.text() : null;
    if (text === null) throw new Error(r.status);
    if (text !== got) { view = JSON.parse(text); got = text; }
    missed = 0;
  } catch { missed++; }
  busy = false; show();
  timer = setTimeout(look, document.hidden ? 15_000 : 2_000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
look();
