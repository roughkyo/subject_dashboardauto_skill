# subject_dashboardauto_skill (Cross-Agent Global Skill)

- **스킬 전용 저장소**: `https://github.com/roughkyo/subject_dashboardauto_skill`
- **본 프로젝트(교과서 예제 포함) 저장소**: `https://github.com/roughkyo/subject_dashboardauto`
- **지원 에이전트**: **Antigravity · Claude Code · OpenAI Codex**

교과서 PDF·수업자료를 먼저 분석한 뒤 지정된 페이지·주제에 맞는 **1차 핵심 개념 문항 → Google Forms 네이티브 분기형 꼬리물기 질문(A/B/C) → 교과서 연계 토의 문제**를 생성하고, 네이티브 Google Sheets 학년/반 탭 분리 및 리퀴드 글래스 실시간 분석 대시보드 배포까지 원스톱으로 수행하는 전역 AI 에이전트 스킬입니다.

---

## 설치 방법 (에이전트별 1줄 명령어)

### Windows (PowerShell)
```powershell
# 1. Antigravity
git clone https://github.com/roughkyo/subject_dashboardauto_skill.git "$env:USERPROFILE\.gemini\config\skills\subject_dashboardauto_skill"

# 2. Claude Code
git clone https://github.com/roughkyo/subject_dashboardauto_skill.git "$env:USERPROFILE\.claude\skills\subject_dashboardauto_skill"

# 3. OpenAI Codex
git clone https://github.com/roughkyo/subject_dashboardauto_skill.git "$env:USERPROFILE\.codex\skills\subject_dashboardauto_skill"
```

> **단일 원본 공유(권장, Windows)**: Antigravity 경로에 한 번만 클론한 뒤 아래 정션(Junction)으로 Claude Code·Codex를 연결하면 한 곳만 업데이트해도 3개 에이전트에 동시 반영됩니다.
> ```powershell
> New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\skills\subject_dashboardauto_skill" -Target "$env:USERPROFILE\.gemini\config\skills\subject_dashboardauto_skill"
> New-Item -ItemType Junction -Path "$env:USERPROFILE\.codex\skills\subject_dashboardauto_skill" -Target "$env:USERPROFILE\.gemini\config\skills\subject_dashboardauto_skill"
> ```

### macOS / Linux
```bash
# Antigravity
git clone https://github.com/roughkyo/subject_dashboardauto_skill.git ~/.gemini/config/skills/subject_dashboardauto_skill
# Claude Code (심볼릭 링크 공유 예시)
mkdir -p ~/.claude/skills && ln -s ~/.gemini/config/skills/subject_dashboardauto_skill ~/.claude/skills/subject_dashboardauto_skill
# OpenAI Codex (심볼릭 링크 공유 예시)
mkdir -p ~/.codex/skills && ln -s ~/.gemini/config/skills/subject_dashboardauto_skill ~/.codex/skills/subject_dashboardauto_skill
```

---

## 사용 예시 (트리거 문장)

설치 후 **Antigravity / Claude Code (`/subject_dashboardauto_skill`) / Codex (`$subject_dashboardauto_skill`)** 어디서나 아래와 같이 입력하면 자동 발동합니다.

### 예시 A: 교과서 페이지 지정 + 학년/반 구분 포함
```text
subject_dashboardauto_skill로 교과서 설문 대시보드 만들어줘. [과목명: 인공지능 기초 CNN], [교과서: primary_data/고_인공지능 기초(김현철)_교과서.pdf], [페이지: p.146~148], [학년/반: 1학년 1~3반], [구글 드라이브 폴더: <URL>]
```

### 예시 B: 주제 키워드 탐색 기반 꼬리물기·토의 설문
```text
교과서 PDF 분석해서 '튜링 테스트' 페이지로 꼬리물기 질문이랑 토의 문제 구글폼 만들고 실시간 대시보드까지 배포해줘.
```

---

## 포함 구성
- `SKILL.md`: 크로스 에이전트 전역 스킬 실행 지침 및 한/영 트리거 정의
- `agents/openai.yaml`: OpenAI Codex 메타데이터 (표시명·기본 프롬프트·자동 호출 정책)
- `scripts/01_analyze_textbook.py`: 교과서 PDF·텍스트 선행 분석기 (인쇄 쪽수 오프셋 자동 보정, 발문·참고URL·핵심어 추출, 블루프린트 생성)
- `scripts/03_test_korean_nlp.js`: 교과 복합어 보호 + Mock `FormApp` 2-Pass 분기 드라이런 + Sparse QA·토의 집계 통합 테스트
- `templates/`: `Code.gs`, `Index.html`, `Styles.html`, `Scripts.html`, `appsscript.json`, `survey_blueprint_sample_p146-148.json`, `설치_및_배포_가이드.md`
- `docs/`: `PRD`, `TRD`, `DESIGN_SPEC` 3종 v3.0 표준 명세서
