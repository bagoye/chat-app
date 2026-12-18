# Bagoye Chat

Next.js와 FastAPI WebSocket으로 만든 **닉네임 기반 실시간 단체 채팅** 서비스입니다.

> **배포 링크: https://bagoye-chat-app.vercel.app**  
> 백엔드 헬스 체크: https://chat-app-production-9866d004.up.railway.app/health

---

## 1. 프로젝트 소개

닉네임만 입력하면 하나의 공개 채팅방에 입장해 다른 사용자와 실시간으로 메시지를 주고받을 수 있습니다.
회원가입이나 DB 없이, **WebSocket 연결의 수명 주기(연결·끊김·재접속·정리)를 안정적으로 다루는 것**에 집중했습니다.

## 2. 개발 목적

- 기존에 만들었던 FastAPI WebSocket 채팅 프로토타입을 **실제로 배포·운영 가능한 수준**으로 개선
- 프론트엔드에서 실시간 연결을 다룰 때 생기는 문제(중복 연결, Strict Mode, 재접속, 언마운트 정리)를 직접 해결하고 테스트로 검증
- "동작한다"가 아니라 "잘못 구현하면 테스트가 실패한다"를 확인하는 테스트 작성

## 3. 주요 기능

| 구분 | 내용 |
|---|---|
| 입장 | 닉네임 입력(2~12자, 한글·영문·숫자·`_`), 클라이언트/서버 양쪽 검증, 중복 닉네임 안내 |
| 채팅 | 전체 브로드캐스트, 내 메시지/다른 사람 메시지 구분, 전송 시간 표시, 입장·퇴장 시스템 메시지 |
| 접속자 | 접속자 목록과 인원 수 실시간 동기화 (데스크톱: 좌측 패널, 모바일: 헤더 버튼으로 펼침) |
| 연결 상태 | `idle / connecting / connected / reconnecting / disconnected / error` 표시, 재접속 안내, 수동 재연결 |
| 재접속 | 지수 백오프 + 지터, 최대 5회, 네트워크 복구(`online`) 시 즉시 재시도, heartbeat로 끊긴 연결 감지 |
| 서버 보호 | Origin 검증, 메시지 형식(Pydantic) 검증, 빈 메시지·길이(500자) 제한, 연결당 전송 속도 제한(3초 5회) |
| UX | 이전 메시지를 읽는 중에는 강제 스크롤하지 않고 "새 메시지" 버튼 표시, 모바일 키보드 대응 |
| 접근성 | 모든 입력에 label, 연결 상태 `role="status"`, 메시지 영역 `role="log"`, 오류 `role="alert"`, 키보드 조작, 포커스 표시 |

## 4. 기술 스택

| 영역 | 기술 |
|---|---|
| Frontend | Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS 3, Lucide React, 브라우저 WebSocket API |
| Backend | Python 3.12, FastAPI, Starlette WebSocket, Pydantic v2, Uvicorn |
| Test | Vitest, Testing Library, Playwright, pytest |
| DevOps | Docker, Docker Compose, GitHub Actions, (배포 대상) Vercel · Railway |

> **Next.js 14 → 15.5로 올린 이유**: Next.js 14는 지원이 종료되어 14.2.35 이후 보안 패치가 나오지 않습니다.
> `npm audit` 결과 14.2.35에 Image Optimization API 원격 코드 실행(critical) 등 다수의 권고가 남아 있었고,
> 이는 `next start`(Docker) 셀프 호스팅 시 실제로 노출됩니다. 기존 프론트엔드 코드가 남아 있지 않아(아래 참고)
> 마이그레이션 비용이 없었으므로, App Router 구조가 같은 가장 보수적인 패치 라인(15.5.x)을 선택했습니다.
> 현재 `npm audit` 0건, `pip-audit` 0건입니다.

## 5. 아키텍처

