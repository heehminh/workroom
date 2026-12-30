# 내 작업실

표(CSV·엑셀)와 문서(Word·한글)를 브라우저에서 편집하고, 편집본을 **버전 기록**으로 남기고, 파일을 보관하는 개인용 웹앱.
상단 탭: **표 편집**(CSV·엑셀) · **문서**(서식 있는 글, Word·한글 가져오기·내보내기) · **파일 보관함**(PDF 등 아무 파일이나 원본 그대로 보관) · **휴지통**
화면 오른쪽 위에서 **자동 / 라이트 / 다크** 테마를 고를 수 있다 (자동은 윈도우 설정을 따름, 선택은 이 브라우저에 기억됨).

**전체 검색 (Ctrl+K)**: 어느 탭에서든 Ctrl+K 또는 상단 `검색` 버튼. 표의 이름·머리글·셀, 문서의 이름·본문, 보관함의 이름·메모·태그를
한 번에 찾는다 (대소문자 무시, 휴지통에 있는 것은 제외). ↑↓ 로 고르고 Enter(또는 클릭)로 연다.
표의 셀·머리글 결과를 열면 그 파일이 열리고 표 검색 칸에 검색어가 걸린다. Esc 로 닫는다.

## 표 편집

- 업로드: UTF-8 / EUC-KR(엑셀 한글 CSV) 인코딩, `,` `;` 탭 `|` 구분자 자동 인식
- 엑셀(.xlsx) 열기: `CSV·엑셀 업로드` 또는 끌어다 놓기. 첫 줄이 머리글
  - 시트가 여러 개면 고르는 창이 뜨고, 고른 시트는 `파일 (시트).xlsx` 이름으로 열림 (시트 하나만 값이 있으면 바로 열림)
  - 값은 엑셀에 보이는 모양의 글자로 (수식은 엑셀이 마지막으로 계산해 둔 값, 날짜는 `2026-01-02`). 셀 서식(%, 통화 기호)은 빠짐
  - 셀 배경이 이 앱의 강조 색과 똑같으면 강조로 가져옴 (엑셀로 내보냈던 파일을 다시 올릴 때)
  - 옛 형식 `.xls` 는 못 연다 → 엑셀에서 `.xlsx` 로 저장해서 올리기
- 다운로드: 툴바 `다운로드 ▾` → CSV / 엑셀(.xlsx). 엑셀로 받으면 강조가 셀 배경색으로 들어가고, 첫 줄 고정·필터 단추가 붙음.
  숫자처럼 생긴 칸은 숫자로 넣되 `007` 같은 앞자리 0, `1.50` 같은 끝자리 0, 15자리 넘는 번호는 글자 그대로 둠
- 편집: 셀·열 이름 수정, 행 삽입/삭제, 열 추가/삭제, 검색, 100행 단위 페이지
- 실행 취소 / 다시 실행: Ctrl+Z / Ctrl+Y (또는 Ctrl+Shift+Z), 툴바의 ↶ ↷ 버튼. 최대 200단계, 같은 셀에 연속 입력한 것은 한 단계
- 복사·붙여넣기 (엑셀·구글 시트와 호환):
  - 범위를 선택하고 Ctrl+C / Ctrl+X, 붙일 위치를 고르고 Ctrl+V. 표가 모자라면 행·열이 늘어남
  - 값 하나를 여러 칸이 선택된 곳에 붙이면 전부 그 값으로 채움
  - 여러 칸을 선택하고 Delete 로 한꺼번에 지우기
- 정렬·필터: 머리글의 ⇅ 버튼(오름차순 → 내림차순 → 해제), ⏷ 버튼으로 열마다 조건(포함, 같음, 보다 큼 등)
  - 숫자는 크기순(`1,200` 같은 쉼표 허용), 빈 칸은 항상 맨 뒤. 여러 열 필터는 모두 만족하는 행만
  - 보기 순서만 바뀜. `정렬 순서를 데이터에 적용`을 눌러야 실제 행 순서가 바뀜 (실행 취소 가능)
- 찾아 바꾸기: 툴바 `바꾸기` 또는 Ctrl+H. 대상 열, 대소문자 구분, 셀 전체 일치 옵션. 일치 개수를 미리 보여주고, 모두 바꾸기는 실행 취소 한 번으로 되돌림
- 열 다루기:
  - 너비: 머리글 오른쪽 경계를 끌기, 더블클릭하면 자동 너비
  - 첫 열 고정: 표 위 `첫 열 고정` 체크 (가로 스크롤해도 첫 열이 보임)
  - 순서: 머리글에 마우스를 올리면 아래에 뜨는 ‹ › 버튼 (값·강조·정렬·필터가 함께 이동, 실행 취소 가능)
  - 너비와 첫 열 고정은 파일마다 이 브라우저에 기억됨 (데이터가 아니라 버전 기록에는 안 들어감)
- 셀 강조: 셀을 골라 노랑·초록·파랑·빨강·보라로 칠하기
  - 클릭으로 셀 하나, Shift+클릭으로 범위, 행 번호 클릭으로 행 전체, 열 머리(A, B, C…) 클릭으로 열 전체, 왼쪽 위 `#` 클릭으로 표 전체 선택
    (열 선택은 다음 페이지까지 포함한 모든 행이 대상이고, 필터 중이면 걸러진 행만. 행·열 모두 Shift+클릭으로 여러 개)
  - 표 위 팔레트를 누르거나 단축키 Alt+1~5 (Alt+0 은 지우기)
  - 강조는 초안·버전 기록에 함께 저장되고 복원 시에도 돌아옴. CSV 로 받으면 색이 빠짐 (엑셀로 받으면 셀 배경색으로 들어감)
