# PRD (Product Requirements Document)
## 교과용 Google Forms · Sheets · Apps Script 설문·꼬리물기·토의 실시간 대시보드 (v3.0)

- **공식 저장소**: https://github.com/roughkyo/subject_dashboardauto
- **기반 저장소**: `https://github.com/roughkyo/form_dashboardauto` (교과 수업 전용 확장·전환판)
- **문서 목적**: 교사가 `primary_data/`의 교과서 PDF·수업자료와 **특정 페이지(또는 단원/주제)**를 제시하면, **① 교과서 본문·참고 URL·발문 선행 분석 → ② 페이지 맞춤 1차 핵심 개념 문항 + 이해 수준별 분기형 꼬리물기 질문(A/B/C) + 교과서 연계 토의 문제 Google Forms 자동 생성 → ③ 네이티브 Google Sheets 연동 및 학년/반 시트 탭 자동 분리 → ④ 리퀴드 글래스 실시간 대시보드(토의 입장 분포·꼬리물기 경로·구름형 워드클라우드·엣지케이스·핵심요약)** 까지 누구나 동일하게 재현·배포할 수 있는 제품 요구사항을 정의한다.

---

## 1. 제품 비전 및 핵심 원칙

1. **교과서 근거 기반 문항 설계 (Textbook-First)**: 추상적인 일반 설문을 생성하지 않고, `primary_data/`의 교과서 PDF·수업자료를 `scripts/01_analyze_textbook.py`로 먼저 추출·판독한 뒤 해당 페이지의 개념·사례·발문에 맞춘 꼬리물기 질문과 토의 문제를 구성한다.
2. **3단계 분기형 꼬리물기 + 토의 문제 일체형 구조**:
   - **1단계(핵심 개념)**: 학생이 교과서 핵심 원리에 대한 자신의 이해 수준(A: 사례 설명 가능 / B: 적용·원리 혼동 / C: 기초 용어 낯섦)을 선택한다.
   - **2단계(분기형 꼬리물기)**: 선택지에 따라 `followup_a` (심화 원리·반례), `followup_b` (오개념·혼동 지점 연결), `followup_c` (기초 용어·보충 예시 요청) 섹션으로 Google Forms 네이티브 분기한다.
   - **3단계(교과서 연계 토의 문제)**: 모든 분기가 공통 `discussion` 섹션으로 합류하여 **토의 입장(객관식) + 교과서 개념 근거 주장 + 상대 입장 질문/절충안**을 제출한다.
3. **교과서 포함 + 개인정보 차단 (Privacy-by-Design)**:
   - `primary_data/`의 교과서 PDF·수업자료는 `.gitignore`에서 제외하지 않고 저장소에 포함한다.
   - 학생 명단·명렬표·엑셀(`*명단*`, `*명렬*`, `*roster*`, `*student*`, `*.xlsx`, `*.xls`) 및 인증 토큰/키(`.env`, `*notion_image_uploads*`)는 `.gitignore`로 영구 차단하며, 백엔드는 명단 시트 없이 100% 독립 동작한다.
4. **Zero-Server / Zero-API-Cost 기본 동작**: 별도 서버나 유료 API 키 없이 Google Workspace(Forms + Sheets + Apps Script)와 내장 한국어 교과 NLP 엔진만으로 동작한다. (선택적으로 `GEMINI_API_KEY` 설정 시 `gemini-3.8-flash` 모델 고도화 지원)
5. **멀티 학급·멀티 차시 확장성**:
   - **학년/반 지원**: 학년/반 사용 시 구글 시트 내 `{과목}_{학년}_{반}` `QUERY` 탭 자동 분리 및 대시보드 상단 학년/반 필터링 제공.
   - **학년/반 미포함 재확인 게이트**: 학년/반 구분이 없으면 생성 전 반드시 1회 재확인(`CONFIRM_NO_GRADE_CLASS`)한다.
   - **과목/차시별 폼 분리**: 과목명 또는 차시명이 달라지면 기존 폼을 덮어쓰지 않고 새로운 Google Form으로 독립 생성해 `_교과수업_폼목록`에 등록한다.

---

## 2. 실전 검증 사례 (교과서 p.146~148 합성곱 신경망)