```mermaid
flowchart LR
  subgraph Browser["브라우저 (사용자마다 하나)"]
    Page["page.tsx<br/>입장 ↔ 채팅 화면 전환"]
    Room["ChatRoom"]
    Hook["useChatSocket<br/>연결·재접속·heartbeat"]
    Reducer["chatReducer<br/>메시지·접속자·상태"]
    Page --> Room --> Hook --> Reducer
  end

  subgraph Server["FastAPI (단일 인스턴스)"]
    EP["/ws/{nickname}<br/>Origin·형식·속도 검증"]
    CM["ConnectionManager<br/>nickname → WebSocket (메모리)"]
    EP --> CM
  end

  Hook <-- "WebSocket (JSON)" --> EP
  Vercel["Vercel"] -. 정적 페이지 제공 .-> Browser
  Railway["Railway"] -. 실행 .-> Server
```

- 상태는 **서버 메모리에만** 존재합니다(접속자 목록). 메시지 기록은 저장하지 않습니다.
- 프론트엔드는 HTTP API를 호출하지 않고 WebSocket 하나로만 통신합니다.

## 6. WebSocket 연결 및 메시지 흐름

### 연결

```mermaid
sequenceDiagram
  participant C as 브라우저
  participant S as FastAPI
  C->>S: GET /ws/{nickname}?session={탭 ID} (Origin 헤더 포함)
  alt Origin 불허
    S-->>C: 403 (accept 전 거절)
  else
    S->>C: accept
    alt 닉네임 형식 오류
      S-->>C: close 4002
    else 다른 사용자가 사용 중
      S-->>C: close 4001
    else 같은 session의 재접속
      S-->>S: 기존 연결을 close 4003으로 교체
      S->>C: users (입장 알림 없이 목록만 동기화)
    else 신규 입장
      S->>C: system(join) + users (전체 브로드캐스트)
    end
  end
```

### 메시지 타입

`backend/schemas.py`(Pydantic)와 `frontend/src/types/chat.ts`(TypeScript)가 1:1로 대응합니다.

| 방향 | type | 데이터 |
|---|---|---|
| C → S | `message` | `{ content }` |
| C → S | `ping` | — |
| S → C | `message` | `{ id, sender, content, timestamp }` |
| S → C | `system` | `{ id, event: "join" \| "leave", nickname, content, timestamp }` |
| S → C | `users` | `{ users: string[] }` |
| S → C | `error` | `{ code: EMPTY_MESSAGE \| MESSAGE_TOO_LONG \| INVALID_FORMAT \| RATE_LIMITED, message }` |
| S → C | `pong` | — |

| close code | 의미 | 클라이언트 동작 |
|---|---|---|
| 4001 | 중복 닉네임 | 재접속하지 않고 입장 화면으로 돌아가 안내 |
| 4002 | 잘못된 닉네임 | 〃 |
| 4003 | 같은 세션의 새 연결로 대체됨 | 재접속하지 않음 |
| 그 외(1006 등) | 네트워크 오류 | 지수 백오프로 재접속 |

## 7. 폴더 구조

```
chat-app/
├── backend/
│   ├── main.py            # FastAPI 앱, WebSocket 엔드포인트, 메시지 처리
│   ├── manager.py         # ConnectionManager: 등록/해제/브로드캐스트
│   ├── schemas.py         # Pydantic 메시지 스키마, close code
│   ├── config.py          # 환경변수 설정, Origin·닉네임 검증
│   ├── rate_limit.py      # 슬라이딩 윈도우 속도 제한
│   ├── tests/             # pytest (통합 + 경쟁 상태 단위 테스트)
│   ├── Dockerfile, Procfile
│   └── requirements.txt, requirements-dev.txt
├── frontend/
│   ├── src/
│   │   ├── app/           # layout, page(입장 ↔ 채팅 전환)
│   │   ├── components/    # NicknameForm, chat/(ChatRoom, ChatHeader, ChatMessageList,
│   │   │                  #   ChatMessage, ChatInput, UserList, ConnectionStatus)
│   │   ├── hooks/         # useChatSocket, useVisualViewport
│   │   ├── lib/           # chatReducer, protocol(파서), reconnect(백오프), wsUrl, validation
│   │   ├── types/chat.ts  # 메시지 타입 정의
│   │   └── test/          # MockWebSocket, 테스트 설정
│   ├── e2e/               # Playwright
│   └── Dockerfile
├── docker-compose.yml
└── .github/workflows/     # ci.yml, e2e.yml
```

