"""교과서 PDF 및 수업자료(.pdf, .md, .txt)를 분석하여 페이지별 핵심 개념·발문·설문 블루프린트를 추출한다."""
from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
PRIMARY_DIR = ROOT / "primary_data"
SECONDARY_DIR = ROOT / "secondary_data"
SECONDARY_DIR.mkdir(parents=True, exist_ok=True)

STOPWORDS = {
    "있다", "있는", "있는지", "한다", "하는", "하고", "하여", "하며", "이다", "입니다", "된다", "되는",
    "수", "것", "등", "및", "또는", "그리고", "위해", "대한", "대해", "통해", "따라", "같은", "어떤",
    "어떻게", "무엇", "때", "중", "더", "잘", "매우", "가장", "가지", "경우", "부분", "내용", "예",
    "그림", "표", "단원", "확인", "다음", "아래", "위", "과정", "방법", "결과", "문제", "상황",
    "인간", "사람", "컴퓨터", "인공지능", "기계", "시스템", "생각", "날개", "달기", "이야기", "미리", "보는",
}

PROTECTED_END_RE = re.compile(
    r"(평가|교과|결과|효과|참가|추가|자료|지도|활동|기록|도구|문제|과제|주제|사례|방식|이해|적용|연계|"
    r"체계|매체|기계|설계|통계|관계|단계|환경|성찰|발표|토론|토의|협업|피드백|학습|지능|추론|탐색|"
    r"알고리즘|데이터|편향|윤리|책임|근거|반론|주장|대안|모델|신경망|분류|예측|군집|자율주행|"
    r"합성곱|풀링|계층|추출|전이|커널|비전|훈련|오류율|데이터셋|고양이)$"
)

COMPOUND_REPLACEMENTS = [
    (re.compile(r"인공\s+지능"), "인공지능"),
    (re.compile(r"인공\s+신경망"), "인공신경망"),
    (re.compile(r"합성곱\s+신경망"), "합성곱신경망"),
    (re.compile(r"합성곱\s+층"), "합성곱층"),
    (re.compile(r"합성곱\s+연산"), "합성곱연산"),
    (re.compile(r"최대\s+풀링\s+층"), "최대풀링층"),
    (re.compile(r"풀링\s+층"), "풀링층"),
    (re.compile(r"최대\s+풀링"), "최대풀링"),
    (re.compile(r"완전\s*연결\s*계층"), "완전연결계층"),
    (re.compile(r"전이\s+학습"), "전이학습"),
    (re.compile(r"특징\s+추출"), "특징추출"),
    (re.compile(r"컴퓨터\s+비전"), "컴퓨터비전"),
    (re.compile(r"사전\s+훈련"), "사전훈련"),
    (re.compile(r"객체\s+탐지"), "객체탐지"),
    (re.compile(r"기계\s+학습"), "기계학습"),
    (re.compile(r"딥\s+러닝"), "딥러닝"),
    (re.compile(r"자율\s+주행"), "자율주행"),
    (re.compile(r"튜링\s+테스트"), "튜링테스트"),
    (re.compile(r"중국어\s+방"), "중국어방"),
    (re.compile(r"데이터\s+편향"), "데이터편향"),
    (re.compile(r"탐색\s+알고리즘"), "탐색알고리즘"),
    (re.compile(r"수행\s+평가"), "수행평가"),
    (re.compile(r"형성\s+평가"), "형성평가"),
]


def resolve_input_file(file_arg: str | None) -> Path:
    """분석 대상 교과서/수업자료 파일을 찾는다."""
    if file_arg:
        candidate = Path(file_arg)
        if not candidate.is_absolute():
            cwd_cand = Path.cwd() / file_arg
            candidate = cwd_cand if cwd_cand.exists() else (ROOT / file_arg)
        if not candidate.exists():
            raise FileNotFoundError(f"대상 파일을 찾을 수 없습니다: {candidate}")
        return candidate

    search_dirs = [Path.cwd() / "primary_data", PRIMARY_DIR]
    for d in search_dirs:
        if not d.exists():
            continue
        pdfs = sorted(d.glob("*.pdf"))
        if pdfs:
            return pdfs[0]
        others = sorted(
            p for p in d.iterdir()
            if p.is_file() and p.suffix.lower() in {".md", ".txt"}
        )
        if others:
            return others[0]
    raise FileNotFoundError(f"primary_data 폴더에 분석할 PDF 또는 텍스트 파일이 없습니다: {PRIMARY_DIR}")


