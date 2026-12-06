# 상세 설계 명세서 (Design Specification)
## 교과용 리퀴드 글래스 설문·꼬리물기·토의 실시간 대시보드 (v3.0)

- **공식 저장소**: https://github.com/roughkyo/subject_dashboardauto
- **핵심 파일**: `apps_script/Code.gs`, `apps_script/Index.html`, `apps_script/Styles.html`, `apps_script/Scripts.html`, `apps_script/appsscript.json`
- **교과서 분석기**: `scripts/01_analyze_textbook.py`
- **선택적 AI 모델**: `gemini-3.8-flash` (API 키 미설정 시 내장 한국어 교과 NLP 엔진 기본 동작)

---

## 1. 리퀴드 글래스 디자인 시스템 (`Styles.html`)

| 요소 | 화이트모드 (`[data-theme="light"]`) | 다크모드 (`[data-theme="dark"]`) |
|---|---|---|
| **배경 캔버스** | 라임스톤 그라데이션 (`#d9dad4` + `#ebece6` / `#c9cbc4`) | 딥 차콜 그라데이션 (`#272a29` + `#454943` / `#343a37`) |
| **유리 카드 (`.glass`)** | `rgba(255,255,253,0.56)` + `blur(20px) saturate(1.45)` | `rgba(37,42,40,0.58)` + `blur(20px) saturate(1.45)` |
| **주 텍스트 / 보조** | `#141b24` / `#647182` | `#f1f5f9` / `#94a3b8` |
| **QA 카테고리 배지** | `.qa-badge-core` (`--cat-1`), `.qa-badge-followup` (`--cat-3`), `.qa-badge-discussion` (`--cat-4`) | CSS 변수 연동 자동 대비 |
| **구름 실루엣** | `rgba(255,255,255,0.72)` / 테두리 `rgba(37,99,235,0.20)` | `rgba(30,36,35,0.65)` / 테두리 `rgba(96,165,250,0.28)` |
| **타이포그래피** | `Manrope` + `Pretendard`, `tabular-nums` | 동일 |

---

## 2. 화면 구조 및 인터랙션 명세 (`Index.html` + `Scripts.html`)

### 2.1 상단 플로팅 헤더 · 툴바 · 교과서 컨텍스트 배너
- **좌측 브랜드**: `교과 수업 Insights`
- **중앙 탄성 탭 바 (`#navTabs`)**: `통합 분석` (`overview`) | `워드 클라우드` (`wordcloud`) | `엣지케이스` (`edgecases`) | `토의·군집` (`clusters`) | `전체 응답` (`cases`)
- **우측 도구**: 수동 새로고침, 5초 자동 동기화 토글(`#autoPollBtn`), `☀️ 화이트 | 🌙 다크` 세그먼트 스위치, 연동 시트 열기
- **교과서·페이지·토의 논제 배너 (`#lessonContextBanner`)**: 현재 활성 시트의 `#ctxPageRange` 배지, `#ctxTextbookName`, `#ctxLessonTopic`, `#ctxDiscussionTopic` 필을 상단에 상시 표시한다.
- **멀티 스코프 필터**: 과목/차시 드롭다운(`#courseSheetFilter`), 학년(`#gradeFilter`), 반(`#classFilter`), 사고 군집(`#clusterFilter`), 응답 깊이(`#tierFilter`), 전역 검색(`#globalSearch`).
- **액션 버튼**: `📝 새 교과·차시 폼 만들기` (`#formBuilderModal`), `구글 설문 응답하기 ↗`, `+ 응답 직접 등록` (`#addModal`).