## 8. 기술적 의사결정

### 기존 코드에서 발견한 문제와 수정

| 기존 코드 | 문제 | 수정 |
|---|---|---|
| 중복 닉네임이면 `accept()` 전에 `close(4001)` | Starlette는 accept 전 close를 **HTTP 403**으로 응답 → 브라우저는 1006만 받아 **중복 닉네임과 네트워크 오류를 구분할 수 없음** | accept 후 close(4001) |
| `if nickname in ...` 확인 → `await accept()` → 등록 | 확인과 등록 사이에 `await`가 있어 **동시 접속 시 같은 닉네임이 둘 다 통과** | `register()`를 `await` 없는 동기 함수로 만들어 확인+등록을 원자적으로 수행 |
| `for ... in self.active_connections.items(): await send` | 전송 대기 중 다른 코루틴이 입장/퇴장하면 `dictionary changed size during iteration` | 스냅샷(`list(...)`)을 순회 |
| 전송 실패한 연결은 조용히 삭제 | 다른 사용자에게 **퇴장 알림과 목록 갱신이 가지 않음** | 정리 후 퇴장 알림 + 목록 브로드캐스트 |
| `except WebSocketDisconnect`만 처리 | 다른 예외 시 접속자 목록에 남음 | `finally`에서 항상 정리 |
| `CORSMiddleware(allow_origins=["https://*.vercel.app"])` | CORS는 WebSocket에 적용되지 않고, 와일드카드 문자열도 지원하지 않음 → **Origin 검증이 사실상 없었음** | 핸드셰이크에서 Origin 헤더 직접 검증 (목록 + 선택적 정규식) |
| `requirements.txt` UTF-16, 중복·Windows 전용 패키지 | 배포 환경에서 설치 문제 가능 | UTF-8, 직접 의존성만 고정 |

### 재접속 시 "내 닉네임이 중복"되는 문제 → 세션 ID

모바일에서 네트워크가 잠깐 끊기면 서버는 이전 연결이 끊긴 것을 바로 알지 못합니다. 이때 클라이언트가 재접속하면 **자기 자신과 닉네임이 중복**되어 거절됩니다.
그래서 탭마다 무작위 `session` ID를 만들어 URL에 붙이고, 서버는 **같은 닉네임 + 같은 세션이면 기존 연결을 새 연결로 교체**합니다.

교체된 옛 연결의 `finally`가 새 연결을 지우지 않도록 `unregister(nickname, websocket)`은 **현재 등록된 소켓이 자기 자신일 때만** 삭제합니다. (이 조건을 빼면 테스트가 실패하는 것을 확인했습니다.)

> 세션 ID는 인증 수단이 아닙니다. 로그인이 없는 서비스이므로 닉네임 선점 이상의 보호는 하지 않습니다.

### 프론트엔드: 연결 로직을 훅 하나의 effect에 모은 이유

`useChatSocket`은 연결 생성, 재접속 타이머, heartbeat, 정리를 **하나의 `useEffect` 안의 지역 변수**로 관리합니다.

- effect가 정리되면 `disposed = true`가 되고 소켓의 핸들러를 모두 떼어 내므로, **늦게 도착한 이전 소켓의 `onclose`가 새 상태를 덮어쓰거나 재접속을 예약하지 못합니다.**
- React Strict Mode(개발 모드)는 effect를 mount → cleanup → mount로 두 번 실행하는데, 위 구조 덕분에 첫 번째 소켓은 닫히고 **열린 연결은 항상 하나**입니다. 서버 쪽에서도 같은 세션 ID라 입장/퇴장 알림이 중복되지 않습니다.
- 옵션은 `ref`로 읽어서, 부모가 다시 렌더링되며 옵션 객체가 새로 만들어져도 재연결되지 않습니다.
- "다시 연결" 버튼은 `connectKey` 상태를 바꿔 effect를 다시 실행합니다. 정리와 새 연결 순서를 React가 보장하므로 별도의 정리 코드가 필요 없습니다.
- "채팅방 나가기"는 `ChatRoom`을 언마운트하는 것으로 끝납니다. 정리 함수가 소켓을 닫고 예약된 재접속을 취소합니다.