def detect_page_offset(doc: pymupdf.Document, scan_start: int = 5, scan_end: int = 45) -> int:
    """PDF 상·하단 라인에서 인쇄 쪽수를 탐지해 (pdf_page - printed_page) 최빈값 오프셋을 반환한다."""
    diffs: Counter[int] = Counter()
    upper = min(len(doc), scan_end)
    for idx in range(max(0, scan_start - 1), upper):
        pdf_page = idx + 1
        lines = [ln.strip() for ln in doc[idx].get_text().splitlines() if ln.strip()]
        if not lines:
            continue
        edge_lines = lines[:3] + lines[-3:]
        for ln in edge_lines:
            # 예: "14 Ⅰ. 인공지능의 이해", "15 01. 인공지능의 원리", 또는 단독 숫자 "16"
            m_lead = re.match(r"^(\d{1,3})\s+(?:[ⅠⅡⅢⅣⅤⅥ]|\d{2}\.)", ln)
            m_trail = re.search(r"(?:[ⅠⅡⅢⅣⅤⅥ]\.[^0-9]{0,20}|\d{2}\.[^0-9]{0,20})\s+(\d{1,3})$", ln)
            m_solo = re.match(r"^(\d{1,3})$", ln)
            cand = None
            if m_lead:
                cand = int(m_lead.group(1))
            elif m_trail:
                cand = int(m_trail.group(1))
            elif m_solo:
                cand = int(m_solo.group(1))

            if cand is not None and 1 <= cand <= len(doc):
                diff = pdf_page - cand
                if -10 <= diff <= 30:
                    diffs[diff] += 1

    if not diffs:
        return 0
    return diffs.most_common(1)[0][0]


def parse_pages_spec(spec: str, max_val: int) -> list[int]:
    """'14-17,20' 같은 페이지 범위 문자열을 정렬된 정수 리스트로 파싱한다."""
    pages: list[int] = []
    seen: set[int] = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a_str, b_str = part.split("-", 1)
            start = max(1, int(a_str.strip()))
            end = min(max_val, int(b_str.strip()))
            if start > end:
                start, end = end, start
            for p in range(start, end + 1):
                if p not in seen:
                    seen.add(p)
                    pages.append(p)
        else:
            p = int(part)
            if 1 <= p <= max_val and p not in seen:
                seen.add(p)
                pages.append(p)
    return pages


def clean_page_text(raw: str) -> str:
    """추출 텍스트의 제어문자, 비표준 공백과 불필요한 빈 줄을 정제한다."""
    text = raw.replace("\u2005", " ").replace("\u00a0", " ")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ue000-\uf8ff]", " ", text)
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in text.splitlines()]
    return "\n".join(ln for ln in lines if ln)


def pick_josa(word: str, pair: str = "과/와") -> str:
    """단어 마지막 글자의 받침 유무에 맞는 한국어 조사를 선택한다."""
    a, b = pair.split("/", 1)
    if not word:
        return a
    ch = word.strip()[-1]
    code = ord(ch)
    if 0xAC00 <= code <= 0xD7A3:
        return a if (code - 0xAC00) % 28 != 0 else b
    if ch.lower() in {"l", "m", "n", "r", "0", "1", "3", "6", "7", "8"}:
        return a
    return b


