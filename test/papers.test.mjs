import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Clash, answerIn, donesOf, openPapers, optionOf, questionsOf, tableOf } from '../papers.mjs';

const NOW = new Date(2026, 11, 26, 9, 5).getTime();
const ASKS = `# 더 알아야 되는 것

적는 법이다.

## 어디에 먼저 낼까요?
- 프로젝트: 지도
- 왜: 글을 옮길지 정해야 해요.
- 고르기: 세 나라 (추천) | 글을 옮겨요
- 고르기: 한 나라 | 바로 내요 | 나중에 넓혀요

## 좋아하는 앱은요?
- 프로젝트: 모두
`;

test('표를 읽는다. 칸이 모자라거나 줄 안에 세로줄이 있어도 된다', () => {
  assert.deepEqual(tableOf('글\n\n| 이름 | 지금 |\n|---|:-:|\n| 가 | 하나 \\| 둘 |\n| 나 |\n\n| 다른 | 표 |\n|---|---|\n| x | y |'), [{ 이름: '가', 지금: '하나 | 둘' }, { 이름: '나' }]);
  for (const none of ['', null, '표가 없는 글', '| 머리만 |']) assert.deepEqual(tableOf(none), []);
});

test('물음을 읽는다: 까닭, 고를 것, 추천, 답', () => {
  const [a, b] = questionsOf(ASKS);
  assert.deepEqual(a, { id: '어디에 먼저 낼까요?', app: '지도', why: '글을 옮길지 정해야 해요.', options: [{ label: '세 나라', line: '글을 옮겨요', best: true }, { label: '한 나라', line: '바로 내요. 나중에 넓혀요', best: false }], answer: '', at: '', when: 0 });
  assert.deepEqual([b.id, b.app, b.why, b.options, b.answer], ['좋아하는 앱은요?', '모두', '', [], '']);
  assert.deepEqual(questionsOf(''), []); assert.deepEqual(optionOf('그냥'), { label: '그냥', line: '', best: false });
});

test('답은 그 물음에만 적고, 다시 고르면 바꾸고, 비우면 지운다. 나머지 글은 그대로다', () => {
  const one = answerIn(ASKS, '어디에 먼저 낼까요?', '  세 나라\n함께 ', NOW), [a, b] = questionsOf(one);
  assert.deepEqual([a.answer, a.at, b.answer], ['세 나라 함께', '12월 26일 09:05', '']);
  assert.equal(one.replace('- 답: 세 나라 함께 (12월 26일 09:05)\n', ''), ASKS); assert.deepEqual([questionsOf(one, NOW)[0].when, questionsOf(one, NOW + 30 * 864e5)[0].when].map((x) => new Date(x).toDateString()), [NOW, NOW].map((x) => new Date(x).toDateString()), '해가 바뀐 뒤에 읽어도 지난해의 답이다');
  assert.equal(questionsOf(answerIn(one, a.id, '한 나라', NOW))[0].answer, '한 나라'); assert.equal(one.match(/- 답:/g).length, 1);
  assert.equal(answerIn(one, a.id, '', NOW), ASKS);
  const last = answerIn(ASKS, '좋아하는 앱은요?', '메모 (노란 것)', NOW); assert.equal(questionsOf(last)[1].answer, '메모 (노란 것)'); assert.equal(answerIn(last, '좋아하는 앱은요?', '', NOW), ASKS);
  assert.equal(answerIn(ASKS, '없는 물음?', '답', NOW), null);
});
test('답에 든 글이 문서의 모양을 바꾸지 못한다', () => {
  const next = answerIn(ASKS, '좋아하는 앱은요?', '가\n## 새 물음?\n- 고르기: 나', NOW);
  assert.deepEqual(questionsOf(next).map((q) => q.id), ['어디에 먼저 낼까요?', '좋아하는 앱은요?']); assert.equal(questionsOf(next)[1].options.length, 0);
});

async function desk(t, more = {}) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ao-ai-papers-'))), at = (p) => path.join(dir, p), put = (p, text) => fs.writeFile(at(p), text); t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(at('rules')); await put('projects.md', '| 프로젝트 | 단계 | 지금 | 직접 할 일 |\n|---|---|---|---|\n| 지도 | 만드는 중 | 그리는 중 | 색 고르기 |\n| 일기 | 나온 앱 |\n|  | 빈 줄 |\n');
  await put('me.md', '# 나\n\n## 바라는 것\n\n- 빨리'); await put('asks.md', ASKS); await put('rules/b.md', '# 둘째 `규칙`\n\n- 목록\n\n1. 첫째\n\n**굵은** 첫 문장이다. 다음 문장.'); await put('rules/a.md', '제목 없는 글'); await put('rules/c.md', '# 셋째\n\n**흐름:**\n\n```\n가\n```'); await put('rules/숨은 것.txt', '아님');
  const saved = [], papers = openPapers({ root: dir, projects: at('projects.md'), about: at('me.md'), questions: at('asks.md'), docs: [{ group: '함께', path: at('me.md') }, { group: '규칙', path: at('rules') }, { path: at('없는 것.md') }], saved: async (x) => { saved.push(x); }, ...more });
  return { dir, at, put, papers, saved, read: (p) => fs.readFile(at(p), 'utf8') };
}