### Zustand를 쓰지 않은 이유

공유 상태(메시지, 접속자, 연결 상태)는 모두 `ChatRoom` 한 곳에서 훅으로 만들어지고, 자식 컴포넌트에 **한 단계** props로 전달됩니다.
채팅방이 하나뿐이라 다른 화면에서 이 상태를 읽을 일도 없습니다. 전역 스토어를 두면 오히려 "소켓 수명"과 "상태 수명"이 분리되어 나가기 후 상태 초기화 같은 처리가 추가로 필요해집니다.
상태 변경은 순수 함수 `chatReducer`로 모아 따로 테스트했습니다. 같은 이유로 HTTP 데이터가 없으므로 TanStack Query도 사용하지 않았습니다.

### 그 밖의 선택

- **서버 시간 기준 타임스탬프와 메시지 ID**: 클라이언트 시계 차이와 무관하게 순서·시간이 일정하고, ID로 React key와 중복 수신 방지를 처리합니다.
- **서버에서 받은 데이터도 검증**(`parseServerEvent`): 형식이 다른 메시지가 와도 화면이 깨지지 않습니다.
- **XSS**: 메시지는 React 텍스트로만 렌더링합니다(`dangerouslySetInnerHTML` 미사용). `<b>hi</b>`가 문자 그대로 보이는 것을 테스트합니다.
- **브로드캐스트를 `asyncio.gather` + 전송 타임아웃(5초)으로**: 응답이 느린 클라이언트 하나가 전체 전송을 막지 않습니다.
- **화면에 유지하는 메시지 300개 제한**: 오래 켜 둔 탭의 메모리 증가를 막습니다.

## 9. 예외 처리 및 재접속 전략

**서버**

| 상황 | 처리 |
|---|---|
| 허용되지 않은 Origin / Origin 없음 | accept 전 거절 (403) |
| JSON 아님, 알 수 없는 type, 필드 누락·추가, 바이너리 | `error(INVALID_FORMAT)`, 연결 유지 |
| 공백만 있는 메시지 | `error(EMPTY_MESSAGE)` |
| 500자 초과 / 4KB 초과 프레임 | `error(MESSAGE_TOO_LONG)` (큰 프레임은 JSON 파싱 전에 거름) |
| 3초 안에 5회 초과 전송 | `error(RATE_LIMITED)` (ping은 제외) |
| 전송 실패·타임아웃 | 해당 연결 정리 + 퇴장 알림 + 목록 갱신 |
| 예상치 못한 예외, 비정상 종료 | `finally`에서 정리 |

**클라이언트**

- 비정상 종료 시 `1s → 2s → 4s → 8s → 10s(상한)` 간격으로 최대 5회 재접속. 각 간격은 50~100% 범위로 흔들어(지터) 서버 재시작 직후 모든 클라이언트가 같은 순간에 몰리지 않게 합니다.
- 5회 실패 시 `disconnected` 상태와 "다시 연결" 버튼 표시.
- 브라우저 `online` 이벤트가 오면 대기 중인 타이머를 취소하고 즉시 재접속.
- 25초마다 `ping`을 보내고 10초 안에 아무 메시지도 받지 못하면 **반쯤 끊긴(half-open) 연결**로 보고 직접 끊은 뒤 재접속.
- 4001/4002/4003은 재접속해도 해결되지 않으므로 재접속하지 않습니다(`online` 이벤트로도 재시도하지 않음).
- 연결되지 않은 상태에서는 전송 버튼이 비활성화되고, 전송 함수도 `readyState`를 확인합니다. 전송에 실패하면 입력 내용을 지우지 않습니다.

## 10. 테스트

### 시나리오

**백엔드 (pytest, 33개)** — `backend/tests/`
- 통합(TestClient, 실제 핸드셰이크): 정상 연결, 중복 닉네임 4001, 잘못된 닉네임 4002, 허용되지 않은/없는 Origin 거절, 두 사용자 메시지 전달, 퇴장 알림과 목록 정리, 퇴장 후 닉네임 재사용, 같은 세션 재접속 시 연결 교체, 잘못된 메시지 8종, 바이너리 프레임, 최대 길이 경계값, 속도 제한, 한글 닉네임 URL
- 단위(가짜 WebSocket): 동시 등록 시 하나만 성공, 옛 연결이 새 연결을 지우지 않음, 전송 실패 시 정리·퇴장 알림, **브로드캐스트 도중 목록 변경**, 느린 클라이언트가 다른 사람을 막지 않음, 속도 제한 윈도우