def extract_headings(lines: list[str]) -> list[str]:
    """단원·소단원 제목 후보를 추출한다."""
    headings: list[str] = []
    seen: set[str] = set()
    for i, ln in enumerate(lines):
        if len(ln) > 48:
            continue
        is_heading = (
            re.match(r"^(?:[ⅠⅡⅢⅣⅤⅥ]\.|0?\d+\s+|[1-9]\s+[가-힣]|[1-9]\.[1-9]|활동\s*\d+)", ln)
            or ln in {"학습 목표", "학습 요소", "생각에 날개 달기", "AI 이야기", "스스로 확인하기", "더 알아보기"}
            or (ln.startswith("[그림") or ln.startswith("<활동"))
        )
        # "01" 단독 줄 뒤에 제목이 오는 경우 결합
        if re.match(r"^\d{2}$", ln) and i > 0 and len(lines[i - 1]) <= 30:
            combined = f"{ln}. {lines[i - 1]}"
            if combined not in seen:
                seen.add(combined)
                headings.append(combined)
            continue
        if is_heading and ln not in seen:
            seen.add(ln)
            headings.append(ln)
    return headings[:10]


def extract_activity_prompts(text: str) -> list[str]:
    """교과서 내 발문(?로 끝나는 문장)과 탐구·활동·토론 키워드 문장을 추출한다."""
    prompts: list[str] = []
    seen: set[str] = set()
    normalized = re.sub(r"\n+", " ", text)
    # 문장 단위 분리 (?, ., !, 다.)
    sentences = re.split(r"(?<=[?.!])\s+|(?<=다\.)\s+", normalized)
    for sent in sentences:
        s = sent.strip()
        if len(s) < 8 or len(s) > 220:
            continue
        is_question = s.endswith("?")
        is_activity = bool(re.search(r"활동\s*\d+|더\s*알아보기|확인해\s*보자", s)) or any(
            kw in s for kw in ("생각해 보자", "토론", "토의", "활동", "탐구", "살펴보자", "이야기해 보자", "비교")
        )
        if (is_question or is_activity) and s not in seen:
            seen.add(s)
            prompts.append(s)
    return prompts[:12]


def extract_reference_urls(text: str) -> list[str]:
    """교과서 본문 내 참고 실습·시각화 URL 목록을 중복 없이 추출한다."""
    urls: list[str] = []
    seen: set[str] = set()
    for m in re.findall(r"https?://[^\s)\]>]+", text):
        cleaned_url = m.rstrip(".,;")
        if cleaned_url not in seen:
            seen.add(cleaned_url)
            urls.append(cleaned_url)
    return urls


def extract_key_terms(text: str, top_n: int = 12) -> list[str]:
    """한국어 복합명사 보호 규칙을 반영하여 페이지 핵심 용어를 추출한다."""
    norm = text
    for pat, rep in COMPOUND_REPLACEMENTS:
        norm = pat.sub(rep, norm)
    cleaned = re.sub(r"[^\w가-힣\s]", " ", norm)
    freq: Counter[str] = Counter()

    for tok in cleaned.split():
        w = re.sub(
            r"(에서부터|에서는|에서도|에서|에게서|에게|으로는|으로도|으로|부터|까지|처럼|보다|하고|하며|해서|하는|한다|했다|이다|입니다|들을|들이|들의)$",
            "",
            tok,
        )
        if not PROTECTED_END_RE.search(w):
            stripped = re.sub(r"(을|를|은|는|이|에|의|와|과|도|로|만|고|며|함)$", "", w)
            if len(stripped) >= 2:
                w = stripped
            else:
                stripped_ga = re.sub(r"가$", "", w)
                if len(w) >= 3 and len(stripped_ga) >= 2 and not stripped_ga.endswith("평"):
                    w = stripped_ga
        if len(w) < 2 or len(w) > 14 or w.isdigit():
            continue
        if w in STOPWORDS or tok in STOPWORDS:
            continue
        freq[w] += 1

    return [word for word, _ in freq.most_common(top_n)]


def extract_toc_summary(doc: pymupdf.Document) -> list[dict[str, Any]]:
    """PDF 앞부분(1~15쪽)에서 '차례' 페이지를 찾아 목차 텍스트를 반환한다."""
    toc_pages = []
    for idx in range(min(15, len(doc))):
        txt = clean_page_text(doc[idx].get_text())
        if "차례" in txt or "단원" in txt and "01" in txt:
            toc_pages.append({"pdf_page": idx + 1, "text": txt})
    return toc_pages


