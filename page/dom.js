// 화면이 함께 쓰는 작은 것들. 글은 모두 글자로만 넣어, 글 속의 태그가 살아나지 않는다
export const $ = (s) => document.querySelector(s);
export const WORD = { work: '일하는 중', wait: '명령 도는 중', ask: '답 기다림', stop: '멈춤', rest: '쉬는 중', empty: '빈자리' };
export const KEY = { work: ['work', 'wait'], ask: ['ask'], stop: ['stop'], rest: ['rest'] }; // 맨 위에서 함께 세는 상태
/** 맨 위에 적는 숫자: [상태, 말, 수]. 노란색만 사람이 아니라 물음을 센다. 물어 두고 쉬는 사람이 많아, 사람을 세면 답할 것이 있어도 0이 된다 */
export const tally = (people, asks) => Object.entries(KEY).map(([s, same]) => s === 'ask' ? [s, '답할 것', asks] : [s, WORD[s], people.filter((p) => same.includes(p.state)).length]).filter(([s, , n]) => n || s !== 'stop');

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  el.append(...kids.flat(9).filter((k) => k != null && k !== false && k !== '' && k !== 0));
  return el;
}
/** 12분째, 3시간 전. 글은 tick이 채우고 그릴 때마다 새로 적는다 */
export const time = (at, going = false) => h('time', { 'data-at': at, 'data-going': going });
export function tick() {
  for (const t of document.querySelectorAll('time')) {
    const m = Math.floor((Date.now() - t.dataset.at) / 60_000), long = m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간` : `${Math.floor(m / 1440)}일`, text = m < 1 ? '방금' : 'going' in t.dataset ? `${long}째` : `${long} 전`;
    if (t.textContent !== text) t.textContent = text;
  }
}
/** 이 맥의 서버에 묻고 적는다. body가 있으면 적는 것이다 */
export async function api(url, body) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  if (!r.ok) throw Object.assign(new Error(r.status), { status: r.status });
  return r.json();
}
/** 그것이 무엇인지. 순서가 아니라 무엇에 대한 단추인지로 알아본다 */
const markOf = (el) => JSON.stringify([el.tagName, el.name ?? '', el.getAttribute('href'), { ...el.dataset }, el.form?.dataset.k, el.tagName === 'SUMMARY' && el.parentNode.dataset.fold]);
/** 속을 갈아 끼워도 고르고 있던 자리는 그대로 둔다. 그것이 사라졌으면 옆의 것으로 옮기지 않는다. 모르고 누르면 다른 물음에 답하게 된다 */
export function fill(box, ...kids) {
  const at = document.activeElement, inside = at !== document.body && box.contains(at), mark = inside && markOf(at);
  box.replaceChildren(...kids.flat(9).filter(Boolean));
  if (inside && at !== document.activeElement) (box.contains(at) ? at : [...box.querySelectorAll('a, button, summary, input')].find((el) => markOf(el) === mark))?.focus({ preventScroll: true });
}
const said = new Map();
/** 이 자리에 그린 것이 바뀌었나 */
export const changed = (name, now) => { const text = JSON.stringify(now); if (said.get(name) === text) return false; said.set(name, text); return true; };
export const forget = (name) => said.delete(name);

/** 우리 문서에 쓰는 만큼만 아는 마크다운 */
const inline = (s) => {
  const out = [], re = /`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s)"'<>]*[^\s)"'<>.,])/g, web = (href, text) => h('a', { href, target: '_blank', rel: 'noreferrer' }, text);
  let at = 0;
  for (let m; (m = re.exec(s)); at = re.lastIndex) {
    if (m.index > at) out.push(s.slice(at, m.index));
    out.push(m[1] !== undefined ? h('code', {}, m[1]) : m[2] !== undefined ? h('strong', {}, inline(m[2])) : m[5] ? web(m[5], m[5]) : /^https?:/.test(m[4]) ? web(m[4], m[3]) : m[3]);
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
};
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));
const ITEM = /^(\s*)([-*]|\d+[.)]) (.*)$/, HEAD = /^\\?(#{1,4}) (.*)$/, ROW = /^\s*\|/;
export function md(text) {
  const lines = String(text ?? '').replace(/\r/g, '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '').split('\n'), out = [];
  for (let i = 0; i < lines.length;) {
    const l = lines[i], head = HEAD.exec(l);
    if (!l.trim()) i++;
    else if (head) { out.push(h(`h${head[1].length}`, {}, inline(head[2]))); i++; }
    else if (/^```/.test(l)) { const from = ++i; while (i < lines.length && !/^```/.test(lines[i])) i++; out.push(h('pre', {}, h('code', {}, lines.slice(from, i++).join('\n')))); }
    else if (ROW.test(l) && /^\s*\|[\s:|-]+$/.test(lines[i + 1] ?? '')) {
      const rows = [h('tr', {}, cells(l).map((c) => h('th', {}, inline(c))))];
      for (i += 2; ROW.test(lines[i] ?? ''); i++) rows.push(h('tr', {}, cells(lines[i]).map((c) => h('td', {}, inline(c)))));
      out.push(h('div', { class: 'scroll' }, h('table', {}, rows)));
    } else if (/^(-{3,}|\*{3,})$/.test(l.trim())) { out.push(h('hr', {})); i++; }
    else if (/^>/.test(l)) { const from = i; while (/^>/.test(lines[i] ?? '')) i++; out.push(h('blockquote', {}, md(lines.slice(from, i).map((x) => x.replace(/^> ?/, '')).join('\n')))); }
    else if (ITEM.test(l)) {
      const open = []; // 들여 쓴 만큼 목록을 겹친다
      for (; i < lines.length; i++) {
        const m = ITEM.exec(lines[i]);
        if (!m) { if (/^\s+\S/.test(lines[i]) && open.length) { open.at(-1).el.lastChild.append(h('br', {}), ...inline(lines[i].trim())); continue; } break; }
        const deep = m[1].length, number = /\d/.test(m[2]);
        while (open.length > 1 && open.at(-1).deep > deep) open.pop();
        if (!open.length || deep > open.at(-1).deep) { const el = h(number ? 'ol' : 'ul', { start: number && parseInt(m[2], 10) }); if (open.length) open.at(-1).el.lastChild.append(el); else out.push(el); open.push({ deep, el }); }
        open.at(-1).el.append(h('li', {}, inline(m[3])));
      }
    } else { const from = i++; while (i < lines.length && lines[i].trim() && !HEAD.test(lines[i]) && !/^(```|>|\s*\|)/.test(lines[i]) && !ITEM.test(lines[i])) i++; out.push(h('p', {}, inline(lines.slice(from, i).join(' ')))); }
  }
  return out;
}