**프론트엔드 (Vitest + Testing Library, 69개)** — `frontend/src/**/*.test.ts(x)`
- 닉네임 유효성 검사, 서버 오류 표시
- 메시지 입력/전송, 연결 상태에 따른 버튼 활성화, 전송 실패 시 입력 유지
- 수신 메시지 표시(내 것/남의 것 구분, 시간, HTML 비해석), 접속자 목록
- 지수 백오프 재접속, 최대 횟수 초과, 수동 재연결, `online` 즉시 재접속, heartbeat 타임아웃
- **Strict Mode에서 열린 연결 1개**, 재렌더링 시 연결 유지, 언마운트 시 연결 종료 및 재접속 취소
- 중복 닉네임 → 입장 화면 복귀 흐름, 나가기 → 연결 종료
- 모바일 키보드: `visualViewport`의 높이 감소와 위치 이동(iOS 방식)을 흉내 내 채팅 화면이 보이는 영역에 겹치는지, 메시지 목록 밖을 끌 때 페이지가 움직이지 않는지

**E2E (Playwright)** — `frontend/e2e/`
- 독립된 브라우저 컨텍스트 2개: A 입장 → B 입장 → 양방향 메시지 → B 나가기 → A에서 퇴장 알림·목록 확인
- 탭을 그냥 닫았을 때도 퇴장 반영
- 중복 닉네임 거절
- 모바일 뷰포트(Pixel 7): 접속자 패널 숨김, 버튼으로 열기, 입력창이 화면 안에 위치

### 실제 실행 결과 (로컬, macOS · Node 22.11 · Python 3.12)

```
backend   $ pytest              → 33 passed
frontend  $ npm test            → Test Files 7 passed, Tests 69 passed
frontend  $ npm run test:e2e    → 4 passed, 1 skipped
          (skipped = 모바일 전용 테스트가 데스크톱 프로젝트에서 건너뛴 것. 모바일 프로젝트에서 실행되어 통과)
frontend  $ npm run typecheck / npm run lint / npm run build → 통과
npm audit → 0 vulnerabilities, pip-audit → No known vulnerabilities
```

### 배포 환경 검증 (Vercel + Railway)

같은 E2E 테스트를 배포 주소(`https://bagoye-chat-app.vercel.app`)를 대상으로 실행했습니다.

```
4 passed, 1 skipped   (데스크톱 Chromium 3개 + 모바일 에뮬레이션 1개)
```

- 배포된 백엔드에 `wss://`로 접속해 입장 알림 수신과 메시지 왕복을 확인했습니다.
- 허용 목록에 없는 Origin으로 접속하면 HTTP 403으로 거절되는 것을 확인했습니다.

### 테스트가 잘못된 구현을 잡는지 확인 (변이 검사)

핵심 코드를 일부러 망가뜨린 뒤 테스트가 실패하는지 수동으로 확인했습니다.

| 일부러 넣은 결함 | 결과 |
|---|---|
| 브로드캐스트에서 스냅샷 없이 dict 직접 순회 | 실패 2 |
| `unregister`에서 소켓 일치 확인 제거 | 실패 1 |
| 기존 방식대로 accept 전에 close(4001) | 실패 5 |
| Origin 검증 제거 | 실패 2 |
| 전송 실패 연결 정리 제거 | 실패 2 |
| 공백 제거/빈 메시지 검사 제거 | 실패 2 |
| 속도 제한 제거 | 실패 1 |
| `finally` 정리 제거 | pytest 실패 2, **E2E 실패 2** |
| (프론트) 언마운트 시 소켓을 닫지 않음 | 실패 3 |
| (프론트) 4001을 네트워크 오류처럼 재접속 | 실패 3 |
| (프론트) 최대 재접속 횟수 제거 | 실패 2 |
| (프론트) 연결 상태 확인 없이 전송 | 실패 1 |
| (프론트) 치명적 종료 후 `online` 이벤트로 재접속 | 실패 1 |
| (프론트) 재접속 시 예약된 타이머를 지우지 않음 | 실패 1 |
| (프론트) 백오프 대신 고정 간격 | 실패 1 |
| (프론트) 이전 소켓 이벤트 무시 조건 제거 | **통과(탐지 못 함)** — 정리 시 핸들러를 떼어 내므로 실제로 동작이 같은 중복 방어 코드 |

