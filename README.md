# ao-ai office

Claude 데스크톱 앱에서 도는 여러 세션을 프로젝트마다 한눈에 보여 주는 화면이에요. 어느 프로젝트가 일하고 어느 것이 나를 기다리는지 색으로 바로 알 수 있어요. 세션마다 찾아가지 않아도 답할 것이 한자리에 모이고, 누르면 답이 가요. 모든 프로젝트가 함께 쓰는 문서도 여기서 보고 고쳐요.

![지어낸 세션과 문서로 찍은 화면](docs/screen.png)

> **In English:** ao-ai office shows the Claude Code sessions in the Claude desktop app on your Mac, project by project, colored by state: working, waiting for you, stopped, or idle. It has four pages: projects (an office floor plan where every session has a desk, next to one list of everything that waits for your answer, one panel per question), an org chart of every session, what your sessions know about you, and the Markdown files your projects share. Pick an option to answer. Approvals are never taken by a click: it gathers them into one message for you to paste into a session. It runs locally, sends nothing out, never touches your sessions, and has no dependencies. The only files it writes are the documents you list in the config. The interface is in Korean.

## 메뉴 넷

| 메뉴 | 보이는 것 |
|---|---|
| 프로젝트 | 맨 위는 사무실이에요. 같은 프로젝트의 세션이 책상을 맞대고 앉고, 함께 쓰는 세션은 따로, 혼자 맡은 프로젝트는 창가에 앉아요. 답할 것이 있는 방은 주황 테두리를 두르고, 일만 하는 방은 바닥이 푸르러요. 그 아래에는 모든 프로젝트가 단계마다 한 줄로 나와요. 옆에는 '답할 것'이 있어요. 프로젝트를 누르면 그 프로젝트의 것만 나와요 |
| 조직도 | 앱은 부서, 세션은 직원이에요. 일하든 쉬든 자리는 바뀌지 않아요. 누르면 할 일과 최근에 한 일이 나와요 |
| 나에 대해 | 세션이 나에 대해 아는 것과 그동안 내가 한 답이에요 |
| 공통 문서 | 모든 프로젝트가 함께 읽고 고치는 문서예요. 여기서도 고칠 수 있어요 |

뒤의 둘은 설정에 문서를 적어야 나와요.

| 색 | 뜻 |
|---|---|
| 파랑 | 일하는 중이에요. 테두리만 파라면 켜 둔 명령이 끝나기를 기다려요 |
| 주황 | 물음을 남겼거나 허락을 기다려요 |
| 빨강 | 한도나 오류로 멈췄어요 |
| 빈 칸 | 쉬는 중이에요 |

'세션 열기'를 누르면 앱에서 그 세션으로 가요. 다른 탭을 보고 있어도 탭 제목의 숫자로 답할 것이 몇 개인지 알 수 있어요. 보관한 세션은 나오지 않고, 예약 작업은 여드레 안에 돈 것만 나와요.

## 답할 것

모든 프로젝트의 물음이 한자리에 모여요. 물음 하나가 한 칸이고, 칸마다 앱의 아이콘과 이름이 붙어요. 답하는 법은 칸 속의 단추가 말해요.

| 단추 | 답하는 법 |
|---|---|
| 고를 것 | 누르면 끝나요. 여럿이면 '모두 추천대로'를 한 번 눌러요. 글로 써도 돼요 |
| 허락하기 | 올리기나 지우기처럼 되돌리기 어려운 일이에요. 고른 것을 문장 하나로 모아 복사하고 맡은 세션을 열어 줘요. 거기에 붙여 넣고 보내야 허락이에요 |
| 세션 열기 | 허락 창이나 로그인처럼 그 세션에서만 되는 것이에요 |

답하면 제목 옆에 '보냈어요', '받았어요'가 나오고 거기서 바꿀 수 있어요. 답한 것과 손으로 할 '직접 할 일'은 맨 아래에 접혀 있어요. 5분이 지나도 아무도 받지 않은 답은 접지 않고 위에 보여요.

그냥 켜면 문서(`questions`)에 적힌 물음만 여기서 답하고, 세션이 물은 것에는 '세션 열기'만 나와요. 세션의 물음까지 여기서 답하고 허락을 모으려면 아래 '더하기'가 있어야 해요.

## 켜기

맥과 Claude 데스크톱 앱, Node.js 20.11 이상이 있으면 돼요. 따로 설치할 것은 없어요.