def search_topic_pages(doc: pymupdf.Document, keyword: str, offset: int) -> list[dict[str, Any]]:
    """교과서 전체에서 특정 키워드가 가장 많이 등장하는 상위 10페이지를 찾는다."""
    kw_lower = keyword.lower()
    hits = []
    for idx in range(len(doc)):
        txt = clean_page_text(doc[idx].get_text())
        cnt = txt.lower().count(kw_lower)
        if cnt > 0:
            pdf_page = idx + 1
            printed_page = pdf_page - offset
            lines = [ln for ln in txt.splitlines() if keyword.lower() in ln.lower()]
            hits.append({
                "printed_page": printed_page,
                "pdf_page": pdf_page,
                "count": cnt,
                "snippet": lines[0][:140] if lines else txt[:140],
            })
    hits.sort(key=lambda x: (-x["count"], x["pdf_page"]))
    return hits[:10]


def analyze_pdf_pages(
    doc: pymupdf.Document,
    target_pages: list[int],
    page_mode: str,
    offset: int,
) -> list[dict[str, Any]]:
    """지정된 페이지 범위의 텍스트·제목·발문·핵심 용어를 추출한다."""
    records = []
    for p in target_pages:
        if page_mode == "printed":
            printed_page = p
            pdf_page = p + offset
        else:
            pdf_page = p
            printed_page = p - offset

        if not (1 <= pdf_page <= len(doc)):
            continue

        cleaned = clean_page_text(doc[pdf_page - 1].get_text())
        lines = cleaned.splitlines()
        records.append({
            "printed_page": printed_page,
            "pdf_page": pdf_page,
            "headings": extract_headings(lines),
            "activity_prompts": extract_activity_prompts(cleaned),
            "reference_urls": extract_reference_urls(cleaned),
            "key_terms": extract_key_terms(cleaned),
            "text": cleaned,
        })
    return records


def analyze_text_file(path: Path) -> list[dict[str, Any]]:
    """마크다운/텍스트 수업자료 파일(.md, .txt)을 단일 섹션으로 분석한다."""
    cleaned = clean_page_text(path.read_text(encoding="utf-8"))
    lines = cleaned.splitlines()
    return [{
        "printed_page": 1,
        "pdf_page": 1,
        "headings": extract_headings(lines),
        "activity_prompts": extract_activity_prompts(cleaned),
        "reference_urls": extract_reference_urls(cleaned),
        "key_terms": extract_key_terms(cleaned, top_n=15),
        "text": cleaned,
    }]


