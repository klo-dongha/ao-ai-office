// 함께 쓰는 문서. 프로젝트 표, 끝낸 일, 나에 대한 것, 나에게 물을 것, 공통 문서를 마크다운 파일 그대로 읽고 쓴다.
// 쓰는 것은 둘뿐이다: 이 문서의 물음에 고른 답과 화면에서 고친 문서. 설정에 적은 파일 말고는 건드리지 않는다
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));
/** 글에 든 첫 표를 [{ 칸 이름: 값 }]으로 */
export function tableOf(text) {
  const lines = String(text ?? '').split('\n'), i = lines.findIndex((l, n) => /^\s*\|/.test(l) && /^\s*\|[\s:|-]+$/.test(lines[n + 1] ?? ''));
  if (i < 0) return [];
  const names = cells(lines[i]), rows = [];
  for (let n = i + 2; /^\s*\|/.test(lines[n] ?? ''); n++) rows.push(Object.fromEntries(cells(lines[n]).map((c, k) => [names[k] ?? k, c])));
  return rows;
}

/** 고를 것 한 줄: 이름 (추천) | 고르면 되는 일 */
export function optionOf(text) {
  const [name, ...line] = text.split(/\s*\|\s*/), label = name.replace(/\s*\(추천\)/, '').trim();
  return { label, line: line.join('. ').trim(), best: label !== name.trim() };
}
/** "## 물음?" 아래의 "- 프로젝트:", "- 왜:", "- 고르기:", "- 답:" */
export function questionsOf(text, now = Date.now()) {
  const whenOf = (s) => { const [, m, d, h, min] = /(\d+)월 (\d+)일 (\d+):(\d+)/.exec(s) ?? []; if (!m) return 0; const at = (y) => new Date(y, m - 1, d, h, min).getTime(), y = new Date(now).getFullYear(); return at(y) > now + 864e5 ? at(y - 1) : at(y); }; // 답한 때에는 해를 적지 않는다
  return String(text ?? '').split(/^## /m).slice(1).map((part) => {
    const [title, ...lines] = part.split('\n'), of = (k) => lines.flatMap((l) => (l.startsWith(`- ${k}:`) ? [l.slice(k.length + 3).trim()] : [])), said = /^(.*?)(?: \((\d+월 \d+일 \d\d:\d\d)\))?$/.exec(of('답')[0] ?? '');
    return { id: title.trim(), app: of('프로젝트')[0] ?? '', why: of('왜')[0] ?? '', options: of('고르기').map(optionOf), answer: said[1], at: said[2] ?? '', when: whenOf(said[2] ?? '') };
  });
}
/** "## 프로젝트" 아래의 "- 12-28 한 일". 새것을 위에 적는다 */
export const donesOf = (text) => String(text ?? '').split(/^## /m).slice(1).map((part) => {
  const [name, ...lines] = part.split('\n');
  return { name: name.trim(), items: lines.flatMap((l) => { const [, m, d, what] = /^- (?:\d{4}-)?(\d\d?)-(\d\d?) (.+)$/.exec(l.trimEnd()) ?? []; return what ? [{ day: `${+m}.${+d}`, text: what.trim() }] : []; }) };
}).filter((p) => p.items.length);
/** 그 물음에 답을 적은 글. 빈 답은 적어 둔 답을 지운다. 그 물음이 없으면 null */
export function answerIn(text, id, answer, now) {
  const parts = text.split(/^(?=## )/m), i = parts.findIndex((p) => p.startsWith('## ') && p.slice(3).split('\n')[0].trim() === id);
  if (i < 0) return null;
  const d = new Date(now), two = (n) => String(n).padStart(2, '0'), say = String(answer).replace(/\s+/g, ' ').trim(), rest = parts[i].split('\n').filter((l) => !/^- 답:/.test(l)).join('\n').trimEnd();
  parts[i] = `${rest}${say ? `\n- 답: ${say} (${d.getMonth() + 1}월 ${d.getDate()}일 ${two(d.getHours())}:${two(d.getMinutes())})` : ''}\n${i < parts.length - 1 ? '\n' : ''}`;
  return parts.join('');
}

const plain = (s) => s.replace(/[*`]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
const git = (file, ...args) => new Promise((ok) => execFile('git', ['-C', path.dirname(file), ...args, '--', path.basename(file)], (e, out) => ok(e ? '' : out)));
export class Clash extends Error {}

/** saved는 화면에서 쓴 뒤에 부른다: saved({ file, what }) */
export function openPapers({ root = '', projects = '', done = '', about = '', questions = '', docs = [], saved = null } = {}) {
  const read = (f) => (f ? fs.readFile(f, 'utf8').catch(() => '') : ''), at = async (f) => Math.floor((await fs.stat(f)).mtimeMs);
  let queue = Promise.resolve(); // 한 번에 하나씩 쓴다
  const inTurn = (f) => { const next = queue.then(f, f); queue = next.catch(() => {}); return next; };
  async function write(file, text, what) { const temp = `${file}.${process.pid}.tmp`; await fs.writeFile(temp, text); await fs.rename(temp, file); await saved?.({ file, what }); }
  async function files() {
    const out = [];
    for (const { group = '', path: p, title } of docs) {
      const all = (await fs.stat(p).catch(() => null))?.isDirectory() ? (await fs.readdir(p)).filter((x) => x.endsWith('.md')).sort().map((x) => path.join(p, x)) : [p];
      for (const file of all) out.push({ id: path.relative(root || path.dirname(p), file), group, title, file });
    }
    return out;
  }
  const find = async (id) => (await files()).find((d) => d.id === id);
  return {
    has: { me: !!(about || questions), docs: docs.length > 0 },
    projects: async () => tableOf(await read(projects)).map((r) => ({ name: r['프로젝트'] ?? '', stage: r['단계'] ?? '', now: r['지금'] ?? '', mine: r['직접 할 일'] ?? '' })).filter((r) => r.name),
    done: async () => donesOf(await read(done)),
    cards: async () => questionsOf(await read(questions)),
    me: async () => ({ about: await read(about), file: (await files()).find((d) => d.file === about)?.id ?? '', questions: questionsOf(await read(questions)) }),
    answer: (id, text, now = Date.now()) => inTurn(async () => { const next = answerIn(await read(questions), id, text, now); if (next === null) return false; await write(questions, next, `${id} ${text.trim() || '답을 지움'}`); return true; }),
    list: async () => (await Promise.all((await files()).map(async ({ file, ...d }) => {
      const text = await read(file); if (!text) return null;
      const [, head = path.basename(file, '.md'), rest = text] = /^# (.+)\n([\s\S]*)/.exec(text) ?? [], first = plain(rest.split(/\n\s*\n/).map((x) => x.trim()).find((x) => x && !/^([#|>`<-]|\d+[.)] )/.test(x) && !plain(x).endsWith(':')) ?? '');
      return { ...d, title: d.title ?? plain(head), line: /^[\s\S]{8,}?[.!?](?=\s|$)/.exec(first)?.[0] ?? first.slice(0, 80), at: await at(file) };
    }))).filter(Boolean),
    async doc(id) {
      const d = await find(id); if (!d) return null;
      const log = (await git(d.file, 'log', '-5', '--format=%at%x09%s')).split('\n').filter(Boolean).map((l) => { const [t, text] = l.split('\t'); return { at: t * 1000, text }; });
      return { id, text: await fs.readFile(d.file, 'utf8'), at: await at(d.file), log };
    },
    /** at은 열었을 때의 고친 때. 그 사이에 바뀌었으면 덮어쓰지 않는다 */
    write: (id, text, was) => inTurn(async () => { const d = await find(id); if (!d) return false; if (await at(d.file) !== was) throw new Clash(); await write(d.file, text.replace(/\s*$/, '\n'), path.basename(id, '.md')); return true; }),
  };
}