```bash
git clone https://github.com/klo-dongha/ao-ai-office
```

```bash
node ao-ai-office/server.mjs --open
```

http://localhost:4748 이 열려요. 다른 포트는 `--port 5000`처럼 적어요. 내 세션을 읽지 않고 모습만 보려면 `node ao-ai-office/demo.mjs`를 켜세요.

## 설정

그냥 켜면 세션의 폴더 이름이 프로젝트 이름이 돼요. 바꾸려면 설정 파일을 만들어 `--config 설정.json`으로 알려 주세요. 자리는 설정 파일에서부터 적어요.

```json
{
  "root": "/Users/me/work",
  "apps": [
    { "name": "날씨 앱", "folders": ["weather"], "words": ["날씨"], "icon": "icons/weather.png" },
    { "name": "블로그", "folders": ["blog"], "shared": true }
  ],
  "hide": ["(시험)"],
  "projects": "shared/projects.md",
  "done": "shared/done.md",
  "about": "shared/me.md",
  "questions": "shared/questions.md",
  "docs": [{ "group": "모두가 함께 쓰는 것", "path": "shared" }],
  "extra": "more.mjs"
}
```

- `root`: 프로젝트 폴더를 모아 둔 곳. 그 바로 아래 폴더로 프로젝트를 나눠요.
- `apps`: 프로젝트. 폴더(`folders`)로 정하고, 폴더로 모르면 제목에 든 말(`words`)로 정해요. 여러 프로젝트가 함께 쓰는 것이면 `shared`를 적어요. 사무실에서 따로 모여 앉아요. `icon`은 '답할 것'에 붙일 그림(png, jpg, webp, svg)이고, 적지 않으면 이름의 첫 글자가 나와요. 그림은 켤 때 읽어요.
- `hide`: 제목에 이 말이 든 세션은 빼요.
- `projects`, `done`, `about`, `questions`: 첫 화면의 표, 맨 아래에 나올 끝낸 일, 나에 대해 아는 것, 나에게 물을 것을 적은 문서. 끝낸 일은 `## 프로젝트` 아래에 `- 12-28 한 일`로 적고, 위의 다섯 줄만 나와요.
- `docs`: '공통 문서'에 보일 문서. 폴더를 적으면 그 속의 마크다운이 모두 나와요. `title`로 이름을 바꿀 수 있어요.
- `extra`: 더할 것이 있을 때만 적어요. 아래에 있어요.

## 문서의 모양

모두 마크다운이라 세션도 사람도 그대로 읽고 고쳐요. [demo](demo) 폴더에 지어낸 것이 한 벌 있어요.

```markdown
| 프로젝트 | 단계 | 지금 | 직접 할 일 |
|---|---|---|---|
| 날씨 앱 | 만드는 중 | 위젯을 만들고 있어요 | 밖에 나가 위젯 보기 |
```

```markdown
## 날씨 앱을 어느 나라에 먼저 낼까요?
- 프로젝트: 날씨 앱
- 왜: 글을 옮길지 정해야 해요.
- 고르기: 한국 먼저 (추천) | 지금 글 그대로 가장 빨리 내요
- 고르기: 세 나라 함께 | 글을 옮기느라 두 주 늦어요
```

고르면 그 물음 아래에 `- 답: 한국 먼저 (12월 26일 09:05)`가 적혀요. 세션이 이것을 읽고 따르게 하려면 프로젝트의 `CLAUDE.md`에 이렇게 적어 두세요.

```markdown
- 일을 시작할 때 shared/questions.md에서 이 프로젝트의 '답:'을 찾아 따른다.
- 급하지 않은 물음은 거기에 적는다. 물음은 한 문장, 고를 것은 둘에서 넷, 추천은 맨 앞에 둔다.
- 단계나 지금이 바뀌면 shared/projects.md의 제 줄을 고친다.
- 일을 끝내면 shared/done.md의 이 프로젝트 맨 위에 한 줄 더한다.
```

## 더하기

`extra` 파일의 `look`이 돌려준 것이 화면에 얹혀요. `answered`는 화면에서 누른 답을 받고, `saved`는 화면에서 문서를 고친 뒤에 불러요. git에 남기고 싶을 때 쓰면 돼요.

