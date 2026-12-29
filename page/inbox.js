// 답할 것. 세션마다 찾아가 답하지 않게 물음, 허락, 직접 할 일을 한 줄로 모았다. 누른 답은 서버가 받을 곳에 넘긴다.
// 허락은 누르는 것으로 끝나지 않는다. 고른 것을 문장으로 모아 복사하고, 모으는 세션(boss)을 열어 직접 말하게 한다
import { api, h, time } from './dom.js';

const LATE = 5 * 60_000; // 이만큼 지나도 받지 않은 답은 알린다
const typed = new Map(), ticked = new Set(), sending = new Map(), known = new Map(), unfolded = new Set(localStorage.getItem('todo') === 'open' ? ['hands'] : []); // 쓰다 만 글, 허락하려고 고른 것, 보내는 답, 사라진 물음의 고를 것, 펼친 것
let list = [], shown = [], icons = new Map(), boss = null, open, redo = null, last = [], copied = null, note = '', act = { draw() {}, refresh: async () => {} }; // list: 답할 것 모두, shown: 그 가운데 지금 보이는 것, icons: 앱의 이름 → 아이콘, open: 펼친 물음. 정하지 않았으면 맨 앞의 것, null이면 모두 접었다. redo: 답을 바꾸려고 다시 펼친 것, last: 방금 답한 것

const key = (x) => [x.id, x.q, x.say].filter(Boolean).join(' '), find = (k) => list.find((x) => key(x) === k), live = (x) => !x.said && !sending.has(key(x)), best = (x) => x.options.find((o) => o.best)?.label;
const iga = (word) => `${word}${(word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '이' : '가'}`, sentence = (x) => `${x.team}: ${x.say}`;
const easy = () => shown.filter((x) => x.kind === 'pick' && best(x) && live(x)), yes = () => shown.filter((x) => x.kind === 'allow' && live(x) && ticked.has(key(x)));
/** 답을 보냈는데 아직 아무도 받지 않았다 */
const stale = (x) => !!x.said && !x.paper && !x.said.allow && !x.said.got && Date.now() - x.said.at > LATE;
/** 답이 가지 않았거나 허락한 일이 안 됐다. 접어 두지 않고 위에 보인다 */
const wrong = (x) => !sending.has(key(x)) && !!x.said && (!x.said.ok || stale(x));
/** 아직 답하지 않은 것의 수. 직접 할 일은 따로 센다 */
export const left = (all) => all.filter((x) => x.kind !== 'todo' && live(x)).length;
/** 그 프로젝트의 일을 멈춰 세운 물음의 수. 급하지 않은 물음과 멈춘 세션은 아니다 */
export const holds = (all, team, stopped) => left(all.filter((x) => x.team === team && x.stuck && !stopped.has(x.by)));
/** 다시 그려야 하는지 볼 때 함께 보는 것 */
export const mind = () => [open, last, [...ticked], [...sending], [...unfolded], copied, note, list.filter(stale).length];
/** 글을 쓰는 중에는 다시 그리지 않는다. 한글이 쓰다가 끊긴다 */
export const typing = () => { const el = document.activeElement; return !!el?.matches?.('.inbox input[name="text"]') && el.value !== ''; };

const link = (x, word = '세션 열기') => x.link && h('a', { href: x.link, class: 'go' }, word);
const fold = (k, name, ...kids) => h('details', { class: 'why', 'data-fold': k, open: unfolded.has(k) }, h('summary', {}, name), kids);
const picks = (x, options) => options.length > 0 && h('div', { class: 'picks' }, options.map((o) => h('button', { type: 'button', class: o.best && 'best', 'data-do': 'pick', 'data-k': key(x), 'data-text': o.label }, h('b', {}, o.label), o.best && !o.label.includes('추천') && h('em', {}, '추천'), o.line && h('span', {}, o.line))));
const write = (x, hint = '답 쓰기') => h('form', { class: 'write', 'data-k': key(x) }, h('input', { name: 'text', value: typed.get(key(x)), placeholder: hint, 'aria-label': `${x.q} ${hint}`, autocomplete: 'off' }), h('button', { class: 'solid' }, '보내기'));
const app = (x, same) => h('span', { class: 'app' }, same ? '' : x.team), rows = (some, draw) => h('ul', {}, some.map((x, i) => draw(x, i > 0 && some[i - 1].team === x.team)));
const row = (kind, same) => (same ? `ask-row ${kind} same` : `ask-row ${kind}`);