- 자동 저장: 편집하면 0.8초 뒤 서버에 **초안**이 저장됨 (창을 닫아도 유지)
- 버전 기록: `버전 저장`(Ctrl+S)으로 메모와 함께 스냅샷을 남김
  - 직전 버전 대비 변경 요약 (셀 N개 수정, 행 +N 등)
  - 마지막 버전과 달라진 셀(값 또는 강조 색)은 모서리에 주황색 삼각형, 새 행은 행 번호 왼쪽에 초록 줄로 표시
  - 원하는 버전과 **비교** / **복원** / 해당 버전만 **다운로드**(CSV·엑셀) / 삭제
  - **변경 내역**: 기록 카드의 `변경 내역` 버튼은 바로 이전 버전 대비, 상단의 `버전 미저장` 배지는 마지막 버전 대비 현재 편집본에서
    바뀐 셀을 하나하나 보여줌 (위치, 이전 값 → 이후 값, 강조 색, 추가/삭제된 행·열). 값/강조/행·열 탭으로 거를 수 있음
- 다운로드: UTF-8 BOM을 붙여서 내보내 엑셀에서도 한글이 깨지지 않음

## 문서

- 워드처럼 서식 있는 글 쓰기: 제목 1~3, 굵게·기울임·밑줄·취소선·형광펜, 정렬, 글머리 기호·번호 목록, 인용, 코드, 구분선
- 링크(🔗 버튼, 편집 중에는 Ctrl+클릭으로 새 탭에서 열기), 그림 넣기(5MB 까지, 문서 안에 함께 저장), 표 넣기(행·열 추가/삭제, 열 너비 끌어서 조절)
- 표 편집과 같은 방식: 쓰는 대로 **자동 저장**, `버전 저장`(Ctrl+S)으로 기록을 남기고 `기록`에서 **보기 / 복원 / 삭제**
- 아래쪽에 글자 수(공백 제외 / 포함)와 단어 수. 다시 열면 마지막으로 보던 문서가 열린다
- 지우면 휴지통으로 가고, 백업에도 포함된다
- **폴더(대분류)**: 왼쪽 `문서` 옆 `＋📁` 로 폴더 만들기. 문서를 폴더로 끌어다 놓거나, 문서 줄의 `⋯` 메뉴로 옮기기·꺼내기
  - 폴더 이름을 누르면 접기/펼치기 (이 브라우저에 기억), 두 번 누르면 이름 바꾸기. 폴더의 `⋯` 메뉴: 이 폴더에 새 문서, 이름 바꾸기, 삭제
  - 새 문서·가져온 문서는 지금 열어 둔 문서와 같은 폴더에 들어간다
  - 폴더를 지워도 안의 문서는 지워지지 않고 `폴더 없음`으로 옮겨진다
- **순서 바꾸기**: 문서를 끌어서 다른 문서 위/아래에 놓기 (파란 줄이 놓일 자리). 다른 폴더의 원하는 자리로 바로 옮겨도 된다
  - 폴더도 머리를 끌어서 순서를 바꾼다. 키보드로는 `⋯` 메뉴의 `위로` / `아래로` (폴더는 `폴더를 위로` / `폴더를 아래로`)
  - 새 문서는 맨 위에 생긴다. 내용을 고쳐도 순서는 그대로 (예전처럼 최근 수정한 문서가 위로 올라가지 않는다)
- **나란히 보기**: 툴바 `나란히 보기` 또는 문서 줄 `⋯` 메뉴의 `옆에 열기` → 오른쪽에 다른 문서를 띄운다
  - 오른쪽은 읽기 전용. 위 목록에서 다른 문서로 바꿀 수 있고, `⇄ 여기서 편집`을 누르면 두 문서의 자리가 바뀐다 (보던 자리 그대로, 커서는 그 화면 맨 윗줄에)
  - 오른쪽 문서를 왼쪽 목록에서 열어도 자리가 바뀐다. 열어 둔 상태는 이 브라우저에 기억, 인쇄에는 나오지 않는다
- **토글** (접었다 펴는 블록): 서식 막대 `▸≡` → 제목을 쓰고 Enter 로 내용. 줄 여러 개를 선택하고 누르면 그 줄들을 토글 안에 넣는다
  - 제목 왼쪽 ▶ 로 접기/펴기. 접힌 상태도 문서에 저장된다. 토글 안에서 `▸≡` 를 다시 누르면 토글이 풀린다
  - 인쇄·Word·한글로 내려받으면 접힌 토글도 펼쳐서 나온다 (제목은 굵게 `▸ 제목`)