| 단계 | 입력 / 처리 | 산출 결과 (`고_인공지능 기초(김현철)_교과서.pdf` 기준) |
|---|---|---|
| **선행 분석** | `python scripts/01_analyze_textbook.py --pages 146-148 --generate-blueprint` | 인쇄 146~148쪽 ↔ PDF 149~151쪽(`+3` 오프셋) 자동 감지, 합성곱 층·커널·최대 풀링·완전 연결 계층·전이 학습·실습 URL 3종 추출 |
| **분기형 꼬리물기** | `survey_blueprint_p146-148.json` → `createCourseFormAndSync()` | 이해 수준 A(고양이 이미지 커널·풀링 역할 + 의료 전이 학습 반례) / B(최대 풀링 vs 합성곱 연산 혼동 지점) / C(낯선 CNN 용어·CNN EXPLAINER 요청) 분기 생성 |
| **토의 문제** | `discussion` 섹션 자동 합류 | 논제: *"ImageNet 사전 훈련 모델의 전이 학습을 의료 진단에 도입할 때, ILSVRC 오류율 5% 미만 정확도를 근거로 자동 진단을 확대해야 하는가?"* |

---

## 3. 목표 및 성공 지표 (KPI)

| 항목 | 목표 | 검증 기준 |
|---|---|---|
| **교과서 분석 정확도** | 인쇄 쪽수 ↔ PDF 쪽수 자동 정합 | `--pages 146-148` 실행 시 `+3` 오프셋 자동 감지, 제어문자 0건, 본문·URL·발문 추출 |
| **분기형 꼬리물기 연결** | Google Forms 네이티브 섹션 분기 | 1차 문항 선택지별 `followup_a/b/c` 분기 후 `discussion` 합류 (Mock `FormApp` 검증 통과) |
| **Sparse 응답 정합성** | 미선택 분기 빈 열 제외 | `extractStructuredQaPairs_`가 학생이 거친 5~6개 문항만 정확히 추출 |
| **실시간 반영 속도** | 제출 → 대시보드 반영 | 5초 경량 폴링, 제출 후 **≤ 5~8초** 내 토의·워드클라우드·군집 갱신 |
| **한국어 키워드 정확도** | 교과 복합명사 어근 짤림 0건 | `합성곱신경망`, `최대풀링층`, `완전연결계층`, `전이학습`, `수행평가` 등 100% 원형 보존 |

---

## 4. 기능 요구사항 (Functional Requirements)

| ID | 기능 영역 | 상세 요구사항 |
|---|---|---|
| **FR-01** | **교과서 PDF·자료 선행 분석** | `01_analyze_textbook.py`로 인쇄 쪽수 오프셋 자동 보정, `--pages`/`--topic`/`--toc` 지원, 발문·참고 URL·핵심어 추출 및 블루프린트 생성 |
| **FR-02** | **분기형 꼬리물기 폼 생성** | `createCourseFormAndSync`가 `sections[]` 기반 `PageBreakItem` 2-Pass 분기(`goToSection`, `goToAfter`)를 네이티브 구현 (`collectEmail=false`, `requireLogin=false`, 동일 Drive 폴더 이동) |
| **FR-03** | **교과서 연계 토의 문제** | 마지막 공통 섹션에 토의 입장(객관식) + 교과서 개념 근거 주장 + 상대 입장 질문/절충안 문항 포함 |
| **FR-04** | **학년/반 탭 분리 & 재확인** | 학년/반 사용 시 `{과목}_{학년}_{반}` `QUERY` 탭 자동 생성 및 `onFormSubmit` 동기화, 미포함 시 `CONFIRM_NO_GRADE_CLASS` 1회 재확인 |
| **FR-05** | **Sparse 분기 QA 동적 매핑** | `resolveColumnMap_` + `extractStructuredQaPairs_`로 분기형 다중 열을 동적 매핑하고 빈 열 제외 (기존 7열 레거시 시트도 호환) |
| **FR-06** | **토의·꼬리물기 실시간 집계** | `computeAggregations_`가 `discussionStanceStats`, `followUpBranchStats`, `followUpRate`, `discussionRate`, `lessonMeta` 산출 |
| **FR-07** | **구름 워드클라우드 & 엣지케이스** | 구름 실루엣 나선형 배치 및 소수 학생(1~2명)의 독창적 반례·질문 엣지케이스 조명 |
| **FR-08** | **리퀴드 글래스 UI & 테마/DnD** | 교과서 컨텍스트 배너, 화이트/다크모드, GSAP 탄성 탭 바, 3D 틸트, 드래그 앤 드롭 카드 재배치 |

---

## 5. 비기능 요구사항 (Non-Functional Requirements)
- **개인정보 및 보안**: `primary_data/` 교과서 자료는 추적하되 명단·명렬·`.xlsx`·인증 토큰 파일은 `.gitignore` 영구 차단, `escapeHtml`/`escapeAttr` XSS 방어, `http/https` 스킴 검증, `ADMIN_PIN` 폼 생성 보호, `GEMINI_API_KEY` Script Properties 격리.
- **성능 및 쿼터**: 5초 경량 버전 폴링(`getLiveVersion` 동적 열 해시) + 행별 MD5 v3 캐시(`분석캐시` 시트)로 중복 연산 최소화.