/** 답이 어디까지 갔나 */
const how = (x) => {
  const s = x.said; if (sending.has(key(x)) || !s) return '보내는 중';
  return s.did ? (s.ok ? '끝났어요' : '하지 못했어요') : s.allow ? `${iga(boss?.name ?? '받은 곳')} 하고 있어요` : x.paper ? '적어 두었어요' : s.got ? '받았어요' : stale(x) ? '아직 받지 못했어요' : '보냈어요';
};
const again = (x) => x.kind === 'pick' && !sending.has(key(x)) && !x.said.allow && [' ', h('button', { type: 'button', 'data-do': 'again', 'data-k': key(x) }, '바꾸기')];
/** 답한 줄. 받았는지까지 보인다 */
function told(x, same) {
  const busy = sending.has(key(x)), bad = wrong(x);
  return h('li', { class: row(bad ? 'done bad' : 'done', same) }, h('div', { class: 'head' }, app(x, same), h('div', { class: 'said' }, h('b', {}, busy ? sending.get(key(x)) : x.said.text), h('small', {}, how(x), bad && [' ', link(x)], again(x)), h('span', { title: x.q }, (!busy && x.said.did) || x.q))));
}
/** 어느 칸이나 머리가 같다: 아이콘, 앱의 이름, 물은 때, 물음. 아이콘이 없으면 이름의 첫 글자를 둔다 */
const face = (x, q = x.q) => [icons.has(x.team) ? h('img', { class: 'icon', src: icons.get(x.team), alt: '' }) : h('i', { class: 'icon', 'aria-hidden': 'true' }, [...x.team][0]), h('span', { class: 'app' }, x.team), x.at > 0 && time(x.at), h('b', {}, q)];
/** 고를 것 한 칸. 펼치면 고를 것이 단추로 나온다 */
function pick(at) {
  return (x) => {
    const k = key(x), on = k === at, options = x.options.length ? x.options : known.get(k) ?? [];
    return h('li', { class: on ? 'query open' : 'query' }, h('button', { type: 'button', class: 'head', 'data-do': 'open', 'data-k': k, 'aria-expanded': String(on) }, face(x), !on && h('span', { class: 'peek' }, options.length ? `고를 것 ${options.length}개` : '답 쓰기')),
      on && h('div', { class: 'body' }, picks(x, options), !options.length && write(x), (x.why || options.length > 0) && h('div', { class: 'more' }, x.why && fold(`why ${k}`, '까닭 보기', h('p', {}, x.why)), options.length > 0 && fold(`other ${k}`, '다른 답 쓰기', write(x)))));
  };
}
/** 허락할 것 한 칸. 고르기만 하고, 말은 모으는 세션에서 한다 */
function allow(x) {
  const k = key(x), [first, ...others] = x.options;
  return h('li', { class: 'query' }, h('div', { class: 'head' }, face(x)), h('div', { class: 'body' }, first?.line && h('p', { class: 'sub' }, first.line), h('div', { class: 'acts' }, h('label', { class: 'mini' }, h('input', { type: 'checkbox', 'data-k': k, checked: ticked.has(k) }), '허락하기'),
    fold(`why ${k}`, '자세히', x.why && h('p', {}, x.why), h('p', {}, h('b', {}, '허락할 말'), ' ', x.say), x.last && h('p', {}, h('b', {}, '마지막에 할 것'), ' ', x.last), picks(x, others.map((o) => ({ ...o, best: false })))))));
}
/** 여기서 답할 수 없어 그 세션에 가야 하는 것 한 칸. 떠 있는 허락 창은 하던 일을 아래에 적는다 */
function go(x) {
  const [asked, doing] = /^허락해 주세요(?:: (.+)|\.)$/.exec(x.q) ?? [];
  return h('li', { class: 'query' }, h('div', { class: 'head' }, face(x, asked && '도구를 쓰게 허락해 주세요')), h('div', { class: 'body' }, doing && h('p', { class: 'sub' }, doing), h('div', { class: 'acts' }, x.link && h('a', { href: x.link, class: 'mini blue' }, '세션 열기'), x.here && h('button', { type: 'button', class: 'mini', 'data-do': 'did', 'data-k': key(x) }, '했어요'), x.why && fold(`why ${key(x)}`, '까닭 보기', h('p', {}, x.why)))));
}
/** 손으로 할 일. 한 뒤에 했다고 누르거나 할 말을 적는다 */
const hand = (x, same) => (live(x) ? h('li', { class: row('go-row', same) }, h('div', { class: 'head' }, app(x, same), fold(`do ${key(x)}`, x.q, x.why && h('p', {}, x.why), link(x), x.here && write(x, '할 말 쓰기')), x.here && h('button', { type: 'button', class: 'mini', 'data-do': 'did', 'data-k': key(x) }, '했어요'))) : told(x, same));
const shut = (k, name, count, body) => h('details', { 'data-fold': k, open: unfolded.has(k) }, h('summary', {}, `${name} `, h('span', { class: 'n' }, count)), body);