### 2.2 주요 분석 카드 명세
1. **KPI 스파크라인 카드 4열**: 총 참여 학생(`명`) / 추출 핵심 개념(`개`) / 꼬리물기 충실도(`%`) / 엣지케이스 & 토의(`개` · `토의 %`).
2. **실시간 수업·토의 핵심 요약 카드**: 교과서 페이지·주요 개념·꼬리물기 응답률·토의 입장 분포 요약 + 대표 학생 응답 3건.
3. **구름 모양 워드 클라우드 (`7컬럼`)**: 6-로브 구름 SVG 실루엣 내부 아르키메데스 나선(`r = 4.2 * θ`) 충돌 회피 배치, 단어 클릭 시 응답 교차 필터링.
4. **사고 군집 · 토의 입장 · 개념 분포 막대 차트 (`5컬럼`)**: `군집` (`cluster`) / `토의 입장` (`stance`) / `개념` (`tools`) 3단 전환 토글 지원.
5. **✨ 엣지케이스 키워드 섹션 (`12컬럼` + 전용 탭)**: 소수(1~2명) 학생의 독창적 반례·절충 질문 키워드 조명.
6. **실시간 누적 추이 Area (`8컬럼`) + 사고 군집 도넛 (`4컬럼`)**.
7. **토의·군집 탭 (`#view-clusters`)**: 상단에 **💬 토의 문제 입장별 분포 (`#debateStancePanel`)** + **🌿 분기형 꼬리물기 질문 응답 현황 (`#followUpBranchPanel`)** 2단 패널을 배치하고, 하단에 6대 사고 군집 상세 보드(`#clusterDetailedBoard`)를 제공한다.
8. **실시간 학생 응답 카드 (`buildCaseCardHtml`)**: `item.qaPairs`를 순회하며 `[핵심 개념]`, `[꼬리물기]`, `[토의 문제]` 배지를 붙여 렌더링하며, 분기형 폼에서 학생이 거치지 않은 빈 문항은 노출하지 않는다.

---

## 3. 서버-클라이언트 API 계약 (`Code.gs ↔ Scripts.html`)

| 함수명 | 입력 파라미터 | 반환 JSON 핵심 필드 |
|---|---|---|
| `getLiveVersion()` | 없음 | `{ version, rowCount, timestamp }` |
| `getDashboardData(opts)` | `{ sheetName, grade, classNum }` | `{ spreadsheetTitle, spreadsheetUrl, formUrl, activeSheetName, availableCourses[], lessonMeta, hasGradeClass, availableGrades[], availableClasses[], selectedGrade, selectedClass, liveVersion, geminiEnabled, updatedAt, stats: { totalResponses, uniqueConcepts, uniqueTools, highUsageCount, highUsageRate, followUpRate, discussionRate, topConcepts[], topTools[], discussionStanceStats[], followUpBranchStats[], wordCloud[], edgeCaseKeywords[], clusterStats[], timeline[], executiveSummary }, clustersMeta, cases[] }` |
| `createCourseFormAndSync(cfg)` | `{ courseName, textbookName, pageRange, lessonTopic, discussionTopic, surveyTitle, surveyDesc, useGradeClass, confirmedNoGradeClass, grades[], classes[], sections[], questions[], adminPin, bypassPin }` | `{ status: 'CREATED' \| 'CONFIRM_NO_GRADE_CLASS' \| 'EXISTS' \| 'PIN_REQUIRED', form, createdTabs[] }` |
| `submitSurveyResponse(payload)` | `{ sheetName, grade, classNum, respondent, coreAnswer, followUpReason, followUpApply, discussionStance, discussionArgument, discussionCounter, link }` | 최신 `getDashboardData` 결과 |
| `syncGradeClassTabs()` | 없음 | 생성/동기화된 학년/반 탭 개수 |

---

## 4. 타 교과서·타 과목 커스터마이징 3포인트 & 재현 체크리스트
1. **`primary_data/` 파일 교체 및 분석**: 새 교과서 PDF·수업자료를 넣고 `python scripts/01_analyze_textbook.py --pages <범위> --generate-blueprint` 실행.
2. **`Code.gs` 상단 도메인 블록 수정**: `SURVEY_PROFILE`, `CONCEPT_ALIASES`, `CLUSTERS`, `PROTECTED_NOUN_END_RE`, `COMPOUND_PATTERNS`를 해당 교과 용어로 교체한 뒤 `node scripts/03_test_korean_nlp.js` 통과 확인.
3. **네이티브 시트 & 웹 앱 배포**: 새 Google 스프레드시트에 `apps_script/` 4개 파일 + `appsscript.json` 저장 → `📝 교과서 연계 분기형 구글 폼 자동 생성` 및 `⚡ 트리거 설치` 실행 → 웹 앱 배포 (`/exec`).
