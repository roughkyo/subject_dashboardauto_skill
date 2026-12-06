# TRD (Technical Requirements Document)
## 교과용 Google Forms · Sheets · Apps Script 설문·꼬리물기·토의 기술 명세서 (v3.0)

- **공식 저장소**: https://github.com/roughkyo/subject_dashboardauto
- **런타임 스택**: Python 3 + PyMuPDF (`01_analyze_textbook.py`), Google Forms (`FormApp`), Native Google Sheets (`SpreadsheetApp`), Google Apps Script (V8), HTML5/CSS3, Vanilla JS, Chart.js 4.4.3, GSAP 3.12.5

---

## 1. 전체 시스템 아키텍처

```mermaid
flowchart TB
    Teacher["교사 / 수업 설계자"] -->|"교과서 PDF + 대상 페이지(예: p.146~148)"| Analyzer["01_analyze_textbook.py\n(PyMuPDF + 오프셋 자동 보정 + URL 추출)"]
    Analyzer -->|"본문·발문·참고URL·핵심어 추출"| Blueprint["survey_blueprint_p*.json\n(1차 핵심 + 꼬리물기 A/B/C + 토의)"]
    Blueprint -->|"createCourseFormAndSync()"| FormCreate["FormApp.create() 2-Pass\nPageBreakItem 네이티브 분기"]
    FormCreate -->|"setDestination(SPREADSHEET)"| MasterSheet["마스터 응답 시트\n(설문지 응답 시트N)"]
    FormCreate -->|"11열 메타데이터 등록"| Registry["_교과수업_폼목록 시트"]
    FormCreate -->|"학년/반 QUERY 탭 자동 생성"| ClassTabs["{과목}_{학년}_{반} 탭\n(실시간 분리)"]
    Students["학생 (모바일/PC)"] -->|"이해수준별 분기 응답 + 토의 제출"| MasterSheet
    MasterSheet -->|"onFormSubmit 트리거"| ClassTabs
    MasterSheet -->|"resolveColumnMap_() + extractStructuredQaPairs_()"| Engine["내장 한국어 교과 NLP\n(+ 선택적 Gemini 3.8 Flash)"]
    Engine <-->|"행별 MD5 v3 캐시"| Cache["분석캐시 시트 & CacheService"]
    Engine -->|"5초 경량 폴링"| WebApp["리퀴드 글래스 대시보드\n(교과 배너 + 토의입장 + 꼬리물기 + 구름 WC)"]
```

---

## 2. 핵심 기술 규칙 및 구현 상세

### 2.1 교과서 PDF 선행 분석 파이프라인 (`scripts/01_analyze_textbook.py`)
- **오프셋 자동 감지 (`detect_page_offset`)**: PDF 5~45쪽 상·하단 3줄씩에서 인쇄 쪽수 패턴(`14 Ⅰ. ...`, `146 Ⅱ. ...`, 단독 숫자)을 탐지해 `pdf_page - printed_page`의 최빈값을 계산한다. (`고_인공지능 기초(김현철)_교과서.pdf` 기준 인쇄 14쪽 = PDF 17쪽, 인쇄 146쪽 = PDF 149쪽 → `offset = +3`)
- **텍스트 정제 및 추출**:
  - `clean_page_text`: 제어문자(`[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]`) 및 PUA 특수문자(`[\ue000-\uf8ff]`), 비표준 공백(`\u2005`, `\u00a0`)을 제거한다.
  - `extract_headings`, `extract_activity_prompts`, `extract_reference_urls`, `extract_key_terms`, `pick_josa`로 페이지 메타와 한국어 조사가 자연스러운 설문 블루프린트 초안을 생성한다.
- **출력 산출물**:
  - `secondary_data/textbook_extract_p<spec>.json` / `.md`
  - `secondary_data/survey_blueprint_p<spec>.json` (`courseName`, `surveyTitle`, `textbookName`, `pageRange`, `lessonTopic`, `discussionTopic`, `topTerms`, `extractedPrompts`, `referenceUrls`, `useGradeClass`, `grades`, `classes`, `sections[]`)

### 2.2 `primary_data/` 포함 및 보안 차단 정책 (`.gitignore`)
- `primary_data/`는 교과서 PDF와 수업자료 공유를 위해 `.gitignore`에서 제외하지 않고 추적한다.
- 학생 명단·명렬표·엑셀 파일(`*명단*`, `*명렬*`, `*roster*`, `*student*`, `*learner*`, `*trainee*`, `*participants*`, `*.xlsx`, `*.xls`) 및 인증 파일(`.env`, `credentials.json`, `token.json`, `.clasprc.json`), 토큰 포함 잔여 파일(`scripts/05_upload_notion_images.py`, `intermediate_results/notion_image_uploads.json`)은 `.gitignore`에서 영구 차단한다.
- `Code.gs`는 어떠한 명렬표 시트에도 의존하지 않고 100% 독립 동작한다.

