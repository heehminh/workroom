# CSV 편집기

CSV 파일을 올려서 보고, 브라우저에서 바로 편집하고, 편집본을 **버전 기록**으로 남기는 개인용 웹앱.

- 업로드: UTF-8 / EUC-KR(엑셀 한글 CSV) 인코딩, `,` `;` 탭 `|` 구분자 자동 인식
- 편집: 셀·열 이름 수정, 행 삽입/삭제, 열 추가/삭제, 검색, 100행 단위 페이지
- 셀 강조: 셀을 골라 노랑·초록·파랑·빨강·보라로 칠하기
  - 클릭으로 셀 하나, Shift+클릭으로 범위, 행 번호 클릭으로 행 전체 선택
  - 표 위 팔레트를 누르거나 단축키 Alt+1~5 (Alt+0 은 지우기)
  - 강조는 초안·버전 기록에 함께 저장되고 복원 시에도 돌아옴. CSV 형식에는 색을 담을 수 없어서 다운로드 파일에는 포함되지 않음
- 자동 저장: 편집하면 0.8초 뒤 서버에 **초안**이 저장됨 (창을 닫아도 유지)
- 버전 기록: `버전 저장`(Ctrl+S)으로 메모와 함께 스냅샷을 남김
  - 직전 버전 대비 변경 요약 (셀 N개 수정, 행 +N 등)
  - 마지막 버전과 달라진 셀(값 또는 강조 색)은 모서리에 주황색 삼각형, 새 행은 행 번호 왼쪽에 초록 줄로 표시
  - 원하는 버전과 **비교** / **복원** / 해당 버전만 **다운로드** / 삭제
- 다운로드: UTF-8 BOM을 붙여서 내보내 엑셀에서도 한글이 깨지지 않음

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 프론트엔드 | React 19 + TypeScript + Vite |
| 백엔드 | Python FastAPI |
| 저장소 | SQLite (`backend/data/csv_viewer.db`) |

## 실행

필요한 것: Python 3.12 이상, Node.js 20 이상

```bat
setup.cmd   :: 처음 한 번 (가상환경, npm 패키지 설치, 화면 빌드)
start.cmd   :: 실행 → http://127.0.0.1:8765 이 열림
```

### 개발 모드

```bat
dev.cmd     :: 백엔드(8765, 자동 재시작) + Vite 개발 서버(5173) → http://localhost:5173
```

`dev.cmd` 로 띄우면 코드를 고칠 때 화면과 서버가 바로 다시 불러와진다.
`start.cmd` 는 `frontend/dist` 의 빌드 결과를 쓰므로, 프론트엔드를 고친 뒤에는 `cd frontend && npm run build` 를 다시 해야 반영된다.

> npm 실행 시 `SELF_SIGNED_CERT_IN_CHAIN` 오류가 나면, 회사·백신 프록시가 인증서를 바꾸는 환경이다.
> 스크립트들은 `NODE_USE_SYSTEM_CA=1` 을 설정해서 Windows 인증서 저장소를 쓰도록 되어 있다.
> 터미널에서 직접 npm을 쓸 때도 같은 환경변수를 설정하면 된다.

## 테스트

```bat
cd backend
.venv\Scripts\python -m pytest          :: API, CSV 파싱 테스트

cd frontend
npm run build                            :: 타입 검사 + 빌드
npm run lint                             :: oxlint
```

## 데이터와 백업

모든 파일과 편집 기록은 `backend/data/csv_viewer.db` 한 파일에 있다. **이 폴더를 복사하면 백업**이 된다.
(서버를 끈 상태에서 복사하는 것이 안전하다. `-wal`, `-shm` 파일이 있으면 같이 복사.)

환경변수로 위치를 바꿀 수 있다:

| 변수 | 기본값 | 설명 |
|---|---|---|
| `CSV_VIEWER_PORT` | `8765` | 서버 포트 (`start.cmd`, `dev.cmd`, Vite 프록시가 함께 사용) |
| `CSV_VIEWER_DB` | `backend/data/csv_viewer.db` | DB 파일 경로 |
| `CSV_VIEWER_FRONTEND` | `frontend/dist` | 서빙할 빌드 폴더 |
| `CSV_VIEWER_MAX_UPLOAD` | `52428800` (50MB) | 업로드 최대 바이트 |

## 구조