def build_survey_blueprint(
    source_name: str,
    page_spec: str,
    records: list[dict[str, Any]],
) -> dict[str, Any]:
    """추출된 교과서 본문을 바탕으로 분기형 꼬리물기 + 토의 문제 설문 블루프린트 초안을 생성한다."""
    term_counter: Counter[str] = Counter()
    all_headings: list[str] = []
    all_prompts: list[str] = []
    all_urls: list[str] = []
    for rec in records:
        term_counter.update(rec["key_terms"])
        for h in rec["headings"]:
            if h not in all_headings:
                all_headings.append(h)
        for pr in rec["activity_prompts"]:
            if pr not in all_prompts:
                all_prompts.append(pr)
        for u in rec.get("reference_urls", []):
            if u not in all_urls:
                all_urls.append(u)

    top_terms = [w for w, _ in term_counter.most_common(10)]
    domain_terms = [t for t in top_terms if len(t) >= 3 and t not in {"이미지", "데이터", "모델", "사이트", "사용한", "사전훈련된"}]
    focus_term = domain_terms[0] if domain_terms else (top_terms[0] if top_terms else "핵심 개념")
    second_term = domain_terms[1] if len(domain_terms) > 1 else (top_terms[1] if len(top_terms) > 1 else "적용 원리")
    topic_label = all_headings[0] if all_headings else f"{source_name} p.{page_spec}"
    question_prompts = [p for p in all_prompts if p.endswith("?")]
    discussion_prompt = (
        question_prompts[0]
        if question_prompts
        else f"교과서 p.{page_spec}의 '{focus_term}'{pick_josa(focus_term, '과/와')} 관련하여, 성능·효율 중심 도입과 오류·한계에 대한 안전장치 중 무엇을 우선해야 하는가?"
    )

    return {
        "courseName": "인공지능 기초",
        "surveyTitle": f"[{page_spec}] {topic_label} 이해·꼬리물기·토의 설문",
        "textbookName": source_name,
        "pageRange": f"p.{page_spec}",
        "lessonTopic": topic_label,
        "discussionTopic": discussion_prompt,
        "topTerms": top_terms,
        "extractedPrompts": all_prompts[:8],
        "referenceUrls": all_urls,
        "useGradeClass": True,
        "grades": ["1학년", "2학년", "3학년"],
        "classes": ["1반", "2반", "3반"],
        "sections": [
            {
                "id": "core",
                "title": "1단계: 핵심 개념 확인 (분기 질문)",
                "description": f"교과서 p.{page_spec}({topic_label}) 내용을 읽고 자신의 이해 수준과 관점을 선택하세요.",
                "kind": "core",
                "questions": [
                    {
                        "title": "닉네임 (자유롭고 재치 있는 별명)",
                        "type": "text",
                        "required": True,
                    },
                    {
                        "title": f"1️⃣ [핵심 개념] 교과서 p.{page_spec}의 '{focus_term}'{pick_josa(focus_term, '과/와')} '{second_term}' 원리를 친구에게 설명할 수 있나요?",
                        "type": "multipleChoice",
                        "required": True,
                        "choices": [
                            {"label": "A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다", "goToSection": "followup_a"},
                            {"label": "B. 개념은 알겠으나 실생활 사례나 작동 원리가 헷갈린다", "goToSection": "followup_b"},
                            {"label": "C. 용어 자체가 낯설고 기초 개념부터 다시 확인이 필요하다", "goToSection": "followup_c"},
                        ],
                    },
                ],
            },
            {
                "id": "followup_a",
                "title": "2단계-A: 심화 꼬리물기 (원리 설명·비판적 확장)",
                "description": "개념을 잘 이해한 학생을 위한 꼬리물기 심화 질문입니다.",
                "kind": "followup",
                "goToAfter": "discussion",
                "questions": [
                    {
                        "title": f"2️⃣ [꼬리물기 A-1] '{focus_term}'{pick_josa(focus_term, '이/가')} 가장 잘 드러난 교과서 또는 실생활 사례와 그 작동 원리를 적어보세요.",
                        "type": "paragraph",
                        "required": True,
                    },
                    {
                        "title": f"3️⃣ [꼬리물기 A-2] 이 기술·원리가 잘못 작동하거나 한계를 보일 수 있는 반례 상황은 무엇일까요?",
                        "type": "paragraph",
                        "required": True,
                    },
                ],
            },
            {
                "id": "followup_b",
                "title": "2단계-B: 연결 꼬리물기 (개념-사례 다리 놓기)",
                "description": "헷갈리는 지점을 스스로 점검하는 꼬리물기 질문입니다.",
                "kind": "followup",
                "goToAfter": "discussion",
                "questions": [
                    {
                        "title": f"2️⃣ [꼬리물기 B-1] p.{page_spec}에서 가장 헷갈리거나 이해가 멈춘 개념·문장은 무엇인가요?",
                        "type": "text",
                        "required": True,
                    },
                    {
                        "title": "3️⃣ [꼬리물기 B-2] 그 부분이 왜 헷갈렸는지, 기존에 알고 있던 개념과 어떤 점이 다른지 적어보세요.",
                        "type": "paragraph",
                        "required": True,
                    },
                ],
            },
            {
                "id": "followup_c",
                "title": "2단계-C: 기초 진단 꼬리물기 (어휘·출발점 확인)",
                "description": "기초 개념을 다지기 위한 맞춤형 꼬리물기 질문입니다.",
                "kind": "followup",
                "goToAfter": "discussion",
                "questions": [
                    {
                        "title": f"2️⃣ [꼬리물기 C-1] p.{page_spec}에서 가장 생소했던 핵심 단어 1~2개를 고르고, 어떤 뜻일지 추측해 보세요.",
                        "type": "text",
                        "required": True,
                    },
                    {
                        "title": "3️⃣ [꼬리물기 C-2] 선생님이 수업에서 꼭 예시로 다시 설명해 주었으면 하는 부분은 무엇인가요?",
                        "type": "paragraph",
                        "required": True,
                    },
                ],
            },
            {
                "id": "discussion",
                "title": "3단계: 교과서 연계 토의 문제",
                "description": f"토의 논제: {discussion_prompt}",
                "kind": "discussion",
                "goToAfter": "SUBMIT",
                "questions": [
                    {
                        "title": "4️⃣ [토의 입장] 오늘의 교과서 토의 주제에 대한 나의 입장은 무엇인가요?",
                        "type": "multipleChoice",
                        "required": True,
                        "choices": [
                            "찬성(적극 도입·활용 우선)",
                            "조건부 찬성(안전장치·보완 전제)",
                            "신중·규제 우선(한계·위험 관리 우선)",
                        ],
                    },
                    {
                        "title": f"5️⃣ [토의 주장] 나의 입장을 뒷받침하는 근거를 교과서 p.{page_spec}의 개념을 인용해 적어보세요.",
                        "type": "paragraph",
                        "required": True,
                    },
                    {
                        "title": "6️⃣ [토의 확장] 반대 입장의 친구에게 던지고 싶은 핵심 질문이나 절충안 1가지를 제안해 보세요.",
                        "type": "paragraph",
                        "required": False,
                    },
                ],
            },
        ],
    }