- **메모** (Word 의 메모처럼): 글자를 선택하고 서식 막대 `💬` 또는 `Ctrl+Alt+M` → 오른쪽 메모 패널에 바로 쓰기
  - 메모가 붙은 글자는 주황 밑줄. 누르면 패널에서 그 메모가 강조되고, 패널의 인용을 누르면 본문의 그 글자로 이동
  - 툴바 `메모` 단추로 패널 열고 닫기 (이 브라우저에 기억). `기록` 패널과 같은 자리라 하나만 열린다
  - 메모 칸 오른쪽 아래를 끌어 늘리면 그 높이를 메모마다 기억 (이 브라우저에. 본문은 바뀌지 않음)
  - 메모는 본문 안(`<span data-memo-id data-memo>`)에 저장돼서 자동 저장·버전·복원을 그대로 따른다. 메모 삭제는 글자는 남기고 메모만 지운다
  - Word(.docx)로 내려받으면 Word 메모로 들어간다. 한글(.hwpx)과 인쇄에는 글자만 나온다
- **Word(.docx) 가져오기**: `Word·한글 가져오기` 버튼 또는 창에 끌어다 놓기 → 새 문서로 (기록에 `가져옴` 버전)
  - 제목·굵게·기울임·밑줄·취소선·형광펜·링크·목록·인용·표(병합 칸 포함)·그림을 가져온다
  - 정렬, 글꼴·글자 크기·색, 머리글/바닥글, 각주, 목록 들여쓰기 단계는 가져오지 않는다 (mammoth 한계)
  - `.doc`(옛 형식)은 안 된다. Word 에서 `.docx` 로 다시 저장해서 올릴 것
- **다운로드 → Word (.docx)**: 지금 내용을 `.docx` 로 (기록의 각 버전도 `Word` 버튼으로). 글꼴은 맑은 고딕,
  WEBP·SVG 그림은 Word 가 못 넣어서 `[그림 이름]` 글자로 바뀐다
- **PDF / 인쇄**: `다운로드 ▾` → `PDF / 인쇄` 또는 Ctrl+P. 문서 본문만 A4 로 찍히고(메뉴·도구 막대는 숨김), 다크 모드여도 흰 종이에 검은 글씨.
  인쇄 창에서 대상을 'PDF로 저장'으로 고르면 PDF 파일이 된다 (기본 파일 이름 = 문서 이름)
- **한글(.hwpx, .hwp) 가져오기**: 같은 `Word·한글 가져오기` 버튼. 한컴오피스 없이 python-hwpx 로 읽는다
  - 개요 1~3 → 제목 1~3, 굵게·기울임·밑줄·취소선·형광펜, 가운데/오른쪽 정렬, 링크, 글머리표·번호 목록(단계 포함), 표(병합 칸), 그림
  - 글상자·도형·수식·머리말/꼬리말·각주, 글꼴·글자 크기·색은 가져오지 않는다 (개요 4단계 이하는 본문으로)
  - 옛 `.hwp` 도 된다 (python-hwpx 가 HWPX 로 바꿔 읽음). 복잡한 문서는 빠지는 내용이 있을 수 있다
- **다운로드 → 한글 (.hwpx)**: 기록의 각 버전도 `한글` 버튼으로
  - 제목은 굵고 큰 글씨로 나간다. 한/글의 '개요' 스타일을 쓰면 한/글이 `1.` `가.` 같은 번호를 자동으로 붙여서 편집기와 달라지기 때문
  - 인용은 왼쪽 들여쓰기, 구분선은 가는 줄 문자로 바뀐다. 이 PC 에는 한/글이 없어 python-hwpx 의 검사(스키마·패키지)로만 확인했다

## 파일 보관함

- 아무 파일이나 여러 개 한꺼번에 올리기 (버튼 또는 끌어다 놓기, 업로드 진행률 표시)
- 원본을 바이트 그대로 보관하고 다운로드 (최대 500MB, `WORKROOM_MAX_FILE` 로 변경)
- **같은 이름으로 다시 올리면 새 버전**으로 쌓임 (대소문자 무시). 최신 버전과 내용이 똑같으면 건너뜀
  - 상세 패널의 `새 버전 올리기` 로 이름이 다른 파일을 특정 항목의 새 버전으로 올릴 수도 있음
  - 이전 버전도 언제든 다운로드 / 삭제 가능 (마지막 남은 버전은 항목 삭제로)
- PDF · 이미지(PNG, JPG, GIF, WEBP, BMP) · 텍스트는 브라우저에서 바로 미리보기
  - HTML, SVG 처럼 스크립트를 담을 수 있는 형식은 보안상 미리보기 없이 다운로드만
- 이름 변경, 메모, 이름·메모·태그 검색, 전체 사용 용량 표시
- **태그로 분류**: 상세 패널의 태그 칸에 입력하고 Enter (쉼표로 여러 개, 빈 칸에서 Backspace 로 마지막 태그 빼기)
  - 파일 하나에 태그 여러 개 가능 (대소문자 구분 없음, 예: `계약` `2026` `세금`)
  - 목록 위 태그 줄이나 목록의 태그를 누르면 그 태그가 붙은 파일만 보임
  - 태그로 거른 상태에서 새 파일을 올리면 그 태그가 자동으로 붙음
- **잘린 PDF 경고**: 변환·다운로드가 끝나기 전에 올린 PDF(끝의 `%%EOF` 가 없음)는 저장은 하되 경고를 띄운다. 열면 이유를 안내한다.
  완성된 파일을 같은 이름으로 다시 올리면 새 버전이 되어 열린다