```
backend/
  app/
    main.py          앱 생성, 라우터 등록, 빌드된 프론트엔드 서빙
    config.py        환경변수 설정
    db.py            SQLite 연결 + 마이그레이션 (스키마)
    repo.py          모든 SQL (파일/버전 CRUD, 버전 기록 로직)
    csv_io.py        CSV 인코딩·구분자 감지, 파싱, 내보내기
    diff.py          두 표의 변경 요약 계산
    table.py         강조 색 목록, marks 모양 맞추기
    schemas.py       API 요청/응답 모델 (Pydantic)
    routers/         /api/files, /api/versions 엔드포인트
  tests/             pytest
frontend/
  src/
    App.tsx          화면 전체 상태와 동작 (열기, 업로드, 버전 저장/복원/비교)
    api/client.ts    백엔드 API 호출
    types.ts         API 타입 (backend/app/schemas.py 와 맞출 것)
    lib/marks.ts     강조 색 목록 (backend/app/table.py 와 맞출 것)
    hooks/
      useTable.ts    표 편집 상태 (reducer)
      useAutosave.ts 초안 자동 저장
    components/      Sidebar, Toolbar, DataGrid, HistoryPanel, SaveVersionDialog
    index.css        스타일 (라이트/다크 모드)
```

### 데이터 모델

- `files`: 파일 하나 = 현재 편집 중인 **초안**(headers, rows, marks). 편집할 때마다 덮어씀.
  - `marks`: 셀 강조 색. rows 와 같은 모양의 2차원 배열, `''` 는 강조 없음. 허용 색은 `backend/app/table.py` 의 `MARK_COLORS`
- `versions`: `버전 저장`/업로드/복원 시점의 **스냅샷**. 직전 버전 대비 변경 요약(`summary`)도 함께 저장.
  - `kind`: `upload`(최초 업로드), `save`(직접 저장), `restore`(복원)
  - 버전 번호는 삭제해도 재사용하지 않음 (`files.version_seq`)
- 표 데이터는 JSON 문자열로 저장한다. 행·열은 위치(인덱스) 기준으로 비교한다.

### API

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/files` | 파일 목록 |
| POST | `/api/files` | CSV 업로드 (multipart `file`) → v1 생성 |
| GET | `/api/files/{id}` | 파일 + 현재 초안 |
| PUT | `/api/files/{id}/draft` | 초안 저장 `{headers, rows, marks}` |
| PATCH | `/api/files/{id}` | 이름 변경 `{name}` |
| DELETE | `/api/files/{id}` | 파일과 기록 삭제 |
| GET | `/api/files/{id}/export` | 현재 초안을 CSV로 다운로드 |
| GET | `/api/files/{id}/versions` | 버전 목록 (최신순) |
| POST | `/api/files/{id}/versions` | 현재 초안을 버전으로 저장 `{note}` |
| GET | `/api/versions/{id}` | 버전 내용 |
| POST | `/api/versions/{id}/restore` | 그 버전으로 되돌리고 `restore` 버전 기록 |
| DELETE | `/api/versions/{id}` | 버전 삭제 |
| GET | `/api/versions/{id}/export` | 그 버전을 CSV로 다운로드 |

서버 실행 중에는 http://127.0.0.1:8765/docs 에서 API를 직접 호출해 볼 수 있다.

## 유지보수 메모

- **DB 스키마 변경**: `backend/app/db.py` 의 `MIGRATIONS` 리스트 **끝에 새 SQL을 추가**한다. 기존 항목은 고치지 않는다.
  앱이 시작될 때 아직 적용되지 않은 것만 실행된다 (`PRAGMA user_version` 으로 추적).
- **API 응답 필드 변경**: `backend/app/schemas.py` 와 `frontend/src/types.ts` 를 함께 고친다.
- **강조 색 추가/변경**: `backend/app/table.py` 의 `MARK_COLORS`, `frontend/src/lib/marks.ts`,
  `frontend/src/index.css` 의 `--mark-<이름>` 변수(라이트·다크 둘 다)와 `.mark-<이름>` 클래스를 함께 고친다.
- **새 편집 동작 추가** (예: 열 이동): `frontend/src/hooks/useTable.ts` 의 `TableAction` 과 reducer에 추가하고,
  `DataGrid` 에서 `dispatch` 로 호출한다. 자동 저장은 `App.tsx` 의 `edit()` 가 알아서 예약한다.
- 큰 파일(수만 행 이상)은 편집할 때마다 표 전체를 초안으로 보내므로 느려질 수 있다. 필요하면 변경분만 보내는 방식(셀 패치 API)으로 바꾼다.
