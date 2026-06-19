# ⏰ 만날 시간 정하기 (snumeeting)

여러 명이 **언제 만날 수 있는지** 쉽게 맞추는 웹사이트입니다. ([when2meet](https://www.when2meet.com) 스타일)

- **6/23(화) ~ 6/28(일)** 중 가능한 시간을 **드래그**로 직관적으로 선택
- 이름만 입력하면 **자동 저장** (회원가입 X)
- "모두 보기" 탭에서 **겹치는 시간**을 색 농도(히트맵)로 한눈에 확인
- **모바일 / PC 모두 최적화** (반응형 + 터치 드래그 지원)
- **별도 DB·라이브러리 불필요** — 순수 Node.js 한 파일로 동작

---

## 바로 실행하기

Node.js(18 이상)만 있으면 됩니다. 설치할 패키지가 없습니다.

```bash
node server.js
# 또는
npm start
```

브라우저에서 **http://localhost:3000** 접속.

데이터는 같은 폴더의 `data.json`에 저장됩니다.

---

## 같이 쓰는 사람들에게 공유하는 법

이 사이트는 **여러 명이 같은 주소에 접속**해야 시간이 모입니다. 한 곳에서 서버를 띄우고 그 주소를 공유하세요.

### 방법 A. 무료 호스팅에 올리기 (추천)
[Render](https://render.com) · [Railway](https://railway.app) · [Fly.io](https://fly.io) 등에 GitHub 저장소를 연결하면 됩니다.

- 빌드 명령: 없음
- 시작 명령: `node server.js`
- (도커를 쓰면 포함된 `Dockerfile`이 그대로 동작합니다)

호스팅이 알려주는 주소(예: `https://snumeeting.onrender.com`)를 친구들에게 공유하면 끝.

### 방법 B. 내 컴퓨터에서 띄우고 임시 공유
```bash
node server.js
npx localtunnel --port 3000   # 또는: ngrok http 3000
```
출력되는 공개 URL을 공유하세요. (내 컴퓨터를 켜둬야 접속 가능)

---

## 날짜·시간 범위 바꾸기

`public/app.js` 맨 위의 `CONFIG`만 수정하면 됩니다.

```js
const CONFIG = {
  days: [
    { date: '2026-06-23', wd: '화' },
    // ... 원하는 날짜 추가/삭제
  ],
  startHour: 9,    // 시작 시각
  endHour: 24,     // 끝 시각
  slotMinutes: 30, // 칸 단위(분)
};
```

---

## 구조

```
server.js          # 의존성 없는 Node 서버 (정적 파일 + JSON API)
public/index.html  # 화면
public/style.css   # 스타일 (반응형)
public/app.js      # 드래그 선택 / 히트맵 / 저장 로직
data.json          # 저장 데이터 (자동 생성, git 추적 제외)
Dockerfile         # 배포용 (선택)
```

### API
| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| `GET` | `/api/data` | 전체 응답 조회 `{ people, total }` |
| `POST` | `/api/availability` | 내 시간 저장 `{ name, slots }` |
| `DELETE` | `/api/availability?name=이름` | 특정 사람 삭제 |