### 2.3 Google Forms 2-Pass 네이티브 분기형 꼬리물기 (`createCourseFormAndSync`)
- **Google Forms API `PageBreakItem.setGoToPage` 제약 해결**:
  - Google Forms에서 섹션 `k-1` 종료 후 특정 대상(`discussion` 등)으로 점프하려면, **다음 섹션 `k`를 열기 위해 추가한 `PageBreakItem`** 에 `pb.setGoToPage(...)`를 호출해야 한다.
  - **Pass 1**: `sections[]`를 순회하며 `idx > 0`마다 `pb = form.addPageBreakItem()`을 생성해 `sectionMap[sec.id] = pb`에 등록하고, `pageBreaks.push({ idx, pb, prevSec: sections[idx - 1] })`로 직전 섹션과 연결한다. `multipleChoice`/`list` 선택지에 `goToSection`이 있으면 `branchItems`에 보관한다.
  - **Pass 2-A**: `branchItems`의 각 선택지를 `item.createChoice(label, sectionMap[targetId])`로 분기 연결한다.
  - **Pass 2-B**: `pageBreaks`를 순회하며 `prevSec.goToAfter`가 `'SUBMIT'`이면 `pb.setGoToPage(FormApp.PageNavigationType.SUBMIT)`, 대상 섹션 ID가 있으면 `pb.setGoToPage(sectionMap[prevSec.goToAfter])`로 합류 연결한다.
- **레지스트리 (`_교과수업_폼목록`, 11열)**: `courseName | formId | responderUrl | editUrl | sheetName | useGradeClass | createdAt | textbookName | pageRange | lessonTopic | discussionTopic` (기존 7열 `_과목연수_폼목록` 읽기 하위 호환 유지).
- **폴더·이메일·권한·탭**: `setCollectEmail(false)`, `setRequireLogin(false)`, `DriveApp.moveTo()` 동일 Drive 폴더 이동, `useGradeClass === false && !confirmedNoGradeClass` 시 `CONFIRM_NO_GRADE_CLASS` 반환, 학년/반 `{과목}_{학년}_{반}` `QUERY` 탭 자동 생성 및 `onFormSubmit` 설치형 트리거 지원.

### 2.4 Sparse 분기 열 동적 매핑 (`resolveColumnMap_` + `extractStructuredQaPairs_`)
- 분기형 폼은 학생마다 답하는 꼬리물기 열이 다르므로 마스터 시트(예: 14열)에 미선택 분기의 빈 셀(`""`)이 공존한다.
- `resolveColumnMap_(headerRow)`는 메타 열(`timestamp`, `grade`, `classNum`, `gradeClass`, `respondent`, `link`)을 분리한 뒤 질문 열을 `coreCols[]`, `followUpCols[]`, `discussionStanceCol`, `discussionCols[]`, `understandingCol`, `allQuestionCols[]`로 분류하며, 레거시 7열 시트도 자동 감지(`isLegacyFormat`)한다.
- `extractStructuredQaPairs_(row, headerRow, colMap)`는 `allQuestionCols` 중 **값이 비어 있지 않은 열만** `{ colIndex, header, value, category }`로 추출해 타 분기 빈 열을 자동 제외한다.
- `getLiveVersion()`은 `Math.min(Math.max(sheet.getLastColumn(), 7), 30)` 범위의 최근 3행을 MD5 해시하여 분기형 다중 열 시트 변경도 5초 폴링에서 즉시 감지한다.

---

## 3. 교과 NLP · 집계 · 캐시 알고리즘

### 3.1 교과 복합어 보호 및 개념 정규화 (`Code.gs`)
- `COMPOUND_PATTERNS`: `최대풀링층 → 풀링층 → 최대풀링` 순서를 포함해 `합성곱신경망`, `합성곱층`, `합성곱연산`, `완전연결계층`, `전이학습`, `특징추출`, `컴퓨터비전`, `사전훈련`, `인공지능`, `기계학습`, `딥러닝`, `자율주행`, `튜링테스트`, `중국어방`, `데이터편향`, `탐색알고리즘`, `찬반토론`, `수행평가`, `형성평가` 등을 선처리한다.
- `PROTECTED_NOUN_END_RE`: 교과/CNN/토의 어근(`학습|지능|추론|탐색|알고리즘|데이터|편향|윤리|책임|근거|반론|주장|대안|합성곱|풀링|계층|추출|전이|커널|비전|훈련|오류율|데이터셋|고양이|평가` 등) 보존으로 1음절 조사 오절단을 차단한다.
- `CONCEPT_ALIASES`: 23종 교과·AI 기초 핵심 개념 동의어 정규화 (`TOOL_ALIASES` alias 하위 호환 유지).
- `CLUSTERS`: 6대 교과 사고·토의 군집 (`concept`, `application`, `critical`, `discussion_pro`, `discussion_con`, `creative`).

### 3.2 토의·꼬리물기 집계 및 MD5 v3 캐시
- `computeAggregations_(cases, lessonMeta)` 산출 필드: `totalResponses`, `uniqueConcepts`, `uniqueTools`, `highUsageCount`, `highUsageRate`, `followUpRate`, `discussionRate`, `topConcepts`, `topTools`, `discussionStanceStats`, `followUpBranchStats`, `wordCloud`, `edgeCaseKeywords`, `clusterStats`, `timeline`, `executiveSummary`.
- 행 해시 키 `['v3', respondent, combinedText, discussionStance]` 기반 `분석캐시` 시트 재사용.
- 선택적 Gemini API(`GEMINI_API_KEY` 설정 시 `gemini-3.8-flash` JSON 모드, 실패 시 로컬 엔진 즉시 폴백).

---

## 4. 자동 검증 규격
1. `python scripts/01_analyze_textbook.py --pages 146-148 --generate-blueprint --topic "합성곱 신경망"` (오프셋 `+3`, 본문·URL 추출·블루프린트 검증)
2. `node scripts/03_test_korean_nlp.js` (CNN 복합어 보호 + Mock `FormApp`/`SpreadsheetApp` 2-Pass 분기 드라이런 + Sparse QA + 토의 집계 통합 검증)
3. `python scripts/02_build_survey_xlsx_and_preview.py` (로컬 프리뷰 HTML 빌드 및 JS 구문 검증)