def render_markdown(
    source_name: str,
    page_mode: str,
    offset: int,
    page_spec: str,
    records: list[dict[str, Any]],
) -> str:
    """추출 결과를 교사/에이전트가 읽기 쉬운 마크다운으로 포맷팅한다."""
    lines = [
        f"# 교과서 분석 추출 결과 — {source_name} (p.{page_spec})",
        "",
        f"- **분석 대상 파일**: `{source_name}`",
        f"- **페이지 기준**: `{page_mode}` (인쇄 쪽수 → PDF 쪽수 보정 오프셋: `{offset:+d}`)",
        f"- **추출 페이지 수**: {len(records)}쪽",
        "",
    ]
    for rec in records:
        lines.extend([
            f"---",
            f"## 인쇄 {rec['printed_page']}쪽 (PDF {rec['pdf_page']}쪽)",
            "",
            f"- **단원·제목 후보**: {', '.join(rec['headings']) if rec['headings'] else '없음'}",
            f"- **핵심 용어**: {', '.join(rec['key_terms']) if rec['key_terms'] else '없음'}",
            f"- **참고 실습 URL**: {', '.join(rec.get('reference_urls', [])) if rec.get('reference_urls') else '없음'}",
            "- **발문·탐구·활동 문장**:",
        ])
        if rec["activity_prompts"]:
            for pr in rec["activity_prompts"]:
                lines.append(f"  - {pr}")
        else:
            lines.append("  - (추출된 발문 없음)")
        lines.extend([
            "",
            "### 원문 텍스트",
            "```text",
            rec["text"],
            "```",
            "",
        ])
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="교과서 PDF 및 수업자료 페이지별 핵심 개념·발문 추출기")
    parser.add_argument("--file", help="분석할 PDF/MD/TXT 경로 (미지정 시 primary_data 첫 번째 PDF 사용)")
    parser.add_argument("--pages", help="추출할 페이지 범위 (예: 14-17, 14,15,17)")
    parser.add_argument("--page-mode", choices=["printed", "pdf"], default="printed", help="페이지 번호 기준 (기본: printed)")
    parser.add_argument("--offset", type=int, default=None, help="수동 페이지 오프셋 (pdf_page - printed_page)")
    parser.add_argument("--toc", action="store_true", help="목차(차례) 페이지 요약 출력")
    parser.add_argument("--topic", help="특정 키워드/주제가 등장하는 상위 10페이지 검색")
    parser.add_argument("--generate-blueprint", action="store_true", help="추출 페이지 기반 설문 블루프린트 JSON 초안 생성")
    parser.add_argument("--out-dir", default=None, help="추출 결과 저장 폴더 (미지정 시 현재 작업 폴더/secondary_data 또는 스킬 secondary_data)")
    args = parser.parse_args()

    out_dir = Path(args.out_dir) if args.out_dir else (Path.cwd() / "secondary_data" if (Path.cwd() / "primary_data").exists() else SECONDARY_DIR)
    out_dir.mkdir(parents=True, exist_ok=True)

    target_file = resolve_input_file(args.file)
    suffix = target_file.suffix.lower()

    if suffix in {".md", ".txt"}:
        records = analyze_text_file(target_file)
        spec_label = target_file.stem
        out_json = out_dir / f"textbook_extract_{spec_label}.json"
        out_md = out_dir / f"textbook_extract_{spec_label}.md"
        payload = {
            "source_file": target_file.name,
            "page_mode": "text",
            "offset": 0,
            "pages": records,
        }
        out_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        out_md.write_text(render_markdown(target_file.name, "text", 0, "1", records), encoding="utf-8")
        print(f"[OK] Saved extract: {out_json}")
        print(f"[OK] Saved markdown: {out_md}")
        if args.generate_blueprint:
            bp_path = out_dir / f"survey_blueprint_{spec_label}.json"
            bp = build_survey_blueprint(target_file.name, "1", records)
            bp_path.write_text(json.dumps(bp, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"[OK] Saved blueprint: {bp_path}")
        return

    doc = pymupdf.open(target_file)
    offset = args.offset if args.offset is not None else detect_page_offset(doc)
    print(f"[INFO] File: {target_file.name} | Total PDF pages: {len(doc)} | Page offset (pdf - printed): {offset:+d}")

    if args.toc:
        for tp in extract_toc_summary(doc):
            print(f"\n=== 목차 후보 (PDF {tp['pdf_page']}쪽) ===\n{tp['text']}")

    if args.topic:
        hits = search_topic_pages(doc, args.topic, offset)
        print(f"\n=== 주제 검색 '{args.topic}' 상위 결과 ({len(hits)}건) ===")
        for h in hits:
            print(f"- 인쇄 {h['printed_page']}쪽 (PDF {h['pdf_page']}쪽, {h['count']}회): {h['snippet']}")

    if not args.pages:
        if not args.toc and not args.topic:
            parser.print_help()
        return

    max_allowed = len(doc) if args.page_mode == "pdf" else max(1, len(doc) - offset)
    target_pages = parse_pages_spec(args.pages, max_allowed)
    records = analyze_pdf_pages(doc, target_pages, args.page_mode, offset)
    safe_spec = re.sub(r"[^0-9a-zA-Z_-]+", "_", args.pages.strip())

    out_json = out_dir / f"textbook_extract_p{safe_spec}.json"
    out_md = out_dir / f"textbook_extract_p{safe_spec}.md"
    payload = {
        "source_file": target_file.name,
        "total_pdf_pages": len(doc),
        "page_mode": args.page_mode,
        "offset": offset,
        "page_spec": args.pages,
        "pages": records,
    }
    out_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    out_md.write_text(render_markdown(target_file.name, args.page_mode, offset, args.pages, records), encoding="utf-8")
    print(f"[OK] Extracted {len(records)} pages -> {out_json}")
    print(f"[OK] Markdown summary -> {out_md}")

    if args.generate_blueprint:
        bp_path = out_dir / f"survey_blueprint_p{safe_spec}.json"
        bp = build_survey_blueprint(target_file.name, args.pages, records)
        bp_path.write_text(json.dumps(bp, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[OK] Generated blueprint -> {bp_path}")


if __name__ == "__main__":
    main()
