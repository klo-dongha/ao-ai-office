// '나에 대해'와 '공통 문서'. 이 화면이 쓰는 것은 여기의 둘뿐이다: 고른 답과 고친 문서
import { $, changed, fill, forget, h, md, tick, time } from './dom.js';

const box = $('#paper'), drafts = new Map(), typed = new Map(); // 고치다 만 문서와 쓰다 만 답은 다른 쪽에 다녀와도 남는다
let must = true, note = '', openQ, shown = null, drawing = null, last = [];
async function api(url, body) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  if (!r.ok) throw Object.assign(new Error(r.status), { status: r.status });
  return r.json();
}
const noted = () => h('p', { class: 'note', role: 'status' }, note);
function say(text) { note = text; const el = box.querySelector('.note'); if (el) el.textContent = text; }

const best = (o) => o.best && !o.label.includes('추천') && h('em', {}, '추천');
const choice = (q) => (o) => h('li', {}, h('button', { type: 'button', class: o.best && 'best', 'data-q': q.id, 'data-answer': o.label }, h('b', {}, o.label), best(o), o.line && h('span', {}, o.line)));
/** 나에 대한 글 한 덩이. 표가 있으면 그대로 보이고, 글뿐이면 제목만 두고 접는다 */
const known = (text) => {
  const [title, ...rest] = text.split('\n'), body = rest.join('\n');
  return /^\s*\|/m.test(body) ? h('div', { class: 'md' }, md(`## ${text}`)) : h('details', {}, h('summary', {}, title), h('div', { class: 'md' }, md(body)));
};
const card = (q, i) => h('details', { name: 'q', class: 'card', 'data-q': q.id, open: openQ === undefined ? i === 0 : openQ === q.id },
  h('summary', {}, h('b', {}, q.id), h('span', {}, q.app)),
  q.why && h('p', { class: 'dim' }, q.why),
  q.options.length > 0 && h('ul', { class: 'choices' }, q.options.map(choice(q))),
  h('form', { 'data-q': q.id }, h('input', { name: 'text', value: typed.get(q.id), placeholder: q.options.length ? '다른 답 쓰기' : '답 쓰기', 'aria-label': `${q.id} 답 쓰기`, autocomplete: 'off' }), h('button', { class: 'go' }, '적기')));

