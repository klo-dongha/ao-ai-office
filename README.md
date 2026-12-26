# ao-ai office

Claude 데스크톱 앱에서 도는 여러 세션을 한 줄에 하나씩 보여 주는 화면이에요. 지금 나를 기다리는 세션이 무엇인지 바로 알려고 만들었어요.

![지어낸 세션으로 찍은 화면](docs/screen.png)

> **In English:** ao-ai office lists the Claude Code sessions in the Claude desktop app on your Mac, one line each: which ones are waiting for you, which are working, and which are idle. It runs locally, only reads, sends nothing out, and has no dependencies. The interface is in Korean.

## 보이는 것

| 묶음 | 들어가는 세션 |
|---|---|
| 답할 것 | 물음을 남겼거나, 허락을 기다리거나, 한도나 오류로 멈춘 것 |
| 일하는 중 | 일하고 있거나, 켜 둔 명령이 끝나기를 기다리는 것. 할 일 가운데 몇 개를 마쳤는지도 보여요 |
| 쉬는 중 | 할 일을 마친 것. 마지막에 한 일이 보여요 |

줄을 누르면 고를 것, 할 일, 최근에 한 일, 모델이 펼쳐져요. '답하기'나 '열기'를 누르면 앱에서 그 세션으로 가요. 다른 탭을 보고 있어도 탭 제목의 숫자로 답할 것이 몇 개인지 알 수 있어요.

최근 이레 안에 쓴 세션만 나와요. 예약 작업은 답할 것이 있거나 일하는 중일 때만 나와요.

## 켜기

맥과 Claude 데스크톱 앱, Node.js 20.11 이상이 있으면 돼요. 따로 설치할 것은 없어요.

```bash
git clone https://github.com/klo-dongha/ao-ai-office
```

```bash
node ao-ai-office/server.mjs --open
```

http://localhost:4748 이 열려요. 다른 포트는 `--port 5000`처럼 적어요. 내 세션을 읽지 않고 모습만 보려면 `node ao-ai-office/demo.mjs`를 켜세요.

## 이름 붙이기

그냥 켜면 세션의 폴더 이름이 앞에 붙어요. 다른 이름을 붙이려면 설정 파일을 만들어 `--config 설정.json`으로 알려 주세요.

```json
{
  "root": "/Users/me/work",
  "apps": [{ "name": "날씨", "folders": ["weather"], "words": ["날씨"] }],
  "extra": "more.mjs"
}
```

- `root`: 프로젝트 폴더를 모아 둔 곳. 그 바로 아래 폴더로 나눠요.
- `apps`: 폴더(`folders`)로 정하고, 폴더로 모르면 제목에 든 말(`words`)로 정해요.
- `extra`: 줄에 더할 것이 있을 때만 적어요. 이 파일의 `look`이 돌려준 것이 화면에 얹혀요.

```js
export function look({ sessions, app, blind, now }) {
  return {
    names: { [sessions[0]?.id]: { app: '날씨', name: '디자인' } }, // 세션의 이름을 바꿔요. job, ask, hold도 넣을 수 있어요
    todo: [{ id: '1', app: '날씨', title: '폰에서 써 보기', text: '두 폰에서', at: now }], // '직접 할 일' 묶음이 생겨요
    notice: [], // 맨 위에 띄울 말
  };
}
```

## 안전

- 이 맥 안에서만 열려요(127.0.0.1). 다른 사이트가 몰래 읽지 못하게 막아 두었어요.
- 읽기만 해요. 밖으로 보내는 것이 없고, 세션에 말을 걸거나 멈추지 않아요.
- 읽는 곳은 `~/Library/Application Support/Claude/claude-code-sessions`, `~/.claude/sessions`, `~/.claude/projects`예요. 로그인 정보는 읽지 않아요.
- 화면에는 세션의 제목, 물음, 할 일, 요약이 그대로 나와요. 화면을 찍어 올릴 때는 조심하세요. 이 맥에 함께 로그인한 다른 사용자도 주소를 열 수 있어요.

## 알아 둘 것

- 앱이 남기는 파일의 모양은 공개된 약속이 아니에요. 앱이 바뀌면 멈출 수 있고, 그때는 짐작하지 않고 "세션을 읽지 못해요"라고 말해요. 고칠 곳은 `sessions.mjs` 하나예요. Claude 19.56994.1(2026년 12월)에서 확인했어요.
- 터미널에서 연 세션은 나오지 않아요.
- 할 일과 물음은 세션이 앱에 적어 둔 것을 읽어요. 적지 않은 세션은 요약만 보여요.
- 혼자 쓰려고 만든 것이고 Anthropic과는 관계가 없어요.

## 시험

```bash
npm test
```

지어낸 세션으로만 해요. 진짜 기록은 읽지 않아요.