/** 답할 것 한 벌. 물음 하나가 한 칸이고, 답한 것과 손으로 할 일은 맨 아래에 접는다. all은 보일 것이고, 프로젝트나 세션 하나의 것만 볼 때도 고른 것과 펼친 것은 whole에 맞춰 남긴다 */
export function inbox(all, to, whole = all, marks = icons) {
  const part = all !== whole; list = whole; shown = all; boss = to; icons = marks; for (const x of whole) if (x.options.length) known.set(key(x), x.options);
  for (const k of ticked) if (!find(k) || !live(find(k))) ticked.delete(k);
  if (copied && !copied.keys.some((k) => find(k) && live(find(k)))) copied = null; // 모으는 세션이 받았다
  if (open && (!find(open) || (open !== redo && !live(find(open))))) open = undefined; // 사라졌거나 다른 곳에서 답하셨다
  const now = (x) => live(x) || (key(x) === redo && redo === open), of = (kind) => all.filter((x) => x.kind === kind && now(x)), asks = of('pick'), oks = of('allow'), goes = of('go'), hands = all.filter((x) => x.kind === 'todo'); // 답을 바꾸려고 다시 펼친 것도 한 칸이다
  const n = left(all), first = asks.find(live), at = open === undefined || (open && !all.some((x) => key(x) === open)) ? first && key(first) : open, mine = copied?.keys.some((k) => all.some((x) => key(x) === k)) && copied, go1 = yes(), quick = easy().length, does = hands.filter(live).length;
  const old = all.filter((x) => x.kind !== 'todo' && !now(x)).sort((a, b) => (b.said?.at ?? Infinity) - (a.said?.at ?? Infinity)), bad = old.filter(wrong), done = old.filter((x) => !wrong(x)), sent = last.map(find).filter((x) => x && all.includes(x) && !now(x) && !wrong(x));
  if (part && !all.length) return null;
  return h('div', { class: part ? 'inbox part' : 'inbox' },
    (!part || n + sent.length > 0) && h('div', { class: 'top-line' }, h('h2', {}, n ? ['답할 것 ', h('span', { class: 'badge' }, n)] : '답할 것이 없어요'), sent.length > 0 && h('p', { class: 'sent', role: 'status' }, sent.length > 1 ? `${sent.length}개를 보냈어요` : [how(sent[0]), again(sent[0])]), quick > 1 && h('button', { type: 'button', class: 'solid', 'data-do': 'all' }, `${quick}개 모두 추천대로`)),
    note && h('p', { class: 'note', role: 'status' }, note),
    bad.length > 0 && rows(bad, told),
    asks.length + oks.length + goes.length > 0 && h('ul', { class: 'asks' }, asks.map(pick(at)), oks.map(allow),
      go1.length > 0 && !mine && h('li', {}, h('a', { class: 'solid send', href: boss?.link, 'data-do': 'hand' }, `허락한 ${go1.length}개, ${boss?.name}에게 맡기기`)),
      mine && h('li', { class: 'copied' }, h('p', { role: 'status' }, mine.ok ? `복사했어요. 열린 ${boss?.name} 대화에 붙여 넣고 보내면 끝나요.` : '복사하지 못했어요. 아래 글을 직접 복사해 주세요.'), h('blockquote', {}, mine.text), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'go', 'data-do': 'copy' }, '다시 복사'), boss && h('a', { href: boss.link, class: 'go' }, '다시 열기'), h('button', { type: 'button', class: 'go', 'data-do': 'stop' }, '다시 고르기'))),
      goes.map(go)),
    done.length + hands.length > 0 && h('div', { class: 'folds' }, done.length > 0 && shut('done', '답한 것', done.length, rows(done, told)), hands.length > 0 && (part ? [h('h3', {}, '직접 할 일'), rows(hands, hand)] : shut('hands', '직접 할 일', does, rows(hands, hand)))));
}

