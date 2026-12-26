// 지어낸 세션으로 화면을 켠다. 이 맥의 세션은 읽지 않는다: node demo.mjs [포트]
import { startServer } from './server.mjs';

const MIN = 60_000, HOUR = 60 * MIN, now = Date.now(), ago = (min) => now - min * MIN;
const none = { plan: null, recaps: [], ask: null, stop: null, toldAt: 0 };
const session = (id, title, folder, lastAt, more = {}) => ({ id, title, folder: `/work/${folder}`, model: 'claude-opus-5-6', effort: 'high', archived: false, scheduled: false, task: null, lastAt, turnAt: null, alive: true, waiting: null, asked: false, shell: false, summary: '', ...more });
const steps = (done, now, ...next) => [...done.map((text) => ({ text, state: 'done' })), { text: now, state: 'now' }, ...next.map((text) => ({ text, state: 'next' }))];

const all = [
  [session('a', '날씨 앱 위젯', 'weather', ago(4), { asked: true }), {
    recaps: [{ at: ago(4), text: '위젯 모양 세 가지를 그렸어요. 가장 작은 크기에서는 두 번째 것만 글자가 다 보여요.' }, { at: ago(95), text: '오늘 날씨를 받아 오는 부분을 만들었어요.' }],
    ask: { at: ago(4), q: '위젯은 어떤 모양으로 할까요?', options: [{ label: '두 번째', line: '가장 작은 크기에서도 다 보여요' }, { label: '첫 번째', line: '그림이 크지만 글자가 줄어요' }] },
  }],
  [session('b', '가계부 옮기기', 'budget', ago(1), { turnAt: ago(9), waiting: 'permission' }), { plan: { at: ago(2), steps: steps(['예전 표 읽기'], '새 표로 옮기기', '합계 맞춰 보기') } }],
  [session('c', '블로그 글 다듬기', 'blog', ago(50)), { stop: { why: 'limit', until: now + 2 * HOUR, at: ago(50) }, recaps: [{ at: ago(130), text: '첫 글을 다듬었어요.' }] }],
  [session('d', '지도 앱 길 찾기', 'maps', now, { turnAt: ago(23) }), { plan: { at: ago(3), steps: steps(['지금 길 찾는 방법 보기', '느린 곳 재기'], '두 점 사이의 길을 한 번만 셈하기', '빨라졌는지 재기', '시험 돌리기') }, recaps: [{ at: ago(300), text: '지도에 다리가 빠지던 것을 고쳤어요.' }] }],
  [session('e', '사진 정리', 'photos', now, { turnAt: ago(2) }), { plan: { at: ago(1), steps: steps(['겹치는 사진 찾기', '남길 것 고르기', '목록 만들기'], '목록과 사진 견주기') } }],
  [session('f', '날씨 앱 내보내기', 'weather', ago(6), { shell: true }), { recaps: [{ at: ago(6), text: '빌드를 켜 두었어요. 끝나면 이어서 볼게요.' }] }],
  [session('g', '할 일 앱', 'todo', ago(70)), { recaps: [{ at: ago(70), text: '알림이 두 번 오던 것을 고쳤어요. 시험 42개를 모두 통과했어요.' }] }],
  [session('h', '블로그 새 글', 'blog', ago(200)), { recaps: [{ at: ago(200), text: '글감 다섯 개를 찾아 적어 두었어요.' }] }],
  [session('i', '지도 앱 소개 글', 'maps', ago(1500), { summary: '소개 글 초안을 썼어요.' }), {}],
];
const details = new Map(all.map(([m, d]) => [m.id, { ...none, ...d }]));
const reader = { list: async () => ({ app: true, trouble: null, sessions: all.map(([m]) => m) }), detail: async (id) => details.get(id) };
const apps = [{ name: '날씨', folders: ['weather'] }, { name: '가계부', folders: ['budget'] }, { name: '블로그', folders: ['blog'] }, { name: '지도', folders: ['maps'] }, { name: '사진', folders: ['photos'] }, { name: '할 일', folders: ['todo'] }];
console.log((await startServer({ reader, apps, root: '/work', port: Number(process.argv[2]) || 4749 })).url);