```js
const said = [], asked = Date.now(); // 받은 답과 물은 때. 파일에 적어 두고 세션이 읽고 쓰게 하면 돼요

export function look({ sessions, app, blind, now }) {
  return {
    names: { // 적은 차례대로 앉아요. job, ask, hold도 넣을 수 있어요
      [sessions[0]?.id]: { app: '날씨 앱', name: '팀장', role: '할 일을 나눠 맡겨요.', lead: true }, // 맨 앞에 앉고 나머지와 선으로 이어져요
      data: { app: '날씨 앱', name: '숫자 보기', empty: true }, // 아직 세션이 없는 빈자리
    },
    asks: [ // 물음. by는 물은 세션, session은 '세션 열기'로 갈 세션이에요
      { id: 'w/1', app: '날씨 앱', by: 'design', session: 'lead', at: asked, text: '위젯은 어떤 모양으로 할까요?\n- 두 번째 (추천) | 작아도 다 보여요\n- 첫 번째 | 그림이 커요\n까닭은 그 뒤에 적어요.' },
      // say와 last를 적으면 '허락하기'가, hands를 적으면 '세션 열기'가 나와요
      { id: 'w/2', app: '날씨 앱', by: 'dev', session: 'lead', at: asked, text: '소개 글을 올릴까요?\n- 올리기 (추천) | 바로 바뀌어요\n- 나중에 | 그대로예요', say: '고친 소개 글을 스토어에 올리기', last: '저장 누르기' },
    ],
    boss: { id: 'lead', name: '팀장' }, // 허락을 모아 듣는 세션
    direct: /올릴까요|지울까요/, // 세션이 물은 것에 이 말이 있으면 허락으로 보고 그 세션에서만 답하게 해요
    said, // 누른 답. 세션이 가져간 때를 got에, 허락한 일의 끝을 did에 적으면 화면이 따라가요
    todo: [{ id: '1', app: '날씨 앱', title: '폰에서 써 보기', text: '두 폰에서', at: now }], // '직접 할 일'에 더해요
    notice: [], // 맨 위에 띄울 말
  };
}
export async function answered({ id, q, app, kind, text }) { said.push({ id, q, app, kind, text, at: Date.now(), got: null }); }
export async function saved({ file, what }) {}
```

## 안전

- 이 맥 안에서만 열려요(127.0.0.1). 다른 사이트가 몰래 읽거나 쓰지 못하게 막아 두었어요.
- 밖으로 보내는 것이 없어요. 세션은 읽기만 하고, 말을 걸거나 멈추지 않아요.
- 쓰는 것은 설정에 적은 문서뿐이에요. '답할 것'에서 고른 답과 '공통 문서'에서 고친 글이에요. 그 사이에 다른 세션이 바꾼 문서는 덮어쓰지 않아요.
- 허락은 누르는 것으로 받지 않아요. 이 맥의 다른 프로그램도 누른 것처럼 보낼 수 있어서예요. 허락할 문장을 복사해 줄 뿐이고, 세션에 직접 붙여 넣고 보내야 해요.
- 읽는 곳은 설정에 적은 문서와 아이콘, `~/Library/Application Support/Claude/claude-code-sessions`, `~/.claude/sessions`, `~/.claude/projects`예요. 로그인 정보는 읽지 않아요.
- 화면에는 세션의 제목, 물음, 할 일, 요약과 문서의 글이 그대로 나와요. 화면을 찍어 올릴 때는 조심하세요. 이 맥에 함께 로그인한 다른 사용자도 주소를 열 수 있어요.

## 알아 둘 것

- 2초마다 새로 읽어요. 다른 탭을 보고 있으면 15초마다 읽고, 돌아오면 바로 읽어요.
- 세션이 다섯 이상인 프로젝트는 팀으로 모여 앉고, 그보다 적으면 창가에 한 자리씩 앉아요. 팀이 여럿이면 책상이 작아져요.
- 앱이 남기는 파일의 모양은 공개된 약속이 아니에요. 앱이 바뀌면 멈출 수 있고, 그때는 짐작하지 않고 "세션을 읽지 못해요"라고 말해요. 고칠 곳은 `sessions.mjs` 하나예요. Claude 19.56994.1(2026년 12월)에서 확인했어요.
- 터미널에서 연 세션은 나오지 않아요.
- 할 일과 물음은 세션이 앱에 적어 둔 것을 읽어요. 적지 않은 세션은 요약만 보여요.
- 혼자 쓰려고 만든 것이고 Anthropic과는 관계가 없어요.

## 시험

```bash
npm test
```

지어낸 세션과 문서로만 해요. 진짜 기록은 읽지 않아요.
