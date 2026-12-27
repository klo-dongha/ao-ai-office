// 지어낸 세션과 문서로 화면을 켠다. 이 맥의 세션은 읽지 않고, 고른 답과 고친 문서는 끌 때 사라진다: node demo.mjs [포트]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openPapers } from './papers.mjs';
import { startServer } from './server.mjs';

const MIN = 60_000, HOUR = 60 * MIN, now = Date.now(), ago = (min) => now - min * MIN;
const none = { plan: null, recaps: [], ask: null, stop: null, toldAt: 0 };
let born = 0;
const session = (id, title, folder, lastAt, more = {}) => ({ id, title, folder: `/work/${folder}`, model: 'claude-opus-5-6', effort: 'high', archived: false, scheduled: false, task: null, createdAt: ++born, lastAt, turnAt: null, alive: true, waiting: null, waitAt: null, asked: false, shell: false, summary: '', ...more });
const steps = (done, now, ...next) => [...done.map((text) => ({ text, state: 'done' })), { text: now, state: 'now' }, ...next.map((text) => ({ text, state: 'next' }))];
const did = (min, text) => ({ recaps: [{ at: ago(min), text }] });

const all = [
  [session('lead', '날씨 앱 팀장', 'weather', ago(12)), did(12, '위젯 만들기를 넷으로 나눠 맡겼어요.')],
  [session('design', '날씨 앱 디자인', 'weather', ago(4), { asked: true }), {
    recaps: [{ at: ago(4), text: '위젯 모양 세 가지를 그렸어요. 가장 작은 크기에서는 두 번째 것만 글자가 다 보여요.' }, { at: ago(95), text: '아이콘의 색을 하늘색으로 맞췄어요.' }],
    ask: { at: ago(4), q: '위젯은 어떤 모양으로 할까요?', options: [{ label: '두 번째', line: '가장 작은 크기에서도 다 보여요' }, { label: '첫 번째', line: '그림이 크지만 글자가 줄어요' }] },
  }],
  [session('dev', '날씨 앱 개발', 'weather', now, { turnAt: ago(23) }), { plan: { at: ago(3), steps: steps(['오늘 날씨 받아 오기', '시간마다 바꾸기', '비 오는 날 알리기'], '위젯에 넣기', '시험 돌리기') }, ...did(300, '날씨가 늦게 바뀌던 것을 고쳤어요.') }],
  [session('test', '날씨 앱 검사', 'weather', ago(48)), did(48, '비 알림을 열 번 울려 봤어요. 모두 제때 왔어요.')],
  [session('words', '날씨 앱 글', 'weather', ago(190)), did(190, '소개 글을 짧게 고쳤어요.')],
  [session('route', '지도 앱 길 찾기', 'maps', now, { turnAt: ago(8) }), { plan: { at: ago(3), steps: steps(['느린 곳 재기'], '두 점 사이의 길을 한 번만 셈하기', '빨라졌는지 재기', '시험 돌리기') } }],
  [session('about', '지도 앱 소개 글', 'maps', ago(1500), { summary: '소개 글 초안을 썼어요.' }), {}],
  [session('fetch', '지도 앱 새 지도 받기', 'maps', ago(260), { scheduled: true, task: 'new-maps' }), did(260, '새 지도 열두 장을 받았어요.')],
  [session('edit', '블로그 글 다듬기', 'blog', ago(50)), { stop: { why: 'limit', until: now + 2 * HOUR, at: ago(50) }, ...did(130, '첫 글을 다듬었어요.') }],
  [session('new', '블로그 새 글', 'blog', ago(200)), did(200, '글감 다섯 개를 찾아 적어 두었어요.')],
  [session('budget', '가계부', 'budget', ago(1), { turnAt: ago(9), waiting: 'permission', waitAt: ago(2) }), { plan: { at: ago(2), steps: steps(['예전 표 읽기'], '새 표로 옮기기', '합계 맞춰 보기') } }],
  [session('photos', '사진 정리', 'photos', now, { turnAt: ago(2) }), { plan: { at: ago(1), steps: steps(['겹치는 사진 찾기', '남길 것 고르기', '목록 만들기'], '목록과 사진 견주기') } }],
  [session('todo', '할 일 앱', 'todo', ago(70)), did(70, '알림이 두 번 오던 것을 고쳤어요. 시험 42개를 모두 통과했어요.')],
  [session('english', '영어 공부', 'english', ago(6), { shell: true }), did(6, '단어장을 만드는 명령을 켜 두었어요. 끝나면 이어서 볼게요.')],
];
const details = new Map(all.map(([m, d]) => [m.id, { ...none, ...d }]));
const reader = { list: async () => ({ app: true, trouble: null, sessions: all.map(([m]) => m) }), detail: async (id) => details.get(id) };
const apps = [{ name: '날씨 앱', folders: ['weather'] }, { name: '지도 앱', folders: ['maps'] }, { name: '블로그', folders: ['blog'], shared: true }, { name: '가계부', folders: ['budget'] }, { name: '사진 정리', folders: ['photos'] }, { name: '할 일 앱', folders: ['todo'] }, { name: '영어 공부', folders: ['english'] }];
const team = (name, role, more = {}) => ({ app: '날씨 앱', name, role, ...more });
const look = () => ({
  names: { lead: team('팀장', '할 일을 나눠 맡겨요.', { lead: true }), design: team('디자인', '화면을 그려요.'), dev: team('개발', '앱을 만들어요.'), test: team('검사', '만든 것을 써 봐요.'), words: team('글', '화면과 소개의 글을 써요.'), numbers: team('숫자 보기', '얼마나 쓰는지 봐요.', { empty: true }) },
});
// 문서는 사본을 쓴다
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-ai-office-demo-')), at = (p) => path.join(dir, p), group = (name, ...files) => files.map((p) => ({ group: name, path: at(p) }));
fs.cpSync(path.join(import.meta.dirname, 'demo'), dir, { recursive: true });
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit());
const papers = openPapers({ root: dir, projects: at('projects.md'), about: at('me.md'), questions: at('questions.md'), docs: [...group('모두가 함께 쓰는 것', 'projects.md', 'questions.md', 'me.md', 'lessons.md'), ...group('모두가 지키는 것', 'design.md')] });
console.log((await startServer({ reader, apps, look, papers, root: '/work', port: Number(process.argv[2]) || 4749 })).url);