- **PDF 에 메모지 붙이기**: PDF 항목의 상세 패널에서 `열기 · 메모` (이전 버전은 버전 목록의 `메모` 버튼)
  - 앱 안에서 페이지를 이어서 보여 줌 (pdf.js). 확대·축소, 가운데 % 를 누르면 너비에 맞춤
  - `+ 메모` 를 누르고 페이지를 클릭하거나, 페이지를 두 번 클릭하면 그 자리에 메모지가 붙음 → 바로 쓰기 (자동 저장)
  - 메모지 머리를 끌어 옮기기, 오른쪽 아래 모서리를 끌어 크기 바꾸기(저장됨), 색 5가지, 접기(작은 아이콘으로), 삭제. 오른쪽 목록에서 누르면 그 메모로 이동. 목록은 위쪽 `메모 목록` 단추로 열고 닫기 (이 브라우저에 기억)
  - 보다가 닫고 다시 열면 보던 쪽·자리와 확대 비율 그대로 열린다 (버전마다, 이 브라우저에 기억. 처음 여는 PDF 는 너비 맞춤)
  - 위치는 PDF 좌표로 저장해서 확대하거나 페이지가 돌아가 있어도 같은 자리
  - **원본 PDF 는 바뀌지 않는다.** 메모는 DB 에 버전마다 따로 저장 (새 버전을 올리면 `메모 가져오기 ▾` 로 이전 버전 메모를 복사)
  - `다운로드 ▾ → 메모 포함 PDF`: 메모를 PDF 스티커 메모(주석)로 넣은 사본. Acrobat·Edge 등에서 메모 아이콘으로 보임
  - 한글 PDF 를 그리기 위한 글꼴 정보(cmaps)·스캔 이미지 해독기(wasm)는 빌드할 때 `dist/pdfjs/` 로 복사됨 (`vite.config.ts`)

## 휴지통

- 표 편집의 CSV 파일, 문서, 보관함 항목을 지우면 바로 사라지지 않고 **휴지통**(상단 탭)으로 간다
- 휴지통에서 **복원**하면 편집 기록·버전까지 그대로 돌아온다. 보관함 항목은 그사이 같은 이름이 생겼으면 `이름 (복원).pdf` 로 복원
- **30일**이 지나면 자동으로 완전히 삭제 (서버가 켜져 있는 동안 1시간마다와 휴지통을 열 때 정리, `WORKROOM_TRASH_DAYS` 로 변경)
- `완전 삭제` / `휴지통 비우기` 는 되돌릴 수 없다. 보관함 파일 내용은 이때 디스크에서도 지워진다
- 버전 하나 삭제(편집 기록·보관함 버전)는 휴지통을 거치지 않는다

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 프론트엔드 | React 19 + TypeScript + Vite |
| 백엔드 | Python FastAPI |
| 저장소 | SQLite (`backend/data/workroom.db`) |
| 문서·표 변환 | mammoth, python-docx, python-hwpx, openpyxl, pypdf / 화면의 PDF 표시는 pdf.js |

## 실행

필요한 것: Python 3.12 이상, Node.js 20 이상

```bat
setup.cmd   :: 처음 한 번 (가상환경, npm 패키지 설치, 화면 빌드)
start.cmd   :: 실행 → http://127.0.0.1:8765 이 열림 (서버가 이미 떠 있으면 브라우저만 엶)
```

### PC 켤 때 자동 실행

```bat
autostart-install.cmd    :: 켜기 — Windows 로그인 시 서버가 창 없이 백그라운드로 뜸 (지금도 바로 시작)
autostart-uninstall.cmd  :: 끄기 — 시작프로그램에서 제거 (지금 떠 있는 서버는 그대로)
stop.cmd                 :: 백그라운드 서버 끄기
```

- 켜 두면 브라우저에서 http://127.0.0.1:8765 (즐겨찾기 추천) 만 열면 된다. `start.cmd` 를 눌러도 브라우저만 열린다.
- 시작프로그램 폴더(`shell:startup`)에 `Workroom.lnk` 바로가기를 만든다. 작업 관리자 → 시작프로그램 탭에서도 끄고 켤 수 있다.
- 실제로 실행되는 것은 `backend\.venv\Scripts\pythonw.exe backend\run_server.py --port 8765` 이다.
  콘솔이 없으므로 로그는 `backend/data/server.log` 에 쌓이고 (5MB 넘으면 `server.log.1` 로 넘김), 실행 중에는 `backend/data/server.pid` 가 생긴다.
- 포트를 바꾸려면 `set WORKROOM_PORT=9000` 후 `autostart-install.cmd` 를 다시 실행한다.
- 프로젝트 폴더를 옮기면 바로가기 경로가 틀어지므로 `autostart-install.cmd` 를 다시 실행할 것.
- 프론트엔드를 고쳐 다시 빌드한 뒤에는 새로고침만 하면 되고, 백엔드를 고쳤다면 `stop.cmd` → `autostart-install.cmd` 로 재시작한다.

### check-opendata 아침 자동 확인