## 11. CI 및 Docker

- `.github/workflows/ci.yml` (PR, main push): 프론트엔드 타입 검사 · ESLint · Vitest · 빌드 / 백엔드 pytest / Docker 이미지 빌드
- `.github/workflows/e2e.yml` (PR, main push, 수동 실행): Playwright E2E. 단위 테스트와 분리되어 따로 실행·재실행할 수 있습니다.
- **현재 구성은 CI(자동 검증)까지입니다.** Vercel과 Railway는 GitHub 저장소에 연결되어 있지만, `main` push 시 자동 배포되는 것은 아직 확인하지 않았습니다. 배포 전에 CI 통과를 기다리도록 설정하지도 않았습니다.
- Docker 파일은 작성했지만 **작성 환경에 Docker가 없어 로컬에서 이미지를 빌드해 보지 못했습니다.** 이미지 빌드는 CI의 `docker` 작업에서 검증합니다. (Docker 실행 단계와 같은 방식인 Next.js standalone `server.js` 실행은 로컬에서 확인했습니다.)

## 12. 로컬 실행

**요구 사항**: Node.js 20 이상(22 권장), Python 3.12

```bash
# 백엔드 (http://localhost:8000)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn main:app --reload --port 8000

# 프론트엔드 (http://localhost:3000) — 다른 터미널에서
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

브라우저 창 두 개(또는 일반 창 + 시크릿 창)로 접속해 서로 다른 닉네임으로 입장하면 됩니다.

**같은 Wi-Fi의 휴대폰으로 테스트할 때**: `NEXT_PUBLIC_WS_URL`을 비워 두면 현재 페이지 호스트의 8000 포트로 연결합니다.
`uvicorn main:app --host 0.0.0.0`으로 실행하고 `ALLOWED_ORIGINS=http://<PC IP>:3000`을 추가하세요.

**Docker Compose**

```bash
docker compose up --build   # http://localhost:3000
```

**테스트**

```bash
cd backend && pytest
cd frontend && npm test
cd frontend && npx playwright install chromium && npm run test:e2e   # 백엔드/프론트를 자동으로 띄움(3100/8100 포트)
```

## 13. 배포

> 현재 https://bagoye-chat-app.vercel.app (Vercel) + Railway로 배포되어 있습니다. 아래는 실제로 사용한 설정입니다.

### 백엔드 — Railway
1. Railway에서 **New Project → Deploy from GitHub repo**로 이 저장소 선택
2. 서비스 Settings → **Root Directory를 `/backend`** 로 지정 (폴더 안의 `Dockerfile`을 자동으로 감지해 빌드)
   - Settings → Deploy → **Healthcheck Path: `/health`**, Restart Policy: On Failure
   - Railway의 `railway.json`(Config as Code) 방식은 지원이 중단되어 사용하지 않고, 위 설정을 서비스 설정에 직접 지정했습니다.
3. Variables: `ALLOWED_ORIGINS=https://<vercel 도메인>` (여러 개면 콤마로 구분)
4. Settings → Networking → **Generate Domain** → `https://xxx.up.railway.app/health`가 `{"status":"ok"}`인지 확인

### 프론트엔드 — Vercel
1. Vercel에서 **Add New → Project**로 이 저장소 선택, **Root Directory를 `frontend`** 로 지정
2. Environment Variables: `NEXT_PUBLIC_WS_URL=wss://xxx.up.railway.app` (**`wss://`**: HTTPS 페이지에서 `ws://`는 Mixed Content로 차단됩니다. 코드에서도 HTTPS 페이지이면 `wss://`로 올립니다)
3. 배포 후 Vercel 도메인을 Railway의 `ALLOWED_ORIGINS`에 넣었는지 다시 확인 (Origin이 다르면 연결이 403으로 거절됩니다)
4. Preview 배포까지 허용하려면 `ALLOWED_ORIGIN_REGEX`를 사용합니다.

