---
name: subject_dashboardauto_skill
description: >-
  교과서 PDF·수업자료를 먼저 분석(인쇄 쪽수 오프셋 자동 보정, 본문·발문·참고 URL·핵심 용어 추출)한 뒤
  교사가 지정한 페이지·주제에 맞춘 1차 핵심 개념 문항 → Google Forms 네이티브 분기형 꼬리물기 질문(A/B/C) →
  교과서 연계 토의 문제까지 구글 폼으로 자동 생성하고, 네이티브 구글 스프레드시트 연동(학년/반 탭 분리)과
  리퀴드 글래스 실시간 분석 대시보드(토의 입장 분포·꼬리물기 경로·구름형 워드클라우드·엣지케이스·화이트/다크모드·드래그 앤 드롭)까지
  원스톱 구축·배포하는 전역 스킬. 학교 교과 수업용(학년/반 구분 포함 + 시트 탭 자동 분리 + 대시보드 필터)과
  학년/반 미포함 통합 모드(생성 전 1회 재확인)를 모두 지원하며, 내장 한국어 교과 NLP와 선택적 gemini-3.8-flash API를 사용한다.
  트리거: 'subject_dashboardauto_skill', 'subject_dashboardauto', '교과용 설문 대시보드', '교과서 설문 대시보드',
  '교과서 PDF 분석 설문', '꼬리물기 질문 구글폼', '꼬리물기 설문 대시보드', '교과서 토의 문제 설문',
  '교과서 페이지 설문 만들어줘', '수업자료 분석해서 구글폼', '교과 설문 토의 대시보드',
  'textbook survey dashboard', 'curriculum follow-up form', 'branching google form dashboard', 'textbook discussion dashboard'.
---

# subject_dashboardauto_skill — 교과서 기반 꼬리물기·토의 설문 및 실시간 대시보드 자동화 스킬

## 0. 스킬 번들 리소스 (자체 완결형 · 크로스 에이전트 지원)
이 스킬 폴더는 **Antigravity, Claude Code, OpenAI Codex** 모두에서 동작하는 표준 Agent Skill 번들이며, 별도 외부 다운로드 없이 즉시 사용할 수 있는 모든 프로덕션 템플릿과 명세서를 포함한다.
- `agents/openai.yaml`: OpenAI Codex UI 표시명·기본 프롬프트·자동 호출 정책 메타데이터
- `scripts/01_analyze_textbook.py`: 교과서 PDF·수업자료(`.pdf`, `.md`, `.txt`) 선행 분석기 (인쇄 쪽수 ↔ PDF 쪽수 오프셋 자동 보정, 단원 제목·발문·참고 실습 URL·핵심 용어 추출, 분기형 설문 블루프린트 생성)
- `templates/Code.gs`: 백엔드 (2-Pass `PageBreakItem` 네이티브 분기형 꼬리물기·토의 폼 생성, Sparse 분기 열 동적 매핑, 학년/반 `QUERY` 탭 자동 분리, 한국어 교과 복합명사 짤림 방지 NLP, 엣지케이스 추출, `gemini-3.8-flash` 선택 연동, `ADMIN_PIN` 보안 보호)
- `templates/Index.html`, `templates/Styles.html`, `templates/Scripts.html`, `templates/appsscript.json`: 리퀴드 글래스 교과 대시보드 UI (교과서 컨텍스트 배너, 토의 입장 분포·꼬리물기 경로 패널, 구름형 워드클라우드, 엣지케이스, 화이트/다크모드, 5초 증분 폴링)
- `templates/survey_blueprint_sample_p146-148.json`: 고등학교 인공지능 기초 p.146~148(합성곱 신경망) 실전 검증 블루프린트 샘플
- `docs/PRD_실시간_설문_분석_대시보드.md`, `docs/TRD_실시간_설문_분석_대시보드.md`, `docs/DESIGN_SPEC_대시보드_설계명세서.md`
- `scripts/03_test_korean_nlp.js`: 교과 복합어 보호 + Mock `FormApp`/`SpreadsheetApp` 2-Pass 분기 드라이런 + Sparse QA·토의 집계 통합 테스트
- 공식 GitHub 저장소: `https://github.com/roughkyo/subject_dashboardauto` (스킬 전용: `https://github.com/roughkyo/subject_dashboardauto_skill`)