옆 폴더의 `check-opendata`(Docker, http://localhost:8080)가 떠 있는지 확인하고, 안 떠 있으면 띄운다.

```bat
opendata-check-install.cmd    :: 작업 스케줄러에 등록 (로그인할 때 + 매일 09:00)
opendata-check-uninstall.cmd  :: 해제
```

- 실제로 하는 일은 `scripts/check-opendata.ps1` 에 있다. 이미 응답하면 아무것도 건드리지 않는다.
  1. Docker 가 꺼져 있으면 Docker Desktop 을 켠다.
  2. Docker 의 `resources\wsl\wsl-data.tar` 가 없거나 5분 안에 켜지지 않으면, **파일 보관함의 `wsl-data.tar`** 최신 버전을 받아 넣고 다시 켠다. 내용이 다른 파일이 있었으면 `wsl-data.tar.bak` 으로 남긴다.
  3. `docker compose up -d --no-recreate` 를 실행하고(떠 있는 컨테이너는 그대로 둠) 8000·8080 포트가 응답하는지 확인한다.
- 보관함 항목의 이름(`wsl-data.tar`)을 바꾸거나 지우면 복구할 수 없다.
- 실패하면 알림 창이 뜬다. 기록은 `backend/data/check-opendata.log` 에 쌓인다.
- 프로젝트 폴더를 옮기면 `opendata-check-install.cmd` 를 다시 실행할 것.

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
npm test                                 :: 단위 테스트 (Vitest, src/**/*.test.ts)
```

## 데이터와 백업

### 자동 백업

서버가 켜져 있으면 **24시간마다** (시작할 때도 확인) 데이터를 다른 폴더로 백업한다.
화면 오른쪽 위 `● 백업 3시간 전` 을 누르면 상태 확인과 **지금 백업**이 가능하다.

- 기본 위치: OneDrive 가 있으면 `OneDrive\내 작업실 백업` (PC 가 고장 나도 클라우드에 남음), 없으면 `문서\내 작업실 백업`
- `workroom-YYYYMMDD-HHMMSS.zip`: 그 시점의 DB(표·편집 기록·문서·보관함 목록·태그·휴지통). **최근 14개**만 남김
- `files/`: 보관함 파일 내용. 바뀌지 않는 파일이라 **새 파일만 복사**하고, 원본에서 지운 파일도 지우지 않는다
  (예전 스냅샷이 쓸 수 있으므로. 공간이 아까우면 직접 지워도 되지만 그러면 예전 스냅샷의 그 파일은 복원 불가)
- 표시등: 초록 = 정상, 주황 = 48시간 넘게 백업 없음(서버가 꺼져 있었음), 빨강 = 마지막 백업 실패
- **골라서 백업**: 백업 창의 `백업할 것` 에서 표·문서·보관함 항목을 하나씩, 종류별로, 또는 `모두 선택` 으로 고른다
  - 고른 것은 `선택 백업\백업-YYYYMMDD-HHMMSS.zip` 하나에 **원래 이름 그대로** 담긴다
    (`표\이름.csv`, `문서\[폴더\]이름.docx`, `보관함\이름` = 최신 버전). 바로 열어 볼 수 있다. 최근 14개만 남김
  - `복원용 전체 백업` 을 함께 고르면 위의 zip + `files/` 도 만든다 (자동 백업은 항상 이것)
  - 뺀 항목은 이 브라우저에 기억한다. 새로 생긴 항목은 골라진 채로 나온다
- **복원**: 백업 폴더의 `복원 방법.txt` 참고
  1. 서버 끄기 (`stop.cmd` 또는 `start.cmd` 창 닫기)
  2. 원하는 zip 안의 `workroom.db` 를 `backend\data\workroom.db` 에 덮어쓰고, `workroom.db-wal`, `-shm` 이 있으면 지우기
  3. 백업 폴더의 `files` 를 `backend\data\files` 에 복사
  4. 서버 켜기

### 직접 백업

모든 데이터는 `backend/data/` 폴더 안에 있다. **이 폴더를 통째로 복사하면 백업**이 된다.

- `workroom.db`: CSV 표·편집 기록, 보관함 목록·메모·버전 정보
- `files/`: 보관함 파일 내용. 파일 이름이 내용의 SHA-256 해시라서 같은 파일은 한 번만 저장된다.
  DB 와 짝이 맞아야 하므로 둘을 **같이** 복사·복원할 것
(서버를 끈 상태에서 복사하는 것이 안전하다 — 자동 실행 중이면 `stop.cmd` 먼저. `-wal`, `-shm` 파일이 있으면 같이 복사.)

환경변수로 위치를 바꿀 수 있다:

| 변수 | 기본값 | 설명 |
|---|---|---|
| `WORKROOM_PORT` | `8765` | 서버 포트 (`start.cmd`, `dev.cmd`, `autostart-install.cmd`, Vite 프록시가 함께 사용) |
| `WORKROOM_DB` | `backend/data/workroom.db` | DB 파일 경로 |
| `WORKROOM_FRONTEND` | `frontend/dist` | 서빙할 빌드 폴더 |
| `WORKROOM_MAX_UPLOAD` | `52428800` (50MB) | CSV 업로드 최대 바이트 |
| `WORKROOM_FILES` | `backend/data/files` | 보관함 파일 저장 폴더 |
| `WORKROOM_MAX_FILE` | `524288000` (500MB) | 보관함 업로드 최대 바이트 |
| `WORKROOM_TRASH_DAYS` | `30` | 휴지통 보관 기간 (일) |
| `WORKROOM_BACKUP_DIR` | `OneDrive\내 작업실 백업` | 자동 백업 폴더. `off` 면 백업 안 함 |
| `WORKROOM_BACKUP_KEEP` | `14` | 남길 DB 스냅샷 개수 |
| `WORKROOM_BACKUP_HOURS` | `24` | 백업 간격 (시간) |

## 구조

```
backend/
  app/
    main.py          앱 생성, 라우터 등록, 빌드된 프론트엔드 서빙
    config.py        환경변수 설정
    db.py            SQLite 연결 + 마이그레이션 (스키마)
    repo.py          모든 SQL (파일/버전 CRUD, 버전 기록 로직)
    csv_io.py        CSV 인코딩·구분자 감지, 파싱, 내보내기
    xlsx_io.py       엑셀 가져오기·내보내기 (openpyxl, 시트 목록, 강조 ↔ 셀 배경색)
    diff.py          두 표의 변경 요약 계산
    table.py         강조 색 목록, marks 모양 맞추기
    blobs.py         보관함 파일 내용 저장 (해시 이름, 중복 제거)
    docs_repo.py     문서 SQL (문서/버전/폴더, 글자 수 계산)
    docx_io.py       Word 가져오기(mammoth) / 내보내기(python-docx, 편집기 HTML → docx)
    hwpx_io.py       한/글 가져오기·내보내기 (python-hwpx). _hwpx_skeleton.py 는 빈 문서 틀 사본
    search.py        전체 검색 (표 셀·머리글, 문서 본문 글자, 보관함; 찾은 곳 앞뒤 글자 잘라 보여 주기)
    vault_repo.py    보관함 SQL (항목/버전/태그, PDF 메모지, 안 쓰는 파일 찾기, 미리보기 허용 형식)
    pdf_notes.py     PDF 페이지 수, 메모를 주석으로 넣은 사본 만들기 (pypdf)
    schemas.py       API 요청/응답 모델 (Pydantic)
    trash.py         휴지통 (목록 합치기, 복원, 완전 삭제, 기간 지난 것 정리)
    backup.py        자동 백업 (DB 스냅샷 zip, 보관함 파일 복사, 오래된 것 정리, 1시간마다 확인)
    routers/         /api/files, /api/versions, /api/docs, /api/doc-versions, /api/vault, /api/trash, /api/search 엔드포인트 (pdf_notes.py = /api/vault 의 메모지)
  run_server.py      백그라운드 실행 (자동 실행용, 로그는 data/server.log)
  tests/             pytest
frontend/
  src/
    App.tsx          상단 탭 (#/ = 표 편집, #/docs = 문서, #/vault = 파일 보관함, #/trash = 휴지통)
    pages/
      CsvEditor.tsx  표 편집 화면 상태와 동작 (열기, 업로드, 버전 저장/복원/비교)
      DocsPage.tsx   문서 화면 (목록, 자동 저장, 버전 기록·미리보기·복원). TipTap 이 무거워 따로 불러옴
      VaultPage.tsx  파일 보관함 화면 (목록, 업로드 대기열, 검색)
      TrashPage.tsx  휴지통 화면 (복원, 완전 삭제, 비우기)
    api/client.ts    표 편집 API 호출
    api/docs.ts      문서 API 호출
    api/vault.ts     보관함 API 호출 (업로드는 진행률 때문에 XMLHttpRequest)
    types.ts         API 타입 (backend/app/schemas.py 와 맞출 것)
    lib/marks.ts     강조 색 목록 (backend/app/table.py 와 맞출 것)
    hooks/
      useTable.ts    표 편집 상태 (reducer)
      useAutosave.ts 초안 자동 저장
      useToast.tsx   화면 아래 알림
      useTheme.ts    테마 선택 (html[data-theme] 과 localStorage, index.html 의 첫 화면 스크립트와 같은 키)
    components/      Sidebar, Toolbar, DataGrid, HistoryPanel, DiffDialog(변경 내역), SaveVersionDialog, VaultDetail,
                     DocEditor(TipTap 서식 편집기 + 서식 도구 막대)
    lib/tableDiff.ts 두 표의 셀 단위 차이 계산 (위치 기준)
    index.css        스타일. 색은 맨 위 :root 에 light-dark(라이트, 다크) 로 정의
```

### 데이터 모델

- `files`: 파일 하나 = 현재 편집 중인 **초안**(headers, rows, marks). 편집할 때마다 덮어씀.
  - `marks`: 셀 강조 색. rows 와 같은 모양의 2차원 배열, `''` 는 강조 없음. 허용 색은 `backend/app/table.py` 의 `MARK_COLORS`
- `versions`: `버전 저장`/업로드/복원 시점의 **스냅샷**. 직전 버전 대비 변경 요약(`summary`)도 함께 저장.
  - `kind`: `upload`(최초 업로드), `save`(직접 저장), `restore`(복원)
  - 버전 번호는 삭제해도 재사용하지 않음 (`files.version_seq`)
- 표 데이터는 JSON 문자열로 저장한다. 행·열은 위치(인덱스) 기준으로 비교한다.
- `docs` / `doc_versions`: 문서도 같은 구조. 본문은 편집기가 만든 **HTML**(그림은 base64 로 안에 포함), `chars` 는 공백 제외 글자 수
  - `kind`: `create`(새 문서), `import`(가져오기), `save`, `restore`

### API

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/files` | 파일 목록 |
| POST | `/api/files` | CSV·엑셀 업로드 (multipart `file`, 엑셀은 선택 `sheet`) → v1 생성 |
| POST | `/api/files/sheets` | 엑셀 파일의 값이 있는 시트 목록 `[{name, rows, cols}]` (multipart `file`, 저장 안 함) |
| GET | `/api/files/{id}` | 파일 + 현재 초안 |
| PUT | `/api/files/{id}/draft` | 초안 저장 `{headers, rows, marks}` |
| PATCH | `/api/files/{id}` | 이름 변경 `{name}` |
| DELETE | `/api/files/{id}` | 휴지통으로 옮김 (기록 포함) |
| GET | `/api/files/{id}/export?format=csv\|xlsx` | 현재 초안을 다운로드 (기본 csv) |
| GET | `/api/files/{id}/versions` | 버전 목록 (최신순) |
| POST | `/api/files/{id}/versions` | 현재 초안을 버전으로 저장 `{note}` |
| GET | `/api/versions/{id}` | 버전 내용 |
| POST | `/api/versions/{id}/restore` | 그 버전으로 되돌리고 `restore` 버전 기록 |
| DELETE | `/api/versions/{id}` | 버전 삭제 |
| GET | `/api/versions/{id}/export?format=csv\|xlsx` | 그 버전을 다운로드 (기본 csv) |
| GET | `/api/docs` | 문서 목록 |
| POST | `/api/docs` | 새 문서 `{name?, content?, folder_id?}` → v1 생성 |
| POST | `/api/docs/import` | Word(.docx)·한글(.hwpx, .hwp) 가져오기 (multipart `file`, 선택 `folder_id`) → 새 문서 |
| GET | `/api/docs/{id}/export?format=docx\|hwpx` | 현재 본문을 다운로드 (기본 docx) |
| GET | `/api/doc-versions/{id}/export?format=docx\|hwpx` | 그 버전을 다운로드 |
| GET | `/api/docs/{id}` | 문서 + 현재 본문 |
| PUT | `/api/docs/{id}/draft` | 본문 자동 저장 `{content}` |
| PATCH | `/api/docs/{id}` | 이름 변경 `{name}` |
| DELETE | `/api/docs/{id}` | 휴지통으로 옮김 |
| PUT | `/api/docs/{id}/folder` | 다른 폴더로 `{folder_id}` (null = 폴더 밖으로) |
| PUT | `/api/doc-layout` | 목록 순서 전체 `{folders: [폴더 id…], docs: [{id, folder_id}…]}` |
| GET / POST | `/api/doc-folders` | 폴더 목록 / 만들기 `{name}` |
| PATCH / DELETE | `/api/doc-folders/{id}` | 폴더 이름 바꾸기 `{name}` / 삭제 (안의 문서는 폴더 없음으로) |
| GET / POST | `/api/docs/{id}/versions` | 버전 목록 / 버전 저장 `{note}` |
| GET / DELETE | `/api/doc-versions/{id}` | 버전 내용 / 삭제 |
| POST | `/api/doc-versions/{id}/restore` | 그 버전으로 되돌리고 `restore` 버전 기록 |
| GET | `/api/vault/items?q=&tag=` | 보관함 목록 (`q`: 이름·메모·태그 검색, `tag`: 이 태그만) |
| GET | `/api/vault/tags` | 태그와 붙은 파일 수 `[{tag, count}]` |
| POST | `/api/vault/items` | 파일 올리기 (multipart `file`, 선택 `note`, `tags` 여러 개). 같은 이름이면 새 버전 (태그는 새 항목일 때만) |
| GET | `/api/vault/items/{id}` | 항목 + 버전 목록 |
| POST | `/api/vault/items/{id}/versions` | 이 항목에 새 버전 올리기 |
| PATCH | `/api/vault/items/{id}` | 이름·메모·태그 변경 `{name?, note?, tags?}` (tags 는 통째로 교체) |
| DELETE | `/api/vault/items/{id}` | 휴지통으로 옮김 (모든 버전 포함) |
| DELETE | `/api/vault/versions/{id}` | 버전 하나 삭제 (마지막 버전은 409) |
| GET | `/api/vault/versions/{id}/download?inline=` | 원본 다운로드 (`inline=true` 면 미리보기 가능한 형식만 브라우저에서 열기) |
| GET | `/api/vault/stats` | 항목 수, 버전 수, 디스크 사용량 (용량은 휴지통 포함) |
| GET / POST | `/api/vault/versions/{id}/notes` | PDF 메모지 목록 / 붙이기 `{page, x, y, text?, color?}` (x, y = PDF 좌표 pt) |
| PATCH / DELETE | `/api/vault/notes/{id}` | 메모 고치기 `{text?, x?, y?, page?, color?, collapsed?, width?, height?}` (크기 = 화면 px, 가로 140~800·세로 60~1200) / 지우기 |
| POST | `/api/vault/versions/{id}/notes/copy?source=` | 같은 항목의 다른 버전 메모 복사 (페이지 수가 줄었으면 마지막 페이지로) |
| GET | `/api/vault/versions/{id}/annotated` | 메모를 주석으로 넣은 PDF 다운로드 (원본은 그대로) |
| GET | `/api/trash` | 휴지통 목록 `[{kind: file\|doc\|vault, id, name, detail, deleted_at, purge_at}]` (기간 지난 것은 이때 정리) |
| POST | `/api/trash/{kind}/{id}/restore` | 복원 → `{name}` |
| DELETE | `/api/trash/{kind}/{id}` | 완전 삭제 (휴지통에 있는 것만) |
| DELETE | `/api/trash` | 휴지통 비우기 |
| GET | `/api/search?q=` | 전체 검색 → `[{kind: file\|doc\|vault, id, name, where, snippet, label, row, col}]` (종류마다 최대 20개, 한 파일의 셀은 3개까지) |
| GET | `/api/backup` | 백업 상태 (폴더, 마지막 백업, 스냅샷 수, 마지막 오류) |
| POST | `/api/backup` | 지금 백업 |
| POST | `/api/backup/selected` | 골라서 백업 `{tables: [id…], docs: [id…], vault: [id…], snapshot}` → 선택 백업 zip (+ 복원용 전체 백업) |

서버 실행 중에는 http://127.0.0.1:8765/docs 에서 API를 직접 호출해 볼 수 있다.

## 유지보수 메모

- **이름 변경 (CSV 편집기 → 내 작업실)**: 예전 이름의 데이터는 서버가 시작할 때 `backend/app/legacy.py` 가 옮긴다
  (`data/csv_viewer.db` → `workroom.db`, `CSV Viewer Backup` 폴더 → `내 작업실 백업`, 안의 zip 이름도).
  브라우저 설정(`csv-viewer:` 키)은 `frontend/index.html` 의 첫 스크립트가 `workroom:` 으로 옮긴다.
  환경변수는 `CSV_VIEWER_*` 도 계속 읽는다 (`WORKROOM_*` 가 우선).

- **휴지통**: 지우면 `files.deleted_at` / `docs.deleted_at` / `vault_items.deleted_at` 에 시각만 적는다. 새 SQL 을 짤 때
  목록·조회에는 `deleted_at IS NULL` 조건을 꼭 넣을 것 (안 넣으면 지운 항목이 보인다).
- **테스트와 백업**: 테스트는 `create_app(backup_dir=None)` 으로 만들어서 실제 백업 폴더(OneDrive)에 쓰지 않는다.
  새 테스트 픽스처를 만들 때도 꼭 `backup_dir` 를 None 이나 tmp 폴더로 줄 것.
- **DB 스키마 변경**: `backend/app/db.py` 의 `MIGRATIONS` 리스트 **끝에 새 SQL을 추가**한다. 기존 항목은 고치지 않는다.
  앱이 시작될 때 아직 적용되지 않은 것만 실행된다 (`PRAGMA user_version` 으로 추적).
- **문서 편집기에 서식 추가**: `frontend/src/components/DocEditor.tsx` 에 확장·버튼을 넣고, Word 로도 나가게 하려면
  `backend/app/docx_io.py` 와 `hwpx_io.py` 의 `_Writer.inline` / `_Writer.block` 에 그 태그를 처리하는 코드를 넣는다.
- **문서 틀 파일이 지워지는 경우**: 이 PC 에서 문서 파일(.docx, .pdf 등)이 한꺼번에 지워진 적이 있다 (정리·보안 프로그램으로 보임).
  python-docx 의 `default.docx`, python-hwpx 의 `Skeleton.hwpx` 가 지워져도 내보내기가 되도록 대비해 두었다
  (`docx_io._new_document`, `hwpx_io._ensure_skeleton`). 지워졌으면 `pip install --force-reinstall --no-deps python-docx python-hwpx` 로 되살린다.
- **보관함 미리보기 형식 추가**: `backend/app/vault_repo.py` 의 `PREVIEWABLE_TYPES`. 스크립트를 실행할 수 있는 형식
  (HTML, SVG, XML 등)은 같은 주소에서 열리면 위험하므로 넣지 않는다.
- **보관함 파일 지우기**: 버전·항목을 지울 때 다른 버전이 쓰지 않는 파일만 디스크에서 지운다
  (`vault_repo.delete_*` 가 지울 해시 목록을 돌려줌). `files/` 폴더의 파일을 직접 지우면 다운로드가 410 오류가 된다.
- **API 응답 필드 변경**: `backend/app/schemas.py` 와 `frontend/src/types.ts` 를 함께 고친다.
- **강조 색 추가/변경**: `backend/app/table.py` 의 `MARK_COLORS`, `frontend/src/lib/marks.ts`,
  `frontend/src/index.css` 의 `--mark-<이름>` 변수(`light-dark(라이트색, 다크색)`)와 `.mark-<이름>` 클래스를 함께 고친다.
- **색 바꾸기/추가**: `frontend/src/index.css` 맨 위 `:root` 의 변수만 고친다. 새 색도 `light-dark(라이트색, 다크색)` 으로 적고
  화면 곳곳에는 `var(--이름)` 으로 쓴다. (빌드할 때 Vite 가 구형 브라우저용 코드로 바꿔 주므로 dist 의 CSS 모양이 달라도 정상)
- **새 편집 동작 추가** (예: 열 이동): `frontend/src/hooks/useTable.ts` 의 `TableAction` 과 reducer에 추가하고,
  `DataGrid` 에서 `dispatch` 로 호출한다. 자동 저장은 `App.tsx` 의 `edit()` 가 알아서 예약한다.
- 큰 파일(수만 행 이상)은 편집할 때마다 표 전체를 초안으로 보내므로 느려질 수 있다. 필요하면 변경분만 보내는 방식(셀 패치 API)으로 바꾼다.