async function me() {
  const data = await api('api/me'), free = must || !typed.size; must = false; // 쓰는 중에는 다시 그리지 않는다
  if (!free || !changed('paper', ['me', data])) return;
  const left = data.questions.filter((q) => !q.answer), said = data.questions.filter((q) => q.answer);
  if (openQ && !left.some((q) => q.id === openQ)) openQ = undefined;
  fill(box, h('div', { class: 'me-page' },
    h('section', {}, h('h2', {}, '더 알아야 되는 것 ', h('span', { class: 'n' }, left.length)), noted(), left.length ? left.map(card) : h('p', { class: 'dim' }, '지금은 여쭐 것이 없어요. 세션이 궁금한 것이 생기면 여기에 적어요.'),
      said.length > 0 && [h('h2', {}, '답하신 것'), h('ul', { class: 'answers' }, said.map((q) => h('li', {}, h('span', {}, q.id), h('b', {}, q.answer), h('button', { type: 'button', class: 'go', 'data-q': q.id, 'data-answer': '' }, '다시 고르기'))))]),
    data.about && h('section', { class: 'about' }, h('div', { class: 'tools' }, h('h2', {}, '나에 대해 아는 것'), data.file && h('a', { href: `#docs/${encodeURIComponent(data.file)}`, class: 'go' }, '고치기')), data.about.split(/^## /m).slice(1).map(known))));
  tick();
}

const row = (at) => (d) => h('li', {}, h('a', { href: `#docs/${encodeURIComponent(d.id)}`, 'aria-current': d.id === at && 'page' }, h('b', {}, d.title), ' ', time(d.at), h('span', {}, d.line)));
const tools = (...kids) => h('div', { class: 'tools' }, h('a', { href: '#docs', class: 'go back' }, '목록'), kids);
const sheet = (d) => [
  tools(h('span', { class: 'dim' }, '고친 때 ', time(d.at)), h('button', { type: 'button', class: 'go', 'data-edit': d.id }, '고치기')), noted(), h('article', { class: 'md' }, md(d.text)),
  d.log.length > 0 && [h('h2', {}, '바뀐 기록'), h('ul', { class: 'log' }, d.log.map((x) => h('li', {}, time(x.at), h('p', {}, x.text))))],
];
const editor = (id, draft) => h('form', { class: 'editor', 'data-id': id }, tools(h('button', { class: 'go' }, '저장'), h('button', { type: 'button', class: 'go', 'data-stop': id }, '그만두기')), noted(), h('textarea', { name: 'text', spellcheck: 'false', 'aria-label': '문서 고치기' }, draft.text));

async function docs(id) {
  const list = await api('api/docs'), wide = innerWidth > 960, at = id || (wide && list[0]?.id) || '', fresh = at !== shown?.id;
  if (fresh) note = ''; else if (box.querySelector('textarea')) return; // 쓰는 중에는 다시 그리지 않는다
  const draft = drafts.get(at), doc = !at || draft ? null : await api(`api/doc?id=${encodeURIComponent(at)}`).catch((e) => { if (e.status === 404) return null; throw e; });
  if (!changed('paper', ['docs', id, at, list, doc, !!draft])) return;
  shown = { ...doc, id: at };
  fill(box, h('div', { class: ['docs', id && 'open'].filter(Boolean).join(' ') },
    h('nav', { 'aria-label': '문서 목록' }, [...new Set(list.map((d) => d.group))].map((g) => [g && h('h2', {}, g), h('ul', {}, list.filter((d) => d.group === g).map(row(at)))])),
    at && h('section', { class: 'sheet' }, draft ? editor(at, draft) : doc ? sheet(doc) : h('p', { class: 'dim' }, '이 문서가 없어요.'))));
  if (fresh && id) scrollTo(0, 0);
  tick();
}

/** 지금 쪽을 그린다. 그리는 동안 또 부르면 끝난 뒤에 한 번 더 그린다. 연결이 끊긴 것은 app.js가 알린다 */
export async function draw(page, id = '') {
  last = [page, id];
  if (drawing) { drawing.again = true; return; }
  do { drawing = { again: false }; await (last[0] === 'me' ? me() : docs(last[1])).catch(() => {}); } while (drawing.again);
  drawing = null;
}
export function leave() { must = true; note = ''; openQ = undefined; shown = null; forget('paper'); box.replaceChildren(); }
/** 고치는 칸을 열거나 닫는다 */
function turn() { box.querySelector('textarea')?.remove(); forget('paper'); return draw(...last); }

async function answer(id, text) {
  try { await api('api/answer', { id, text }); } catch { return say('적지 못했어요. 다시 눌러 주세요.'); }
  typed.delete(id); must = true; openQ = text ? undefined : id; say(text ? '적어 두었어요. 그 프로젝트가 다음에 일할 때 따라요.' : '');
  await draw(...last);
}
async function save(id) {
  const { text, at } = drafts.get(id);
  try { await api('api/doc', { id, text, at }); } catch (e) { return say(e.status === 409 ? '고치는 사이에 다른 세션이 이 문서를 바꿨어요. 쓴 글을 복사해 두고 그만두기를 누르면 새 글이 보여요.' : '저장하지 못했어요. 쓴 글은 그대로 있으니 다시 눌러 주세요.'); }
  drafts.delete(id); note = '저장했어요. 세션이 다음에 읽을 때부터 따라요.';
  await turn();
}

box.addEventListener('click', (e) => {
  const { answer: text, q, edit, stop } = e.target.closest('button')?.dataset ?? {};
  if (text !== undefined) answer(q, text);
  else if (edit) { drafts.set(edit, { text: shown.text, was: shown.text, at: shown.at }); note = ''; turn().then(() => box.querySelector('textarea')?.focus({ preventScroll: true })); }
  else if (stop) { drafts.delete(stop); note = ''; turn(); }
});
box.addEventListener('input', (e) => { const { value, form } = e.target, { id, q } = form.dataset, draft = drafts.get(id); if (draft) draft.text = value; else if (value) typed.set(q, value); else typed.delete(q); });
box.addEventListener('submit', (e) => { e.preventDefault(); const { id, q } = e.target.dataset, text = e.target.elements.text.value; if (id) save(id); else if (text.trim()) answer(q, text.trim()); });
box.addEventListener('toggle', (e) => { const { q } = e.target.dataset; if (e.target.open) openQ = q; else if (openQ === q) openQ = null; }, true); // 펼친 물음은 다시 그려도 그대로 둔다
addEventListener('beforeunload', (e) => { if ([...drafts.values()].some((d) => d.text !== d.was)) e.preventDefault(); });
