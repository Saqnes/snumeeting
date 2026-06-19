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

### 방법 A. Cloudflare Pages (무료, 추천)
이 저장소에는 Cloudflare용 함수가 이미 들어있습니다. 저장은 **Cloudflare KV**를 씁니다. 화면(Git 연결)에서 클릭만으로 배포할 수 있어요.

1. **KV 네임스페이스 만들기**: Cloudflare 대시보드 → **Workers & Pages → KV → Create namespace** (이름 아무거나, 예: `meeting`)
2. **Pages 프로젝트 만들기**: **Workers & Pages → Create → Pages → Connect to Git** → 이 저장소 선택
   - **Build command**: 비워둠
   - **Build output directory**: `public`
3. **KV 바인딩 연결**: 만들어진 Pages 프로젝트 → **Settings → Functions(또는 Bindings) → KV namespace bindings → Add**
   - **Variable name**: `MEETING` ← (반드시 이 이름)
   - **KV namespace**: 1번에서 만든 것 선택
4. **Retry deployment**(또는 다시 배포) → 주소(예: `https://snumeeting.pages.dev`)를 친구들에게 공유

> 동작 방식: 화면(`public/`)은 정적으로 서빙되고, `/api/*` 요청은 `functions/api/[[path]].js` 가 KV에 저장/조회합니다.
> CLI로 배포하려면: `wrangler.toml.example` 을 `wrangler.toml` 로 복사해 KV id를 채운 뒤 `npx wrangler pages deploy public` (파일 안내 참고).
> 참고: Cloudflare는 **wrangler.toml 이 있으면** 그 파일이 우선이라 대시보드 바인딩이 무시됩니다. 대시보드로 배포할 거면 `wrangler.toml` 을 만들지 마세요(이 저장소엔 `.example` 만 들어있어 안전합니다).

### 방법 B. Netlify (무료)
저장은 **Netlify Blobs**(내장 저장소)를 씁니다. 별도 DB·계정 불필요.

1. [netlify.com](https://www.netlify.com) 로그인 → **Add new site → Import an existing project** → 이 저장소 선택
2. 빌드 설정 자동 인식 (Publish: `public`, Functions: `netlify/functions`, 빌드 명령 없음)
3. **Deploy** → 주소(예: `https://snumeeting.netlify.app`) 공유

> `/api/*` 는 `netlify/functions/api.mjs` 가 Netlify Blobs에 저장. 로컬 테스트: `npm i -g netlify-cli && netlify dev`

### 방법 C. 그 외 호스팅 (Render / Railway / Fly.io / 직접 서버)
순수 Node 서버(`server.js`, 파일 저장)를 그대로 띄울 수 있습니다.

- 빌드 명령: 없음
- 시작 명령: `node server.js`
- (도커를 쓰면 포함된 `Dockerfile`이 그대로 동작합니다)

### 방법 D. 내 컴퓨터에서 띄우고 임시 공유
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
public/index.html        # 화면
public/style.css         # 스타일 (반응형)
public/app.js            # 드래그 선택 / 히트맵 / 저장 로직 (프론트는 공통)

server.js                # 로컬·일반 호스팅용 Node 서버 (파일 저장, 의존성 0)
data.json                # server.js 저장 데이터 (자동 생성, git 제외)

functions/api/[[path]].js# Cloudflare Pages용 API (KV 저장)
wrangler.toml.example    # Cloudflare CLI 배포용 템플릿 (선택)
netlify.toml             # Netlify 배포 설정
netlify/functions/api.mjs# Netlify용 서버리스 API (Netlify Blobs 저장)
Dockerfile               # 컨테이너 배포용 (선택)
```

> 프론트엔드(`public/`)는 어디서든 **동일**하고, 백엔드만 배포 환경에 맞춰 자동으로 하나만 동작합니다:
> **Cloudflare → 함수 + KV**, **Netlify → 함수 + Blobs**, **그 외 → `server.js` + `data.json`**.

### API
| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| `GET` | `/api/data` | 전체 응답 조회 `{ people, total }` |
| `POST` | `/api/availability` | 내 시간 저장 `{ name, slots }` |
| `DELETE` | `/api/availability?name=이름` | 특정 사람 삭제 |