### 크로스 에이전트 실행 원칙 (Antigravity · Claude Code · Codex 공통)
- 특정 에이전트 전용 도구명에 의존하지 않고, 현재 활성 에이전트가 제공하는 셸(`python`, `node`, `clasp`) 및 파일/브라우저 도구를 사용한다.
- `clasp` 또는 Google Workspace MCP/CLI를 사용할 수 있으면 우선 활용하고, 없는 경우 브라우저 자동화 또는 Apps Script 편집기 안내로 이어간다.
- Google 계정 로그인·최초 OAuth `[액세스 승인]` 화면(`accounts.google.com`)이 나타나면 어떤 에이전트 환경에서도 우회하지 않고 사용자에게 직접 클릭을 요청한다.

---

## 1. 설문 유형 분기 규칙 (학년/반 구분)

### 유형 A: 교과 수업용 (학년/반 구분 포함 — 기본 권장)
- **구글 설문**: 1~2번 문항으로 `학년` (드롭다운), `반` (드롭다운)을 첫 섹션 상단에 자동 포함하고, 이어서 `닉네임` 및 3단계(핵심 개념 → 분기형 꼬리물기 → 토의 문제) 문항을 구성한다.
- **구글 시트**: 마스터 응답 시트(`설문지 응답 시트N`) 외에 Google Sheets 내부에 **`{과목명}_{학년}_{반}` 새 탭을 자동 생성**(`QUERY` 수식 실시간 분리)하고 `onFormSubmit` 트리거로 동기화한다.
- **실시간 대시보드**: `hasGradeClass: true`를 자동 감지해 상단에 **학년 필터 / 반 필터**를 활성화하며, 선택 시 KPI·핵심요약·토의 입장·구름 워드클라우드·엣지케이스·피드 전체를 해당 학년/반 기준으로 실시간 재집계한다.

### 유형 B: 학년/반 구분 없음 (통합 수업·특강·동아리)
- **필수 재확인 게이트**: 사용자가 학년/반 구분이 없는 설문을 요청하거나 학년/반 언급이 없으면, 생성 전에 **반드시 1회 재확인**한다:
  > "현재 설문에 학년/반 구분이 포함되어 있지 않습니다. 학년/반 구분 없이 전체 통합 설문으로 생성할까요?"
- **구글 설문**: 학년/반 문항 없이 `닉네임` + 3단계 문항으로 통합 구글 폼을 생성한다.
- **실시간 대시보드**: `hasGradeClass: false`가 되어 상단의 **학년/반 필터 UI가 자동으로 숨겨진다**.

---

## 2. 실행 절차 (5-Step Workflow)

### Step 1. 필수 파라미터 확인
요청에 누락된 항목만 한 번에 간결히 질문한다:
1. **과목명 또는 차시명** (예: `인공지능 기초 CNN 1차시` — 이름이 달라지면 기존 폼을 덮어쓰지 않고 **새 Google Form + 새 시트**로 독립 생성)
2. **교과서 PDF / 수업자료 경로 및 대상 페이지(또는 주제 키워드)** (예: `primary_data/고_인공지능 기초(김현철)_교과서.pdf`, `p.146~148`)
3. **설문 유형**: 학년/반 범위 포함(예: `1학년 1~3반`) vs 미포함(미포함 시 재확인)
4. **결과물을 저장할 Google Drive 폴더 URL** (선택 — 미지정 시 내 드라이브)

### Step 2. 교과서 PDF·수업자료 선행 분석 (`scripts/01_analyze_textbook.py`)
**설문 문항을 추측으로 만들지 말고 반드시 먼저 본문을 추출해 읽는다:**
```bash
python "<스킬경로>/scripts/01_analyze_textbook.py" --file "<교과서경로>" --pages 146-148 --generate-blueprint
```
- 인쇄 쪽수 ↔ PDF 쪽수 오프셋을 자동 감지하며(`--page-mode pdf` 또는 `--offset N` 수동 지정 가능), 페이지를 모를 때는 `--topic "<키워드>"`로 먼저 탐색한다.
- 생성된 추출 Markdown(`textbook_extract_p*.md`)과 블루프린트(`survey_blueprint_p*.json`)를 읽고 해당 페이지의 핵심 개념, 그림/사례, 탐구 발문, 참고 실습 URL을 파악한다.

### Step 3. 3단계 문항 정교화 및 도메인 커스터마이징 (`templates/Code.gs`)
1. 추출 본문을 바탕으로 `sections[]`를 교실 수준에 맞게 정교화한다:
   - **1단계 (`core`)**: 닉네임 + 해당 페이지 핵심 원리 이해 수준 선택(`multipleChoice` — A: 사례 설명 가능 → `followup_a`, B: 원리·적용 혼동 → `followup_b`, C: 기초 용어 낯섦 → `followup_c`)
   - **2단계 (`followup_a`, `followup_b`, `followup_c`)**: 각 수준에 맞춘 페이지 근거 꼬리물기 문항 2개씩 배치 후 `goToAfter: "discussion"`으로 합류
   - **3단계 (`discussion`)**: 해당 페이지 핵심 딜레마·발문 기반 토의 입장 선택 + 교과서 개념 근거 주장 + 반대 입장 질문/절충안