### 배포 후 확인 체크리스트
- [ ] 데스크톱 브라우저 2개로 입장 → 메시지 송수신 → 한쪽 나가기
- [ ] 휴대폰(iOS Safari, Android Chrome)에서 입장, 키보드를 열었을 때 입력창이 보이는지
- [ ] 휴대폰 Wi-Fi를 껐다 켰을 때 재연결되는지
- [ ] 같은 닉네임으로 두 번 입장 시 안내가 나오는지

## 14. 현재 한계 및 개선 방향

| 한계 | 설명 / 개선 방향 |
|---|---|
| Railway 무료 플랜 슬립 | 무료 플랜은 App Sleeping을 끌 수 없습니다. 접속자가 있으면 heartbeat 트래픽으로 깨어 있지만, 아무도 없을 때 잠들었다면 첫 접속이 몇 초 늦을 수 있습니다(실패 시 클라이언트가 재접속). |
| 메모리 기반 단일 서버 | 접속자 목록이 서버 메모리에만 있어 **서버가 재시작되면 모든 연결이 끊기고**(클라이언트는 자동 재접속), 메시지 기록은 처음부터 저장하지 않습니다. |
| 멀티 인스턴스 불가 | 인스턴스마다 접속자 목록이 따로 있어 **서버를 2대 이상 띄우면 서로 다른 인스턴스의 사용자끼리 메시지가 전달되지 않고 닉네임 중복 검사도 깨집니다.** 수평 확장이 필요하면 Redis Pub/Sub 같은 공유 브로커가 필요합니다. |
| 인증 없음 | 닉네임 선점 방식입니다. 세션 ID는 재접속 식별용이지 인증이 아닙니다. |
| 메시지 기록 없음 | 새로 입장하거나 재접속한 사용자는 이전 메시지를 볼 수 없습니다. 끊긴 동안 온 메시지도 받지 못합니다. |
| 브라우저 외 클라이언트의 Origin 위조 | Origin 검증은 브라우저를 통한 Cross-Site WebSocket Hijacking을 막는 장치입니다. 스크립트는 Origin 헤더를 위조할 수 있으므로 속도 제한 등으로만 방어합니다. |
| 연결 수 제한 없음 | IP별 동시 연결 수 제한은 없습니다. |
| 모바일 키보드 | 실기기에서 ① 키보드가 열릴 때 화면이 밀려 올라가 가려지고 ② 열고 닫을 때 화면이 끊기며 ③ 키보드가 열린 상태에서 스크롤이 버벅이는 문제를 발견했습니다. `visualViewport`의 높이·위치를 React 렌더링 없이 DOM에 바로 반영하고, 메시지 목록 밖의 터치 이동을 막아 페이지가 끌려 움직이지 않게 수정했습니다. 테스트로 재현해 검증했지만, 수정본의 실기기 재확인이 필요합니다. |
| 성능 미측정 | 동시 접속자 수·지연 시간 등은 측정하지 않았습니다. |
| 자동 스크롤 동작 | 스크롤 위치 판단 로직은 jsdom이 레이아웃을 계산하지 않아 단위 테스트로 검증하지 못했고, 수동으로만 확인했습니다. |

---

### 참고: 저장소 정리 이력

초기 커밋에서 `frontend`가 일반 폴더가 아니라 **Git 커밋 참조(gitlink)** 로 등록되어 있었습니다. `create-next-app`이 만든 내부 `.git`이 있는 상태로 상위 저장소에 추가되어 생긴 문제로, 참조하던 커밋이 로컬과 GitHub 어디에도 남아 있지 않아 복구할 수 없었습니다. gitlink를 제거하고 프론트엔드를 일반 디렉터리로 다시 작성했습니다. 커밋되어 있던 `__pycache__`도 제거하고 `.gitignore`를 추가했습니다.