test('프로젝트 표와 남은 물음의 수', async (t) => {
  const { papers } = await desk(t);
  assert.deepEqual(await papers.projects(), [{ name: '지도', stage: '만드는 중', now: '그리는 중', mine: '색 고르기' }, { name: '일기', stage: '나온 앱', now: '', mine: '' }]);
  const left = async () => (await papers.cards()).filter((q) => !q.answer).length; assert.equal(await left(), 2); assert.equal(await papers.answer('좋아하는 앱은요?', '메모', NOW), true); assert.equal(await left(), 1);
  assert.deepEqual([(await papers.me()).file, (await papers.me()).questions.length], ['me.md', 2]);
});

test('문서 목록: 제목, 첫 문장, 고친 때. 폴더는 속의 마크다운을 모두 보이고 없는 것은 뺀다', async (t) => {
  const { papers } = await desk(t), list = await papers.list();
  assert.deepEqual(list.map((d) => [d.id, d.group, d.title, d.line]), [['me.md', '함께', '나', ''], ['rules/a.md', '규칙', 'a', '제목 없는 글'], ['rules/b.md', '규칙', '둘째 규칙', '굵은 첫 문장이다.'], ['rules/c.md', '규칙', '셋째', '']]);
  assert.ok(list.every((d) => Date.now() - d.at < 60_000)); assert.deepEqual([papers.has, openPapers().has], [{ me: true, docs: true }, { me: false, docs: false }]);
});

test('문서를 열고 고친다. 고친 것을 알리고, 그 사이에 바뀐 문서는 덮어쓰지 않는다', async (t) => {
  const { papers, put, read, saved, at } = await desk(t), d = await papers.doc('rules/a.md');
  assert.equal(d.text, '제목 없는 글'); assert.equal(await papers.write('rules/a.md', '# 새 글\n\n\n', d.at), true);
  assert.equal(await read('rules/a.md'), '# 새 글\n'); assert.deepEqual(saved, [{ file: at('rules/a.md'), what: 'a' }]);
  await put('rules/a.md', '다른 세션이 고침'); await fs.utimes(at('rules/a.md'), 1, 2);
  await assert.rejects(papers.write('rules/a.md', '덮어쓰기', d.at), Clash); assert.equal(await read('rules/a.md'), '다른 세션이 고침');
});

test('적어 두지 않은 파일은 읽지도 쓰지도 않는다', async (t) => {
  const { papers, put, read, dir } = await desk(t); await put('비밀.md', '비밀');
  for (const id of ['비밀.md', '../비밀.md', 'rules/../비밀.md', path.join(dir, '비밀.md'), 'rules/숨은 것.txt', '', '/etc/hosts']) { assert.equal(await papers.doc(id), null, id); assert.equal(await papers.write(id, 'x', 0), false, id); }
  assert.equal(await read('비밀.md'), '비밀');
});

test('한꺼번에 눌러도 답이 하나도 사라지지 않는다', async (t) => {
  const many = Array.from({ length: 12 }, (_, i) => `물음 ${i}?`), { papers, put } = await desk(t); await put('asks.md', many.map((q) => `## ${q}\n- 왜: 그냥\n`).join('\n'));
  await Promise.all(many.map((q, i) => papers.answer(q, `답 ${i}`, NOW)));
  assert.deepEqual((await papers.me()).questions.map((q) => q.answer), many.map((_, i) => `답 ${i}`));
});

test('git 저장소의 문서면 바뀐 기록을 보인다', async (t) => {
  const { papers, dir, at } = await desk(t), git = (...a) => execFileSync('git', ['-C', dir, ...a], { env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@x', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@x' } });
  assert.deepEqual((await papers.doc('me.md')).log, []);
  git('init', '-q'); git('add', 'me.md'); git('commit', '-qm', '처음 적음'); await fs.appendFile(at('me.md'), '\n- 더'); git('commit', '-qm', '하나 더함', '--', 'me.md');
  assert.deepEqual((await papers.doc('me.md')).log.map((x) => x.text), ['하나 더함', '처음 적음']); assert.deepEqual((await papers.doc('rules/a.md')).log, []);
});

test('끝낸 일은 프로젝트마다 적은 차례대로 읽고, 모양이 다른 줄은 지나친다', () => {
  const text = '# 끝낸 일\n\n적는 법\n- 12-30 이것은 아니다\n\n## 날씨 앱\n\n- 12-28 위젯을 넣음\n- 2026-12-05 글자를 키움\n- 날짜가 없는 줄\n\n## 빈 앱\n\n## 지도 앱\n- 1-2 이름을 정함\n';
  assert.deepEqual(donesOf(text), [{ name: '날씨 앱', items: [{ day: '12.28', text: '위젯을 넣음' }, { day: '12.5', text: '글자를 키움' }] }, { name: '지도 앱', items: [{ day: '1.2', text: '이름을 정함' }] }]);
  assert.deepEqual(donesOf(''), []);
});