2. `templates/Code.gs` 복사 후 상단 도메인 블록을 해당 교과서 단원에 맞게 조정한다:
   - `SURVEY_PROFILE`: `brandName`, `pageTitle`, `textbookName`, `pageRange`, `lessonTopic`, `discussionTopic`
   - `CONCEPT_ALIASES`, `CLUSTERS`, `PROTECTED_NOUN_END_RE`, `COMPOUND_PATTERNS`: 해당 단원 핵심 용어·복합명사 보호 추가 (`gemini-3.8-flash` 기본 모델 유지)
3. 수정 후 `node "<스킬경로>/scripts/03_test_korean_nlp.js"`를 실행해 복합어 보호·Mock `FormApp` 2-Pass 분기·Sparse QA·토의 집계 테스트를 통과시킨다.

### Step 4. 네이티브 Google Sheets + 분기형 Google Forms 생성 및 연동
- **절대 규칙**: `.xlsx` 파일에 Apps Script나 폼을 붙이지 않는다. 반드시 **네이티브 Google Spreadsheet(`.gsheet`)** 를 새로 생성하며, 명단 시트 없이 100% 독립 작동한다.
- `createCourseFormAndSync(config)`를 통해 **`form.setCollectEmail(false)` → 학년/반·문항·2-Pass 분기 섹션 생성 → `form.setDestination(SPREADSHEET)` → `DriveApp.moveTo()` 동일 폴더 이동 → 학년/반 `QUERY` 탭 생성**을 자동 실행한다.
- 응답자 공개 설정은 `링크가 있는 모든 사용자 공개`, 식별자는 자유로운 **닉네임** 기본값을 사용한다.

### Step 5. Apps Script 저장 및 웹 앱 배포
1. 새 스프레드시트의 `[확장 프로그램] > [Apps Script]`에 `Code.gs`, `Index.html`, `Styles.html`, `Scripts.html`, `appsscript.json`을 저장한다(`clasp push` 가능 시 우선 사용, 불가 시 브라우저 편집기 사용).
2. `[배포] > [새 배포] > 유형: 웹 앱`으로 배포한다.
   - 보안 경계: Google 로그인 또는 최초 OAuth `[액세스 승인]` 팝업(`accounts.google.com`)이 나타나면 절대 우회하지 말고 사용자에게 직접 클릭을 안내한다.
   - 기존 배포 수정 시에는 반드시 `[배포 관리] > 수정 > 버전: 새 버전`으로 게시한다.

---

## 3. 보안 및 개인정보 보호 필수 체크리스트

1. **교과서 포함 + 개인정보(PII) 차단**: `primary_data/`의 교과서·수업자료는 포함하되 연수생/학생 명단·명렬표·`.xlsx`는 `.gitignore`로 영구 제외하며, 설문에서도 이메일 자동 수집을 끈다.
2. **웹 앱 폼 생성 권한 보호**: 공개 대시보드에서 외부인이 임의로 새 폼을 만들지 못하도록 스프레드시트 메뉴 `관리자 PIN 설정 (ADMIN_PIN)` 사용을 권장한다.
3. **열람 범위 최소화**: 교실 프로젝터 전용이면 웹 앱 액세스를 `나만`, 교내 공유면 `<학교 도메인> 내 모든 사용자`로 제한하는 옵션을 안내한다.
4. **XSS·API 키 보호**: 모든 응답 텍스트는 `escapeHtml`/`escapeAttr` 처리, 외부 링크는 `http/https` 스킴만 허용, `GEMINI_API_KEY`는 `PropertiesService.getScriptProperties()`에만 보관한다.

---

## 4. 최종 완료 보고 형식
작업 완료 시 사용자에게 아래 4가지 항목을 명확히 정리해 전달한다:
1. **분석한 교과서 페이지 요약 & 생성된 분기형 꼬리물기·토의 문항 구조**
2. **학생 공유용 구글 설문 응답 링크** (`viewform`)
3. **연동된 네이티브 구글 스프레드시트 링크** (학년/반 탭 포함)
4. **실시간 대시보드 웹 앱 링크** (`/exec`)