/** 답을 보낸다. 적힌 것을 새로 읽을 때까지 보내는 중으로 둔다 */
async function say(pairs) {
  for (const [x, text] of pairs) sending.set(key(x), text);
  last = pairs.map(([x]) => key(x)); note = ''; open = redo = undefined; act.draw(true); document.querySelector('.inbox [aria-expanded="true"]')?.focus({ preventScroll: true });
  for (const [x, text] of pairs) {
    try { await api('api/answer', { id: x.id, q: x.q, text }); typed.delete(key(x)); } catch (e) { sending.delete(key(x)); note = e.status === 409 ? '그사이 물음이 바뀌었어요. 새로 읽었으니 다시 봐 주세요.' : '보내지 못한 답이 있어요. 다시 눌러 주세요.'; }
  }
  await act.refresh(); for (const [x] of pairs) sending.delete(key(x)); act.draw();
}
/** 앱 안의 브라우저 창처럼 clipboard를 막아 둔 곳에서는 글을 골라 복사하는 옛 방법을 쓴다 */
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 막혀 있다 */ }
  const el = h('textarea', { 'aria-hidden': 'true' }, text); document.body.append(el); el.select();
  try { return document.execCommand('copy'); } finally { el.remove(); }
}
/** 허락할 말을 복사한 뒤에 모으는 세션을 연다 */
async function handOver(go) {
  const some = go ? yes() : copied.keys.map(find).filter(Boolean), text = ['아래를 허락할게요. 그대로 해 주세요.', ...some.map((x, i) => `${i + 1}. ${sentence(x)}`)].join('\n'), ok = await copy(text);
  copied = { ok, text, keys: some.map(key) }; act.draw();
  if (go && ok && boss?.link) location.href = boss.link;
}

/** draw는 옆자리를 다시 그리고, refresh는 지금 모습을 새로 받는다 */
export function listen(box, todo) {
  act = todo;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.inbox [data-do]'); if (!b) return;
    const { do: what, k, text } = b.dataset, x = find(k);
    if (e.detail > 1 && ['pick', 'did', 'all'].includes(what)) return; // 답하면 그 자리에 다음 물음이 올라온다. 잇따라 누른 것은 그 물음의 답이 아니다
    if (what === 'open') open = b.getAttribute('aria-expanded') === 'true' ? null : k;
    else if (what === 'again') open = redo = k;
    else if (what === 'stop') copied = null;
    else if (what === 'hand' || what === 'copy') { e.preventDefault(); return void handOver(what === 'hand'); }
    else if (what === 'all') return void say(easy().map((y) => [y, best(y)]));
    else if (x) return void say([[x, what === 'did' ? '했어요' : text]]);
    act.draw(); if (what === 'again') document.querySelector('.inbox [aria-expanded="true"]')?.focus(); // 바꿀 물음이 보이는 데까지 올라간다
  });
  box.addEventListener('change', (e) => { const { k } = e.target.dataset; if (e.target.type !== 'checkbox' || !k) return; if (e.target.checked) ticked.add(k); else ticked.delete(k); copied = null; act.draw(); });
  box.addEventListener('input', (e) => { const k = e.target.form?.dataset.k; if (!k) return; if (e.target.value) typed.set(k, e.target.value); else typed.delete(k); });
  box.addEventListener('submit', (e) => { const x = find(e.target.dataset.k), text = e.target.elements.text?.value.trim(); if (!e.target.matches('.write')) return; e.preventDefault(); if (x && text) { document.activeElement.blur(); say([[x, text]]); } });
  box.addEventListener('toggle', (e) => { const { fold: k } = e.target.dataset; if (!k) return; if (e.target.open) unfolded.add(k); else unfolded.delete(k); if (k === 'hands') localStorage.setItem('todo', e.target.open ? 'open' : 'shut'); }, true); // 펼친 것은 다시 그려도 그대로 둔다
}
