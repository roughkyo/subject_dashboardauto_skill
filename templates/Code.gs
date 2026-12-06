/**
 * 교과서 기반 분기형 꼬리물기 설문 · 토의 문제 & 실시간 분석 대시보드
 * Google Apps Script Backend (Code.gs)
 */

const SHEET_NAMES = {
  RESPONSES: '설문응답',
  CACHE: '분석캐시',
  FORM_REGISTRY: '_교과수업_폼목록',
  LEGACY_FORM_REGISTRY: '_과목연수_폼목록',
  META: '_대시보드메타'
};

// Gemini AI 기본 모델 설정 (Script Properties의 GEMINI_MODEL로 변경 가능)
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

// 교과 수업 도메인 프로필 (다른 교과서·단원으로 교체 시 이 블록을 우선 수정)
const SURVEY_PROFILE = {
  brandName: '교과 수업 Insights',
  pageTitle: '교과서 연계 설문·토의 실시간 Insights',
  itemUnit: '명',
  textbookName: '고_인공지능 기초(김현철)_교과서.pdf',
  pageRange: 'p.14~17',
  lessonTopic: '01. 인공지능의 원리 — 인간의 지능 vs 컴퓨터의 지능(튜링 테스트·중국어 방)',
  discussionTopic: '튜링 테스트를 통과한 인공지능은 진정으로 내용을 이해하고 생각한다고 볼 수 있는가?'
};

// 교과 수업 표준 설문 헤더 (학년/반 + 핵심 개념 + 꼬리물기 + 토의 문제)
const SURVEY_HEADERS = [
  '타임스탬프',
  '학년',
  '반',
  '닉네임',
  '1️⃣ [핵심 개념] 교과서 핵심 원리 이해 수준 선택',
  '2️⃣ [꼬리물기] 선택한 이유와 교과서 개념 근거',
  '3️⃣ [꼬리물기 심화] 실생활 사례 또는 헷갈린 지점',
  '4️⃣ [토의 입장] 교과서 연계 토의 논제에 대한 나의 입장',
  '5️⃣ [토의 주장] 나의 주장과 교과서 개념 근거',
  '6️⃣ [토의 확장] 반대 입장에 대한 질문 또는 절충안'
];

// 교과 수업 대표 예시 행 (고_인공지능 기초 p.14~17 기준)
const EXAMPLE_ROW = [
  new Date(),
  '1학년',
  '1반',
  '튜링탐구자',
  'A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다',
  '인간 지능은 인식·추론·학습·예측·문제해결·생성이 유기적으로 연결되며, 컴퓨터는 튜링 테스트로 모방 여부를 검증함.',
  '음성 비서가 질문을 잘 답하지만 중국어 방 사고 실험처럼 진짜 의미를 이해하는지는 한계가 있다고 생각함.',
  '신중·규제 우선(한계·위험 관리 우선)',
  '존 설의 중국어 방 논증처럼 규칙표에 따라 대답을 출력할 뿐 의미 이해가 없으므로 튜링 테스트 통과만으로 지능 보유를 단정할 수 없음.',
  '만약 방 안의 규칙이 아니라 실제 물리 환경과 상호작용하며 경험을 학습한다면 이해했다고 볼 수 있을까?'
];

// 교과서 핵심 개념 정규화 매핑 사전 (다른 교과서 적용 시 해당 교과 용어로 교체)
const CONCEPT_ALIASES = [
  { canonical: '인공지능', patterns: ['인공지능', '인공 지능', 'ai'] },
  { canonical: '인간 지능', patterns: ['인간 지능', '인간지능', '세부 지능'] },
  { canonical: '튜링 테스트', patterns: ['튜링 테스트', '튜링테스트', '이미테이션 게임', '모방 게임'] },
  { canonical: '중국어 방', patterns: ['중국어 방', '중국어방', '존 설', '사고 실험'] },
  { canonical: '기계학습', patterns: ['기계학습', '기계 학습', '머신러닝', 'machine learning'] },
  { canonical: '딥러닝', patterns: ['딥러닝', '딥 러닝', '신경망', 'deep learning'] },
  { canonical: '탐색 알고리즘', patterns: ['탐색', '탐색 알고리즘', '탐색알고리즘', '너비 우선', '깊이 우선', '휴리스틱'] },
  { canonical: '지식 표현·추론', patterns: ['지식 표현', '추론', '규칙 기반', '의미망', '프레임'] },
  { canonical: '인식·예측', patterns: ['인식', '예측', '분별', '패턴'] },
  { canonical: '문제 해결', patterns: ['문제 해결', '문제해결', '의사 결정', '의사결정'] },
  { canonical: '자율주행', patterns: ['자율주행', '자율 주행', '자율주행 자동차'] },
  { canonical: '데이터 편향', patterns: ['편향', '데이터 편향', '데이터편향', '알고리즘 편향'] },
  { canonical: '분류·군집', patterns: ['분류', '군집', '군집화', '회귀'] },
  { canonical: '생성형 AI', patterns: ['생성형', 'chatgpt', 'gemini', '프롬프트', 'llm'] },
  { canonical: 'AI 윤리·책임', patterns: ['윤리', '책임', '규제', '안전장치', '저작권', '개인정보', '오류'] },
  { canonical: '의미 이해·모방', patterns: ['의미 이해', '진정한 이해', '모방', '흉내', '자아', '의식'] },
  { canonical: '합성곱 신경망(CNN)', patterns: ['합성곱 신경망', '합성곱신경망', 'cnn', 'convolutional'] },
  { canonical: '합성곱 층·커널', patterns: ['합성곱 층', '합성곱층', '합성곱 연산', '합성곱연산', '커널', 'kernel', '필터'] },
  { canonical: '풀링 층(Max Pooling)', patterns: ['풀링 층', '풀링층', '최대 풀링', '최대풀링', 'max pooling', 'max_pool'] },
  { canonical: '완전 연결 계층', patterns: ['완전 연결 계층', '완전연결계층', 'fully connected'] },
  { canonical: '특징 추출', patterns: ['특징 추출', '특징추출', 'feature extraction'] },
  { canonical: '전이 학습·사전 훈련', patterns: ['전이 학습', '전이학습', 'transfer learning', '사전 훈련', '사전훈련', 'imagenet', 'vgg', 'resnet'] },
  { canonical: '컴퓨터 비전', patterns: ['컴퓨터 비전', '컴퓨터비전', '이미지 인식', '객체 탐지', 'rgb'] }
];
// 하위 호환 alias 유지
const TOOL_ALIASES = CONCEPT_ALIASES;

// 6대 교과 사고·토의 의미 군집(Cluster) 정의
const CLUSTERS = [
  {
    id: 'concept',
    name: '핵심 개념·원리 이해',
    shortName: '개념·원리',
    color: '#2563EB',
    bg: '#EFF6FF',
    description: '교과서 본문의 핵심 용어, 지능의 요소, 튜링 테스트 등 원리 정리',
    keywords: ['지능', '원리', '튜링', '테스트', '추론', '인식', '학습', '예측', '탐색', '지식', '규칙', '이해', '개념', '정의']
  },
  {
    id: 'application',
    name: '실생활 적용·사례 연결',
    shortName: '실생활·적용',
    color: '#0EA5E9',
    bg: '#F0F9FF',
    description: '자율주행, 음성비서, 추천 시스템 등 실생활 AI 사례와의 연결',
    keywords: ['실생활', '사례', '자율주행', '자동차', '추천', '음성', '번역', '식물', '서비스', '활용', '적용', '의료', '일상']
  },
  {
    id: 'critical',
    name: '비판적 사고·윤리·한계',
    shortName: '비판·한계',
    color: '#EC4899',
    bg: '#FDF2F8',
    description: '중국어 방 사고 실험, 모방의 한계, 오류·편향·책임에 대한 비판적 점검',
    keywords: ['중국어방', '사고실험', '존설', '한계', '모방', '흉내', '오류', '편향', '윤리', '책임', '위험', '검증', '구분']
  },
  {
    id: 'discussion_pro',
    name: '토의: 찬성·적극 활용',
    shortName: '토의·찬성',
    color: '#10B981',
    bg: '#ECFDF5',
    description: '기술 발전과 기능적 지능 수행을 긍정적으로 평가하는 토의 논증',
    keywords: ['찬성', '적극', '도입', '효율', '발전', '인정', '기능적', '유용', '성능', '통과', '해결']
  },
  {
    id: 'discussion_con',
    name: '토의: 신중·규제·우려',
    shortName: '토의·신중',
    color: '#F59E0B',
    bg: '#FFFBEB',
    description: '안전장치·인간 감독·규제 및 진정한 이해 부족을 강조하는 신중 논증',
    keywords: ['신중', '규제', '우려', '반대', '안전장치', '통제', '감독', '부족', '단정', '의존', '기준']
  },
  {
    id: 'creative',
    name: '창의적 대안·절충 탐구',
    shortName: '대안·절충',
    color: '#6366F1',
    bg: '#EEF2FF',
    description: '양측 입장의 절충안, 새로운 평가 기준, 후속 탐구 질문 제시',
    keywords: ['절충', '대안', '보완', '조건부', '새로운', '질문', '기준', '협업', '공존', '제안', '개선']
  }
];

// 한국어 불용어 목록
const STOPWORDS = new Set([
  '있는', '있음', '있습니다', '있고', '있어', '있는지', '하는', '하고', '합니다', '함', '함께', '했음', '하였다', '했습니다',
  '생각', '생각함', '생각한다', '생각합니다', '느낌', '같다', '같음', '것이다', '때문이다', '보인다',
  '통해', '위해', '대한', '대해', '관련', '매우', '정말', '아주', '자주', '항상', '계속', '지금', '현재',
  '경우', '때문', '정도', '내용', '부분', '가지', '것을', '것이', '것은', '것', '등', '및', '또는', '그리고',
  '할', '때', '수', '중', '더', '잘', '많이', '모두', '모든', '직접', '이후', '이전', '결과', '상황', '구체적으로',
  '없음', '해당', '가능', '도움', '효과', '진행', '진행함', '적어주세요', '선택', '이유', '근거', '질문', '입장',
  '간단한', '간단히', '자연스러운', '다듬', '바탕', '제공', '평상시', '준비', '쉽게', '빠르게', '다양한', '여러', '교과서'
]);

// 1음절 조사 제거 시 절대 자르면 안 되는 명사 어근 보호 패턴
const PROTECTED_NOUN_END_RE = /(평가|교과|결과|효과|참가|추가|전문가|작가|국가|자료|지도|활동|기록|도구|문제|과제|주제|사례|방식|이해|적용|연계|체계|매체|기계|설계|통계|관계|단계|환경|성찰|발표|토론|토의|협업|피드백|포트폴리오|코딩|어플|해커톤|워크숍|갤러리|학습지|글쓰기|말하기|읽기|쓰기|이야기|자동화|시각화|개별화|교과서|루브릭|학습|지능|추론|탐색|알고리즘|데이터|편향|윤리|책임|근거|반론|주장|대안|모델|신경망|분류|예측|군집|자율주행|기계학습|딥러닝|모방|사고|실험|규칙|판단|합성곱|풀링|계층|추출|전이|커널|비전|훈련|오류율|데이터셋|고양이)$/;

// 띄어쓰기 복합어 정규화 사전
const COMPOUND_PATTERNS = [
  [/인공\s+지능/g, '인공지능'],
  [/인공\s+신경망/g, '인공신경망'],
  [/합성곱\s+신경망/g, '합성곱신경망'],
  [/합성곱\s+층/g, '합성곱층'],
  [/합성곱\s+연산/g, '합성곱연산'],
  [/최대\s+풀링\s+층/g, '최대풀링층'],
  [/풀링\s+층/g, '풀링층'],
  [/최대\s+풀링/g, '최대풀링'],
  [/완전\s*연결\s*계층/g, '완전연결계층'],
  [/전이\s+학습/g, '전이학습'],
  [/특징\s+추출/g, '특징추출'],
  [/컴퓨터\s+비전/g, '컴퓨터비전'],
  [/사전\s+훈련/g, '사전훈련'],
  [/객체\s+탐지/g, '객체탐지'],
  [/기계\s+학습/g, '기계학습'],
  [/딥\s+러닝/g, '딥러닝'],
  [/자율\s+주행/g, '자율주행'],
  [/튜링\s+테스트/g, '튜링테스트'],
  [/중국어\s+방/g, '중국어방'],
  [/사고\s+실험/g, '사고실험'],
  [/데이터\s+편향/g, '데이터편향'],
  [/탐색\s+알고리즘/g, '탐색알고리즘'],
  [/찬반\s+토론/g, '찬반토론'],
  [/모둠\s+토의/g, '모둠토의'],
  [/비판적\s+사고/g, '비판적사고'],
  [/문제\s+해결/g, '문제해결'],
  [/의미\s+이해/g, '의미이해'],
  [/수행\s+평가/g, '수행평가'],
  [/형성\s+평가/g, '형성평가'],
  [/동료\s+평가/g, '동료평가'],
  [/자기\s+평가/g, '자기평가'],
  [/과정\s*중심\s*평가/g, '과정중심평가'],
  [/바이브\s+코딩/g, '바이브코딩'],
  [/학생\s+활동\s*기록/g, '학생활동기록'],
  [/AI\s*디지털\s*교과서/gi, 'AI디지털교과서'],
  [/구글\s*스프레드\s*시트/g, '구글스프레드시트']
];

/**
 * 스프레드시트 열릴 때 커스텀 메뉴 생성
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📘 교과 설문·토의 대시보드')
    .addItem('🚀 실시간 대시보드 열기 (사이드/모달)', 'openDashboardModal')
    .addItem('🌐 웹앱 배포 안내 및 URL 확인', 'showWebAppGuide')
    .addSeparator()
    .addItem('📝 교과서 연계 분기형 구글 폼 자동 생성', 'openFormCreatorPrompt')
    .addItem('📑 학년/반별 시트 탭 자동 생성·동기화', 'syncGradeClassTabs')
    .addItem('⚡ 폼 제출 시 학년/반 자동 분배 트리거 설치', 'installFormSubmitTrigger')
    .addSeparator()
    .addItem('📋 교과 설문 시트 초기 세팅 (양식 생성)', 'setupSurveySpreadsheet')
    .addItem('🧪 테스트용 학생 응답 샘플 8건 추가', 'seedSampleResponses')
    .addItem('🔄 분석 캐시 전체 재계산', 'rebuildAnalysisCache')
    .addSeparator()
    .addItem('🤖 Gemini API 키 설정 (3.8-flash, 선택사항)', 'promptGeminiApiKey')
    .addItem('🔐 관리자 PIN 설정 (웹앱 폼 생성 보호)', 'promptAdminPin')
    .addToUi();
}

/**
 * 등록된 교과/수업 응답 시트 목록 조회 (명단 없이 독립 동작)
 */
function listResponseSheets_(ss) {
  const registry = loadFormRegistry_(ss);
  const regBySheet = {};
  registry.forEach(r => { if (r.sheetName) regBySheet[r.sheetName] = r; });

  const sheets = ss.getSheets();
  const result = [];
  sheets.forEach(s => {
    const name = s.getName();
    if (
      name === SHEET_NAMES.CACHE ||
      name === SHEET_NAMES.FORM_REGISTRY ||
      name === SHEET_NAMES.LEGACY_FORM_REGISTRY ||
      name === SHEET_NAMES.META
    ) return;

    if (name.indexOf('설문지 응답') === 0 || name.indexOf('Form Responses') === 0 || name === SHEET_NAMES.RESPONSES || regBySheet[name]) {
      const reg = regBySheet[name];
      result.push({
        sheetName: name,
        courseName: reg ? reg.courseName : name,
        formUrl: reg ? reg.responderUrl : '',
        useGradeClass: reg ? reg.useGradeClass : false,
        textbookName: reg ? reg.textbookName : SURVEY_PROFILE.textbookName,
        pageRange: reg ? reg.pageRange : SURVEY_PROFILE.pageRange,
        lessonTopic: reg ? reg.lessonTopic : SURVEY_PROFILE.lessonTopic,
        discussionTopic: reg ? reg.discussionTopic : SURVEY_PROFILE.discussionTopic
      });
    }
  });
  return result;
}

/**
 * Google Forms 연동 응답 시트 자동 탐색
 */
function getResponseSheet_(ss, preferredSheetName) {
  if (preferredSheetName) {
    const exact = ss.getSheetByName(preferredSheetName);
    if (exact) return exact;
  }
  const sheets = ss.getSheets();
  for (let i = sheets.length - 1; i >= 0; i--) {
    const name = sheets[i].getName();
    if (name.indexOf('설문지 응답') === 0 || name.indexOf('Form Responses') === 0) {
      return sheets[i];
    }
  }
  return ss.getSheetByName(SHEET_NAMES.RESPONSES);
}

/**
 * 1행 헤더 기반 동적 컬럼 매핑 (분기형 다중 꼬리물기·토의·레거시 7열 모두 호환)
 */
function resolveColumnMap_(headerRow) {
  const map = {
    timestamp: 0,
    grade: -1,
    classNum: -1,
    gradeClass: -1,
    respondent: -1,
    link: -1,
    // 교과용 다중 컬럼 분류
    coreCols: [],
    followUpCols: [],
    discussionStanceCol: -1,
    discussionCols: [],
    understandingCol: -1,
    allQuestionCols: [],
    // 하위 호환용 레거시 단일 인덱스
    tools: -1,
    situation: -1,
    details: -1,
    status: -1,
    isLegacyFormat: false
  };

  const headers = (headerRow || []).map(h => String(h || '').trim());
  const metaCols = new Set();

  headers.forEach((h, i) => {
    const lower = h.toLowerCase();
    if (i === 0 && (/타임스탬프|timestamp|일시/.test(lower) || !h)) {
      map.timestamp = i;
      metaCols.add(i);
      return;
    }
    if (map.gradeClass < 0 && /학년\s*[/·-]\s*반|학급|분반/.test(lower)) {
      map.gradeClass = i;
      metaCols.add(i);
      return;
    }
    if (map.grade < 0 && /^학년|학년\s*\(/.test(lower)) {
      map.grade = i;
      metaCols.add(i);
      return;
    }
    if (map.classNum < 0 && /^반$|반\s*\(|학급명|몇\s*반/.test(lower)) {
      map.classNum = i;
      metaCols.add(i);
      return;
    }
    if (map.respondent < 0 && /닉네임|성명|이름|학교|작성자|응답자|학생/.test(lower) && !/도구|질문/.test(lower)) {
      map.respondent = i;
      metaCols.add(i);
      return;
    }
    if (map.link < 0 && /링크|url|참고자료|첨부|5️⃣/.test(lower) && !/토의|꼬리/.test(lower)) {
      map.link = i;
      metaCols.add(i);
      return;
    }
  });

  // 질문 열 분류
  headers.forEach((h, i) => {
    if (metaCols.has(i) || !h) return;
    const lower = h.toLowerCase();
    map.allQuestionCols.push(i);

    // 레거시 폼 호환 감지
    if (/자주 사용하는|ai \/ 디지털 도구/.test(lower)) { map.tools = i; map.isLegacyFormat = true; }
    if (map.situation < 0 && /어떤 상황에서/.test(lower)) map.situation = i;
    if (map.details < 0 && /구체적으로 어떻게 활용/.test(lower)) map.details = i;
    if (map.status < 0 && /지금은 잘 활용/.test(lower)) map.status = i;

    if (/\[?토의\s*입장\]?|찬반|입장\s*선택|토론\s*입장|4️⃣/.test(lower)) {
      if (map.discussionStanceCol < 0) map.discussionStanceCol = i;
      map.discussionCols.push(i);
      return;
    }
    if (/토의|토론|주장|반론|절충|딜레마|반대\s*입장|5️⃣|6️⃣/.test(lower)) {
      map.discussionCols.push(i);
      return;
    }
    if (/꼬리|심화|근거|이유|왜|반례|헷갈|적용|사례|분기|2️⃣|3️⃣/.test(lower)) {
      map.followUpCols.push(i);
      return;
    }
    if (/핵심|개념|원리|이해|1차|선택|1️⃣/.test(lower)) {
      map.coreCols.push(i);
      if (map.understandingCol < 0 && /이해|수준/.test(lower)) map.understandingCol = i;
      return;
    }
    map.followUpCols.push(i);
  });

  // 폴백: 헤더 인식이 안 된 경우
  const offset = (map.grade >= 0 ? 1 : 0) + (map.classNum >= 0 ? 1 : 0) + (map.gradeClass >= 0 ? 1 : 0);
  if (map.respondent < 0) map.respondent = Math.min(1 + offset, Math.max(1, headers.length - 1));
  if (map.coreCols.length === 0 && map.allQuestionCols.length > 0) {
    map.coreCols.push(map.allQuestionCols[0]);
  }
  if (map.tools < 0) map.tools = map.coreCols[0] !== undefined ? map.coreCols[0] : (2 + offset);
  if (map.situation < 0) map.situation = map.followUpCols[0] !== undefined ? map.followUpCols[0] : (3 + offset);
  if (map.details < 0) map.details = map.discussionCols[0] !== undefined ? map.discussionCols[0] : (4 + offset);
  if (map.status < 0) map.status = map.understandingCol >= 0 ? map.understandingCol : (5 + offset);

  return map;
}

/**
 * 한 행에서 비어 있지 않은 질문-응답 쌍을 카테고리별로 추출 (분기형 폼 빈 열 자동 제외)
 */
function extractStructuredQaPairs_(row, headerRow, colMap) {
  const pairs = [];
  const coreSet = new Set(colMap.coreCols || []);
  const followSet = new Set(colMap.followUpCols || []);
  const discSet = new Set(colMap.discussionCols || []);

  (colMap.allQuestionCols || []).forEach(colIdx => {
    const rawVal = row[colIdx];
    const val = String(rawVal === null || rawVal === undefined ? '' : rawVal).trim();
    if (!val) return; // 학생이 거치지 않은 다른 분기 열은 건너뜀

    const header = String(headerRow[colIdx] || `문항 ${colIdx}`).trim();
    let category = 'extra';
    if (colIdx === colMap.discussionStanceCol || discSet.has(colIdx)) category = 'discussion';
    else if (followSet.has(colIdx)) category = 'followup';
    else if (coreSet.has(colIdx)) category = 'core';

    pairs.push({
      colIndex: colIdx,
      header: header,
      value: val,
      category: category
    });
  });

  return pairs;
}

/**
 * 교과/수업별 폼 레지스트리 읽기·저장 (7열 레거시 + 11열 교과 확장 호환)
 */
function loadFormRegistry_(ss) {
  const s = ss.getSheetByName(SHEET_NAMES.FORM_REGISTRY) || ss.getSheetByName(SHEET_NAMES.LEGACY_FORM_REGISTRY);
  if (!s || s.getLastRow() < 2) return [];
  const cols = Math.max(7, Math.min(11, s.getLastColumn()));
  const rows = s.getRange(2, 1, s.getLastRow() - 1, cols).getValues();
  return rows.filter(r => r[0]).map(r => ({
    courseName: String(r[0] || '').trim(),
    formId: String(r[1] || '').trim(),
    responderUrl: String(r[2] || '').trim(),
    editUrl: String(r[3] || '').trim(),
    sheetName: String(r[4] || '').trim(),
    useGradeClass: String(r[5] || '').trim() === 'Y',
    createdAt: String(r[6] || '').trim(),
    textbookName: String(r[7] || SURVEY_PROFILE.textbookName).trim(),
    pageRange: String(r[8] || SURVEY_PROFILE.pageRange).trim(),
    lessonTopic: String(r[9] || SURVEY_PROFILE.lessonTopic).trim(),
    discussionTopic: String(r[10] || SURVEY_PROFILE.discussionTopic).trim()
  }));
}

function appendFormRegistry_(ss, entry) {
  const s = ensureHelperSheet_(ss, SHEET_NAMES.FORM_REGISTRY, [
    'courseName', 'formId', 'responderUrl', 'editUrl', 'sheetName',
    'useGradeClass', 'createdAt', 'textbookName', 'pageRange', 'lessonTopic', 'discussionTopic'
  ]);
  s.appendRow([
    entry.courseName,
    entry.formId,
    entry.responderUrl,
    entry.editUrl,
    entry.sheetName,
    entry.useGradeClass ? 'Y' : 'N',
    new Date().toISOString(),
    entry.textbookName || '',
    entry.pageRange || '',
    entry.lessonTopic || '',
    entry.discussionTopic || ''
  ]);
}

/**
 * 교과서 기반 기본 분기형(꼬리물기 + 토의 문제) 섹션 스펙 생성기
 */
function buildDefaultCurriculumSections_(config) {
  const pageRange = String(config.pageRange || SURVEY_PROFILE.pageRange).trim();
  const lessonTopic = String(config.lessonTopic || SURVEY_PROFILE.lessonTopic).trim();
  const discussionTopic = String(config.discussionTopic || SURVEY_PROFILE.discussionTopic).trim();

  return [
    {
      id: 'core',
      title: '1단계: 교과서 핵심 개념 확인',
      description: `교과서 ${pageRange} (${lessonTopic}) 내용을 바탕으로 나의 이해 수준을 선택하세요.`,
      kind: 'core',
      questions: [
        { title: '닉네임 (자유롭고 재치 있는 별명)', type: 'text', required: true },
        {
          title: `1️⃣ [핵심 개념] 교과서 ${pageRange} (${lessonTopic})의 핵심 원리를 스스로 설명할 수 있나요?`,
          type: 'multipleChoice',
          required: true,
          choices: [
            { label: 'A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다', goToSection: 'followup_a' },
            { label: 'B. 개념은 알겠으나 실생활 적용이나 작동 원리가 헷갈린다', goToSection: 'followup_b' },
            { label: 'C. 용어가 낯설어 기초 개념부터 다시 확인이 필요하다', goToSection: 'followup_c' }
          ]
        }
      ]
    },
    {
      id: 'followup_a',
      title: '2단계-A: 심화 꼬리물기 (원리 설명·비판적 반례)',
      description: '핵심 원리를 이해한 학생을 위한 꼬리물기 심화 질문입니다.',
      kind: 'followup',
      goToAfter: 'discussion',
      questions: [
        { title: `2️⃣ [꼬리물기 A-1] ${pageRange}의 핵심 원리가 가장 잘 드러나는 사례와 작동 이유를 적어보세요.`, type: 'paragraph', required: true },
        { title: '3️⃣ [꼬리물기 A-2] 반대로 이 원리가 한계를 보이거나 오작동할 수 있는 반례 상황은 무엇일까요?', type: 'paragraph', required: true }
      ]
    },
    {
      id: 'followup_b',
      title: '2단계-B: 연결 꼬리물기 (오개념 점검·질문)',
      description: '이해가 막히는 지점을 연결하는 꼬리물기 질문입니다.',
      kind: 'followup',
      goToAfter: 'discussion',
      questions: [
        { title: `2️⃣ [꼬리물기 B-1] ${pageRange}에서 가장 헷갈렸던 개념이나 문장은 무엇인가요?`, type: 'text', required: true },
        { title: '3️⃣ [꼬리물기 B-2] 왜 그 부분이 헷갈렸는지, 기존에 알고 있던 개념과 어떤 차이가 있는지 적어보세요.', type: 'paragraph', required: true }
      ]
    },
    {
      id: 'followup_c',
      title: '2단계-C: 기초 진단 꼬리물기 (어휘·출발점 확인)',
      description: '기초 개념을 다지기 위한 맞춤형 꼬리물기 질문입니다.',
      kind: 'followup',
      goToAfter: 'discussion',
      questions: [
        { title: `2️⃣ [꼬리물기 C-1] ${pageRange}에서 처음 본 낯선 용어 1~2개를 적고 뜻을 추측해 보세요.`, type: 'text', required: true },
        { title: '3️⃣ [꼬리물기 C-2] 선생님이 수업 중 어떤 예시로 다시 설명해 주면 이해가 쉬울까요?', type: 'paragraph', required: true }
      ]
    },
    {
      id: 'discussion',
      title: '3단계: 교과서 연계 토의 문제',
      description: `토의 논제: ${discussionTopic}`,
      kind: 'discussion',
      goToAfter: 'SUBMIT',
      questions: [
        {
          title: `4️⃣ [토의 입장] "${discussionTopic}"에 대한 나의 입장은?`,
          type: 'multipleChoice',
          required: true,
          choices: [
            '찬성(적극 인정·도입 우선)',
            '조건부 찬성(안전장치·기준 보완)',
            '신중·규제 우선(한계·위험 관리 우선)'
          ]
        },
        { title: `5️⃣ [토의 주장] 나의 입장을 뒷받침하는 근거를 교과서 ${pageRange} 개념을 인용해 적어보세요.`, type: 'paragraph', required: true },
        { title: '6️⃣ [토의 확장] 반대 입장의 친구에게 던지고 싶은 질문 또는 절충안을 제안해 보세요.', type: 'paragraph', required: false }
      ]
    }
  ];
}

/**
 * 과목/차시 기준 새 Google Form 생성 — 웹앱 진입점 (클라이언트 bypass 불가, 관리자 인증 필수)
 */
function createCourseFormAndSync(config) {
  const cfg = config || {};
  if (!isAdminAuthorized_(cfg)) {
    return {
      status: 'PIN_REQUIRED',
      message: '관리자 인증(PIN)이 필요합니다. 스프레드시트 메뉴에서 설정한 관리자 PIN으로 먼저 잠금을 해제해 주세요.'
    };
  }
  return createCourseFormInternal_(cfg);
}

/**
 * 내부 전용 폼 생성 엔진 (언더스코어 접미사로 클라이언트 google.script.run 직접 호출 원천 차단)
 */
function createCourseFormInternal_(config) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const courseName = String(config.courseName || '').trim();
  const textbookName = String(config.textbookName || SURVEY_PROFILE.textbookName).trim();
  const pageRange = String(config.pageRange || SURVEY_PROFILE.pageRange).trim();
  const lessonTopic = String(config.lessonTopic || SURVEY_PROFILE.lessonTopic).trim();
  const discussionTopic = String(config.discussionTopic || SURVEY_PROFILE.discussionTopic).trim();
  const surveyTitle = String(config.surveyTitle || `${pageRange} ${lessonTopic} 설문·토의`).trim();
  const surveyDesc = String(config.surveyDesc || `교과서(${textbookName} ${pageRange}) 연계 개념 확인·꼬리물기·토의 설문입니다. 닉네임으로 자유롭게 참여하세요.`).trim();
  const useGradeClass = Boolean(config.useGradeClass);
  const confirmedNoGradeClass = Boolean(config.confirmedNoGradeClass);
  const grades = Array.isArray(config.grades) && config.grades.length ? config.grades : ['1학년', '2학년', '3학년'];
  const classes = Array.isArray(config.classes) && config.classes.length ? config.classes : ['1반', '2반', '3반'];

  if (!courseName) {
    throw new Error('과목명 또는 차시명을 입력해 주세요.');
  }

  // 학년/반 미포함 시 1회 재확인 가드레일
  if (!useGradeClass && !confirmedNoGradeClass) {
    return {
      status: 'CONFIRM_NO_GRADE_CLASS',
      message: '현재 설문에 학년/반 구분이 포함되어 있지 않습니다. 학년/반 구분 없이 전체 통합 설문으로 생성하시겠습니까?'
    };
  }

  // 과목/차시명이 이미 등록되어 있으면 확인
  const existing = loadFormRegistry_(ss).find(r => r.courseName === courseName);
  if (existing && !config.forceCreateNew) {
    return {
      status: 'EXISTS',
      message: `'${courseName}' 수업의 구글 폼이 이미 존재합니다.`,
      form: existing
    };
  }

  const beforeSheets = new Set(ss.getSheets().map(s => s.getName()));
  const fullTitle = `[${courseName}] ${surveyTitle}`;
  const form = FormApp.create(fullTitle);
  form.setDescription(surveyDesc);
  form.setCollectEmail(false);
  try { form.setRequireLogin(false); } catch (e) {}

  // 스프레드시트와 동일한 Google Drive 폴더로 이동
  try {
    const ssFile = DriveApp.getFileById(ss.getId());
    const parents = ssFile.getParents();
    if (parents.hasNext()) {
      DriveApp.getFileById(form.getId()).moveTo(parents.next());
    }
  } catch (e) {}

  // 학년/반 문항은 항상 첫 섹션 상단에 배치
  if (useGradeClass) {
    form.addListItem().setTitle('학년').setChoiceValues(grades).setRequired(true);
    form.addListItem().setTitle('반').setChoiceValues(classes).setRequired(true);
  }

  // 분기형 섹션(sections[]) 또는 평면 질문(questions[]) 구성
  const sections = Array.isArray(config.sections) && config.sections.length
    ? config.sections
    : (Array.isArray(config.questions) && config.questions.length
      ? [{ id: 'core', title: surveyTitle, description: surveyDesc, questions: config.questions }]
      : buildDefaultCurriculumSections_({ pageRange, lessonTopic, discussionTopic }));

  // Pass 1: 섹션 PageBreakItem 생성 및 문항 등록
  // Google Forms API 규칙: 섹션(k-1) 끝의 이동 대상(goToAfter)은
  // 바로 다음 섹션(k)을 시작하는 PageBreakItem.setGoToPage(...)에 설정한다.
  const sectionMap = {};
  const branchItems = [];
  const pageBreaks = [];

  sections.forEach((sec, idx) => {
    let pb = null;
    if (idx > 0) {
      pb = form.addPageBreakItem().setTitle(sec.title || `섹션 ${idx + 1}`);
      if (sec.description) pb.setHelpText(sec.description);
      if (sec.id) sectionMap[sec.id] = pb;
      pageBreaks.push({ idx, pb, prevSec: sections[idx - 1] });
    }

    (sec.questions || []).forEach(q => {
      const qType = q.type || 'text';
      let item = null;
      if (qType === 'paragraph') {
        item = form.addParagraphTextItem();
      } else if (qType === 'multipleChoice') {
        item = form.addMultipleChoiceItem();
      } else if (qType === 'list') {
        item = form.addListItem();
      } else if (qType === 'checkbox') {
        item = form.addCheckboxItem();
        if (Array.isArray(q.choices) && q.choices.length) {
          item.setChoiceValues(q.choices.map(c => typeof c === 'string' ? c : c.label));
        }
      } else if (qType === 'scale') {
        item = form.addScaleItem();
        item.setBounds(q.scaleMin || 1, q.scaleMax || 5);
        if (q.leftLabel || q.rightLabel) item.setLabels(q.leftLabel || '', q.rightLabel || '');
      } else {
        item = form.addTextItem();
      }

      item.setTitle(q.title || '질문');
      if (q.helpText) item.setHelpText(q.helpText);
      item.setRequired(Boolean(q.required));

      if ((qType === 'multipleChoice' || qType === 'list') && Array.isArray(q.choices) && q.choices.length) {
        const hasGoTo = q.choices.some(c => typeof c === 'object' && c && c.goToSection);
        if (hasGoTo) {
          branchItems.push({ item, choices: q.choices });
        } else {
          item.setChoiceValues(q.choices.map(c => typeof c === 'string' ? c : c.label));
        }
      }
    });
  });

  // Pass 2-A: 선택지별 분기 섹션(goToSection) 연결
  branchItems.forEach(({ item, choices }) => {
    const builtChoices = choices.map(c => {
      const label = typeof c === 'string' ? c : c.label;
      const targetId = typeof c === 'object' && c ? c.goToSection : '';
      if (targetId && sectionMap[targetId]) {
        return item.createChoice(label, sectionMap[targetId]);
      }
      return item.createChoice(label);
    });
    item.setChoices(builtChoices);
  });

  // Pass 2-B: 각 분기 섹션 종료 후 합류 이동(goToAfter -> 예: 'discussion' 또는 'SUBMIT') 연결
  pageBreaks.forEach(({ pb, prevSec }) => {
    if (!prevSec || !prevSec.goToAfter) return;
    if (prevSec.goToAfter === 'SUBMIT') {
      pb.setGoToPage(FormApp.PageNavigationType.SUBMIT);
    } else if (sectionMap[prevSec.goToAfter]) {
      pb.setGoToPage(sectionMap[prevSec.goToAfter]);
    }
  });

  // 스프레드시트에 자동 연동
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();

  const afterSheets = ss.getSheets();
  let linkedSheet = afterSheets.find(s => !beforeSheets.has(s.getName()));
  if (!linkedSheet) {
    linkedSheet = getResponseSheet_(ss);
  }
  const linkedSheetName = linkedSheet ? linkedSheet.getName() : SHEET_NAMES.RESPONSES;

  const entry = {
    courseName,
    formId: form.getId(),
    responderUrl: form.getPublishedUrl(),
    editUrl: form.getEditUrl(),
    sheetName: linkedSheetName,
    useGradeClass,
    textbookName,
    pageRange,
    lessonTopic,
    discussionTopic
  };
  appendFormRegistry_(ss, entry);

  // 학년/반별 새 시트 탭 자동 생성 (QUERY 실시간 분리)
  const createdTabs = [];
  if (useGradeClass && linkedSheet) {
    const colMap = resolveColumnMap_(linkedSheet.getRange(1, 1, 1, linkedSheet.getLastColumn()).getValues()[0]);
    const gradeColLetter = columnToLetter_(colMap.grade + 1);
    const classColLetter = columnToLetter_(colMap.classNum + 1);
    grades.forEach(g => {
      classes.forEach(c => {
        const tabName = sanitizeSheetName_(`${courseName}_${g}_${c}`);
        let tab = ss.getSheetByName(tabName);
        if (!tab) {
          tab = ss.insertSheet(tabName);
          const escapedSource = linkedSheetName.replace(/'/g, "''");
          tab.getRange('A1').setFormula(
            `=IFERROR(QUERY('${escapedSource}'!A:Z, "SELECT * WHERE ${gradeColLetter} = '${g}' AND ${classColLetter} = '${c}'", 1), "아직 ${g} ${c} 응답이 없습니다.")`
          );
          tab.setFrozenRows(1);
          createdTabs.push(tabName);
        }
      });
    });
  }

  bumpDataVersion_();
  return {
    status: 'CREATED',
    form: entry,
    createdTabs: createdTabs
  };
}

/**
 * 스프레드시트 메뉴용 대화형 새 교과 폼 생성 프롬프트
 */
function openFormCreatorPrompt() {
  requireAdminSession_();
  const ui = SpreadsheetApp.getUi();
  const cRes = ui.prompt('1/5. 과목명·차시명 입력', '예: 인공지능 기초 1차시, 통합사회 3단원', ui.ButtonSet.OK_CANCEL);
  if (cRes.getSelectedButton() !== ui.Button.OK) return;
  const courseName = cRes.getResponseText().trim();
  if (!courseName) return;

  const pRes = ui.prompt('2/5. 교과서명 및 대상 페이지 입력', '형식: 교과서명 / 페이지범위\n예: 고_인공지능 기초(김현철)_교과서.pdf / p.14~17', ui.ButtonSet.OK_CANCEL);
  if (pRes.getSelectedButton() !== ui.Button.OK) return;
  const pParts = pRes.getResponseText().split('/');
  const textbookName = (pParts[0] || SURVEY_PROFILE.textbookName).trim();
  const pageRange = (pParts[1] || SURVEY_PROFILE.pageRange).trim();

  const dRes = ui.prompt('3/5. 수업 주제 및 토의 논제 입력', '형식: 수업 주제 / 토의 논제\n예: 인공지능의 원리 / 튜링 테스트 통과만으로 지능을 인정할 수 있는가?', ui.ButtonSet.OK_CANCEL);
  if (dRes.getSelectedButton() !== ui.Button.OK) return;
  const dParts = dRes.getResponseText().split('/');
  const lessonTopic = (dParts[0] || SURVEY_PROFILE.lessonTopic).trim();
  const discussionTopic = (dParts[1] || SURVEY_PROFILE.discussionTopic).trim();

  const gRes = ui.alert('4/5. 학년/반 구분 사용 여부', '설문에 [학년]과 [반] 문항을 넣고 구글 시트 안에 학년/반별 새 탭을 자동 생성할까요?', ui.ButtonSet.YES_NO_CANCEL);
  if (gRes === ui.Button.CANCEL) return;
  const useGradeClass = (gRes === ui.Button.YES);

  if (!useGradeClass) {
    const confirmRes = ui.alert('학년/반 미포함 재확인', '학년/반 구분이 없는 설문입니다. 학년/반 구분 없이 전체 통합 설문으로 생성하시겠습니까?', ui.ButtonSet.YES_NO);
    if (confirmRes !== ui.Button.YES) return;
  }

  let grades = ['1학년', '2학년', '3학년'];
  let classes = ['1반', '2반', '3반'];
  if (useGradeClass) {
    const grInput = ui.prompt('5/5. 학년·반 범위 입력', '쉼표로 구분해 입력하세요.\n형식: 1학년,2학년,3학년 / 1반,2반,3반', ui.ButtonSet.OK_CANCEL);
    if (grInput.getSelectedButton() === ui.Button.OK && grInput.getResponseText().includes('/')) {
      const parts = grInput.getResponseText().split('/');
      grades = parts[0].split(',').map(s => s.trim()).filter(Boolean);
      classes = parts[1].split(',').map(s => s.trim()).filter(Boolean);
    }
  }

  const res = createCourseFormInternal_({
    courseName,
    textbookName,
    pageRange,
    lessonTopic,
    discussionTopic,
    useGradeClass,
    confirmedNoGradeClass: !useGradeClass,
    grades,
    classes
  });

  if (res.status === 'CREATED') {
    ui.alert('교과용 구글 폼 생성 및 시트 연동 완료', `수업: ${courseName} (${pageRange})\n응답 링크: ${res.form.responderUrl}\n생성된 학년/반 탭: ${res.createdTabs.length}개`, ui.ButtonSet.OK);
  } else {
    ui.alert('안내', res.message || JSON.stringify(res), ui.ButtonSet.OK);
  }
}

/**
 * 실제 응답 데이터에 존재하는 학년/반 조합으로 시트 탭을 자동 생성·동기화
 */
function syncGradeClassTabs() {
  requireAdminSession_();
  return syncGradeClassTabsInternal_();
}

function syncGradeClassTabsInternal_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getResponseSheet_(ss);
  if (!sheet || sheet.getLastRow() < 2) return 0;

  const lastCol = Math.max(sheet.getLastColumn(), 7);
  const header = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const colMap = resolveColumnMap_(header);
  if (colMap.grade < 0 && colMap.classNum < 0 && colMap.gradeClass < 0) return 0;

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol).getValues();
  const groups = {};
  rows.forEach(r => {
    const g = colMap.grade >= 0 ? String(r[colMap.grade] || '').trim() : '';
    const c = colMap.classNum >= 0 ? String(r[colMap.classNum] || '').trim() : '';
    const gc = colMap.gradeClass >= 0 ? String(r[colMap.gradeClass] || '').trim() : [g, c].filter(Boolean).join('_');
    if (!gc) return;
    if (!groups[gc]) groups[gc] = [];
    groups[gc].push(r);
  });

  let synced = 0;
  Object.entries(groups).forEach(([gcKey, groupRows]) => {
    const tabName = sanitizeSheetName_(gcKey);
    let tab = ss.getSheetByName(tabName);
    if (!tab) {
      tab = ss.insertSheet(tabName);
    }
    const a1Formula = tab.getRange('A1').getFormula();
    if (!a1Formula) {
      tab.clearContents();
      tab.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
      tab.getRange(2, 1, groupRows.length, header.length).setValues(groupRows);
      tab.setFrozenRows(1);
      synced++;
    }
  });
  return synced;
}

/**
 * 폼 제출 시 자동 학년/반 탭 분배 및 실시간 버전 갱신 트리거 설치
 */
function installFormSubmitTrigger() {
  requireAdminSession_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'onFormSubmit') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onFormSubmit').forSpreadsheet(ss).onFormSubmit().create();
  try {
    SpreadsheetApp.getUi().alert('실시간 폼 제출 트리거가 설치되었습니다. 학생 응답 시 학년/반 탭과 대시보드가 자동 동기화됩니다.');
  } catch (e) {}
}

function columnToLetter_(colNum) {
  let letter = '';
  let n = colNum;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter || 'A';
}

function sanitizeSheetName_(name) {
  return String(name || '학급').replace(/[\\\/\?\*\[\]:]/g, '_').slice(0, 95);
}

function onFormSubmit(e) {
  try {
    syncGradeClassTabsInternal_();
    bumpDataVersion_();
  } catch (err) {}
}

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sheet = e.range.getSheet();
    const target = getResponseSheet_(e.source);
    if (!target || sheet.getName() !== target.getName()) return;

    const row = e.range.getRow();
    const col = e.range.getColumn();
    if (row >= 2 && col >= 2) {
      const tsCell = sheet.getRange(row, 1);
      if (!tsCell.getValue()) tsCell.setValue(new Date());
      bumpDataVersion_();
    }
  } catch (err) {}
}

/**
 * 관리자 세션 판정 (배포 소유자 계정 일치 여부)
 */
/**
 * [보안] 소유자(관리자) 세션 강제 검증 헬퍼
 * - Apps Script 공개 웹앱에서 F12 콘솔(google.script.run)로 관리 함수가 무단 호출되는 것을 차단한다.
 */
function requireAdminSession_() {
  if (!isAdminSession_()) {
    throw new Error('관리자(소유자) 세션에서만 실행할 수 있습니다.');
  }
}

/**
 * [보안] 스프레드시트 수식 인젝션(Formula Injection) 및 과대 입력 방어
 * - 선행 '=', '+', '-', '@', 탭/CR 문자가 오면 작은따옴표(')를 붙여 일반 텍스트로 고정한다.
 */
function sanitizeSheetCell_(val, maxLen) {
  const limit = maxLen || 2000;
  let s = String(val === undefined || val === null ? '' : val).trim();
  if (s.length > limit) s = s.slice(0, limit);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  return s;
}

/**
 * [보안] submitSurveyResponse 버스트 스팸 방어 (10초 윈도우당 최대 10건)
 */
function checkSubmitRateLimit_() {
  try {
    const cache = CacheService.getScriptCache();
    const bucket = Math.floor(Date.now() / 10000);
    const key = 'submit_rl_' + bucket;
    const count = parseInt(cache.get(key) || '0', 10) || 0;
    if (count >= 10) {
      throw new Error('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
    }
    cache.put(key, String(count + 1), 15);
  } catch (e) {
    if (String(e.message || '').includes('요청이 너무 많습니다')) throw e;
  }
}

function isAdminSession_() {
  try {
    const active = Session.getActiveUser().getEmail();
    const effective = Session.getEffectiveUser().getEmail();
    return Boolean(active && effective && active.toLowerCase() === effective.toLowerCase());
  } catch (e) {
    return false;
  }
}

/**
 * 서버 발급 모달 토큰 검증 (F12 콘솔에서 임의 불리언 위조 불가)
 */
function verifyModalToken_(token) {
  const t = String(token || '').trim();
  if (!t || t.length < 16) return false;
  try {
    return CacheService.getScriptCache().get('modal_adm_' + t) === '1';
  } catch (e) {
    return false;
  }
}

/**
 * 관리자 권한 검증 (서버 발급 모달 토큰 / 소유자 세션 / ADMIN_PIN 일치)
 */
function isAdminAuthorized_(opts) {
  const o = opts || {};
  if (verifyModalToken_(o.modalToken)) return true;
  if (isAdminSession_()) return true;
  try {
    const savedPin = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
    if (savedPin && String(o.adminPin || '').trim() === savedPin) return true;
  } catch (e) {}
  return false;
}

/**
 * 공개 웹앱에서 관리자 PIN 검증 후 시트 URL 반환 (5회 실패 시 10분 잠금)
 */
function verifyAdminPin(pin) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (isAdminSession_()) {
    return { ok: true, spreadsheetUrl: ss.getUrl(), message: '소유자 계정으로 관리자 모드가 활성화되었습니다.' };
  }
  const cache = CacheService.getScriptCache();
  const lockKey = 'admin_pin_locked';
  const failKey = 'admin_pin_fails';
  if (cache.get(lockKey) === '1') {
    return { ok: false, message: '인증 실패가 5회 누적되어 10분간 잠겼습니다. 잠시 후 다시 시도해 주세요.' };
  }
  const savedPin = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  if (!savedPin) {
    return { ok: false, message: '관리자 PIN이 설정되어 있지 않습니다. 스프레드시트 메뉴에서 [관리자 PIN 설정]을 먼저 등록해 주세요.' };
  }
  if (String(pin || '').trim() === savedPin) {
    cache.remove(failKey);
    return { ok: true, spreadsheetUrl: ss.getUrl(), message: '관리자 인증이 완료되었습니다.' };
  }
  const fails = Number(cache.get(failKey) || 0) + 1;
  cache.put(failKey, String(fails), 600);
  if (fails >= 5) {
    cache.put(lockKey, '1', 600);
    return { ok: false, message: '관리자 PIN 5회 오류로 10분간 잠겼습니다.' };
  }
  return { ok: false, message: `관리자 PIN이 일치하지 않습니다. (${fails}/5)` };
}

function doGet(e) {
  const template = HtmlService.createTemplateFromFile('Index');
  template.modalAdminToken = '';
  return template
    .evaluate()
    .setTitle(SURVEY_PROFILE.pageTitle)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function openDashboardModal() {
  requireAdminSession_();
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('modal_adm_' + token, '1', 3600);
  const template = HtmlService.createTemplateFromFile('Index');
  template.modalAdminToken = token;
  const html = template
    .evaluate()
    .setWidth(1280)
    .setHeight(820);
  SpreadsheetApp.getUi().showModalDialog(html, SURVEY_PROFILE.pageTitle);
}

function showWebAppGuide() {
  requireAdminSession_();
  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  const msg = url
    ? '현재 배포된 웹앱 URL:\n' + url + '\n\n새 창에서 열어 실시간 수업·토의 대시보드로 활용하세요.'
    : '아직 웹앱으로 배포되지 않았습니다.\n\n[확장 프로그램] > [Apps Script] > 우측 상단 [배포] > [새 배포] > 유형: 웹 앱(액세스 권한: 모든 사용자)으로 배포하시면 전용 대시보드 URL이 생성됩니다.';
  SpreadsheetApp.getUi().alert('웹앱 대시보드 안내', msg, SpreadsheetApp.getUi().ButtonSet.OK);
}

function promptGeminiApiKey() {
  requireAdminSession_();
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt(
    'Gemini API 키 설정 (기본 모델: ' + DEFAULT_GEMINI_MODEL + ')',
    '키를 입력하면 학생의 꼬리물기·토의 응답이 들어올 때마다 ' + DEFAULT_GEMINI_MODEL + ' 모델이 개념 키워드·군집·핵심 요약을 자동 생성합니다.\n(비워두면 내장 한국어 NLP 엔진이 자동으로 동작합니다.)',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() === ui.Button.OK) {
    const key = res.getResponseText().trim();
    const props = PropertiesService.getScriptProperties();
    if (key) {
      props.setProperty('GEMINI_API_KEY', key);
      props.setProperty('GEMINI_MODEL', DEFAULT_GEMINI_MODEL);
      ui.alert('Gemini API 키가 저장되었습니다. (모델: ' + DEFAULT_GEMINI_MODEL + ')');
    } else {
      props.deleteProperty('GEMINI_API_KEY');
      ui.alert('Gemini API 키가 제거되었습니다. 내장 분석 엔진 모드로 동작합니다.');
    }
    bumpDataVersion_();
  }
}

function promptAdminPin() {
  requireAdminSession_();
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt(
    '관리자 PIN 설정 (보안 보호)',
    '웹 앱에서 새 교과 구글 폼을 생성할 때 요구할 숫자/문자 PIN을 입력하세요.\n(비워두면 PIN 잠금이 해제됩니다.)',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() === ui.Button.OK) {
    const pin = res.getResponseText().trim();
    const props = PropertiesService.getScriptProperties();
    if (pin) {
      props.setProperty('ADMIN_PIN', pin);
      ui.alert('관리자 PIN이 설정되었습니다.');
    } else {
      props.deleteProperty('ADMIN_PIN');
      ui.alert('관리자 PIN이 해제되었습니다.');
    }
  }
}

/**
 * 교과 설문 스프레드시트 초기 양식 세팅
 */
function setupSurveySpreadsheet() {
  requireAdminSession_();
  return setupSurveySpreadsheetInternal_();
}

function setupSurveySpreadsheetInternal_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAMES.RESPONSES);
  if (!sheet) {
    const firstSheet = ss.getSheets()[0];
    if (firstSheet && firstSheet.getLastRow() === 0 && firstSheet.getName() === '시트1') {
      firstSheet.setName(SHEET_NAMES.RESPONSES);
      sheet = firstSheet;
    } else {
      sheet = ss.insertSheet(SHEET_NAMES.RESPONSES, 0);
    }
  }

  const currentHeader = sheet.getRange(1, 1, 1, SURVEY_HEADERS.length).getValues()[0];
  const isEmpty = currentHeader.every(v => !String(v).trim());
  if (isEmpty) {
    sheet.getRange(1, 1, 1, SURVEY_HEADERS.length).setValues([SURVEY_HEADERS]);
    sheet.getRange(2, 1, 1, SURVEY_HEADERS.length).setValues([EXAMPLE_ROW]);
  }

  sheet.setFrozenRows(1);
  const headerRange = sheet.getRange(1, 1, 1, SURVEY_HEADERS.length);
  headerRange
    .setBackground('#1E1B4B')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('center')
    .setWrap(true);
  sheet.setRowHeight(1, 44);

  const widths = [135, 78, 68, 120, 230, 280, 260, 200, 290, 270];
  widths.forEach((w, idx) => sheet.setColumnWidth(idx + 1, w));

  const bodyRange = sheet.getRange(2, 1, 199, SURVEY_HEADERS.length);
  bodyRange
    .setVerticalAlignment('top')
    .setWrap(true)
    .setFontSize(10)
    .setFontFamily('Pretendard, Noto Sans KR, Arial');
  sheet.getRange(2, 1, 199, 1).setNumberFormat('yyyy-MM-dd HH:mm');
  sheet.getRange(2, 1, 1, SURVEY_HEADERS.length).setBackground('#F5F3FF');

  sheet.getBandings().forEach(b => b.remove());
  sheet.getRange(1, 1, 200, SURVEY_HEADERS.length).applyRowBanding(SpreadsheetApp.BandingTheme.INDIGO, true, false);

  ensureHelperSheet_(ss, SHEET_NAMES.CACHE, ['rowHash', 'keywords', 'clusterId', 'clusterName', 'summary', 'tools', 'updatedAt']);
  ensureHelperSheet_(ss, SHEET_NAMES.META, ['key', 'value']);

  bumpDataVersion_();
}

function ensureHelperSheet_(ss, name, headers) {
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    s.hideSheet();
  }
  return s;
}

/**
 * 실시간 폴링용 경량 버전 확인 API
 */
function getLiveVersion() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getResponseSheet_(ss);
  const lastRow = sheet ? sheet.getLastRow() : 0;
  const lastCol = sheet ? Math.min(Math.max(sheet.getLastColumn(), 7), 30) : 7;
  const cache = CacheService.getDocumentCache();
  let ver = cache.get('dashboard_ver');
  if (!ver) {
    ver = String(Date.now());
    cache.put('dashboard_ver', ver, 21600);
  }
  let sig = `${lastRow}:${ver}`;
  if (sheet && lastRow >= 2) {
    const tail = sheet.getRange(Math.max(2, lastRow - 2), 1, Math.min(3, lastRow - 1), lastCol).getValues();
    sig += ':' + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(tail))).slice(0, 10);
  }
  return { version: sig, rowCount: Math.max(0, lastRow - 1), timestamp: new Date().toISOString() };
}

function bumpDataVersion_() {
  const cache = CacheService.getDocumentCache();
  cache.put('dashboard_ver', String(Date.now()), 21600);
}

/**
 * 대시보드에서 직접 학생 설문/토의 응답 등록 (교과 헤더 & 레거시 헤더 동시 호환)
 */
function submitSurveyResponse(payload) {
  checkSubmitRateLimit_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = getResponseSheet_(ss, payload.sheetName);
  if (!sheet) {
    setupSurveySpreadsheetInternal_();
    sheet = getResponseSheet_(ss, payload.sheetName);
  }

  const respondent = sanitizeSheetCell_(payload.respondent || '', 2000);
  const coreAnswer = sanitizeSheetCell_(payload.coreAnswer || payload.tools || '', 2000);
  const followUpReason = sanitizeSheetCell_(payload.followUpReason || payload.situation || '', 2000);
  const followUpApply = sanitizeSheetCell_(payload.followUpApply || payload.details || '', 2000);
  const discussionStance = sanitizeSheetCell_(payload.discussionStance || payload.status || '', 2000);
  const discussionArgument = sanitizeSheetCell_(payload.discussionArgument || '', 2000);
  const discussionCounter = sanitizeSheetCell_(payload.discussionCounter || '', 2000);
  const rawLink = String(payload.link || '').trim();
  const link = /^https?:\/\//i.test(rawLink) ? sanitizeSheetCell_(rawLink, 500) : '';
  const grade = sanitizeSheetCell_(payload.grade || '', 2000);
  const classNum = sanitizeSheetCell_(payload.classNum || '', 2000);

  if (!respondent || (!coreAnswer && !followUpReason && !discussionArgument)) {
    throw new Error('닉네임과 응답 내용은 필수 입력 항목입니다.');
  }

  const lastCol = Math.max(sheet.getLastColumn(), SURVEY_HEADERS.length);
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const colMap = resolveColumnMap_(headerRow);
  const newRow = new Array(lastCol).fill('');

  newRow[colMap.timestamp] = new Date();
  if (colMap.grade >= 0) newRow[colMap.grade] = grade;
  if (colMap.classNum >= 0) newRow[colMap.classNum] = classNum;
  if (colMap.gradeClass >= 0) newRow[colMap.gradeClass] = [grade, classNum].filter(Boolean).join(' ');
  newRow[colMap.respondent] = respondent;

  if (colMap.isLegacyFormat) {
    newRow[colMap.tools] = coreAnswer;
    newRow[colMap.situation] = followUpReason;
    newRow[colMap.details] = followUpApply;
    newRow[colMap.status] = discussionStance;
    if (colMap.link >= 0 && colMap.link < lastCol) newRow[colMap.link] = link;
  } else {
    if (colMap.coreCols[0] !== undefined) newRow[colMap.coreCols[0]] = coreAnswer;
    if (colMap.followUpCols[0] !== undefined) newRow[colMap.followUpCols[0]] = followUpReason;
    if (colMap.followUpCols[1] !== undefined) newRow[colMap.followUpCols[1]] = followUpApply;
    if (colMap.discussionStanceCol >= 0) newRow[colMap.discussionStanceCol] = discussionStance;
    const discTextCols = colMap.discussionCols.filter(idx => idx !== colMap.discussionStanceCol);
    if (discTextCols[0] !== undefined) newRow[discTextCols[0]] = discussionArgument;
    if (discTextCols[1] !== undefined) newRow[discTextCols[1]] = discussionCounter;
    if (colMap.link >= 0 && colMap.link < lastCol) newRow[colMap.link] = link;
  }

  sheet.appendRow(newRow);
  const lastRow = sheet.getLastRow();
  sheet.getRange(lastRow, 1, 1, lastCol).setWrap(true).setVerticalAlignment('top');
  sheet.getRange(lastRow, 1).setNumberFormat('yyyy-MM-dd HH:mm');

  syncGradeClassTabsInternal_();
  bumpDataVersion_();
  return getDashboardData({ sheetName: sheet.getName() });
}

/**
 * 전체 대시보드 데이터 계산 및 반환 (명단 무의존, 분기형 꼬리물기 + 토의 문제 동적 집계)
 */
function getDashboardData(options) {
  const opts = options || {};
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = getResponseSheet_(ss, opts.sheetName);
  if (!sheet) {
    setupSurveySpreadsheetInternal_();
    sheet = getResponseSheet_(ss, opts.sheetName);
  }

  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), SURVEY_HEADERS.length);
  const headerRow = lastRow >= 1 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : SURVEY_HEADERS;
  const colMap = resolveColumnMap_(headerRow);
  const rawValues = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];

  const cacheMap = loadAnalysisCache_(ss);
  const geminiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');

  const allCases = [];
  const cacheUpdates = [];
  const gradeSet = new Set();
  const classSet = new Set();

  rawValues.forEach((row, idx) => {
    const respondent = String(row[colMap.respondent] || '').trim();
    const qaPairs = extractStructuredQaPairs_(row, headerRow, colMap);
    const resourceLink = colMap.link >= 0 ? String(row[colMap.link] || '').trim() : '';

    let grade = colMap.grade >= 0 ? String(row[colMap.grade] || '').trim() : '';
    let classNum = colMap.classNum >= 0 ? String(row[colMap.classNum] || '').trim() : '';
    if (!grade && !classNum && colMap.gradeClass >= 0) {
      const gcRaw = String(row[colMap.gradeClass] || '').trim();
      const m = gcRaw.match(/(\d+학년?)\s*[-/·\s]?\s*(\d+반?)/);
      if (m) { grade = m[1]; classNum = m[2]; } else { grade = gcRaw; }
    }
    const gradeClass = [grade, classNum].filter(Boolean).join(' ');
    if (grade) gradeSet.add(grade);
    if (classNum) classSet.add(classNum);

    if (!respondent && qaPairs.length === 0) return;

    const coreText = qaPairs.filter(p => p.category === 'core').map(p => p.value).join(' / ');
    const followUpPairs = qaPairs.filter(p => p.category === 'followup');
    const followUpText = followUpPairs.map(p => p.value).join(' / ');
    const discussionStance = colMap.discussionStanceCol >= 0 ? String(row[colMap.discussionStanceCol] || '').trim() : '';
    const discussionText = qaPairs
      .filter(p => p.category === 'discussion' && p.colIndex !== colMap.discussionStanceCol)
      .map(p => p.value)
      .join(' / ');

    const combinedText = qaPairs.map(p => p.value).join(' ');
    const ts = row[colMap.timestamp] instanceof Date ? row[colMap.timestamp] : (row[colMap.timestamp] ? new Date(row[colMap.timestamp]) : new Date());
    const tsIso = isNaN(ts.getTime()) ? new Date().toISOString() : ts.toISOString();
    const tsLabel = Utilities.formatDate(isNaN(ts.getTime()) ? new Date() : ts, Session.getScriptTimeZone() || 'Asia/Seoul', 'MM/dd HH:mm');

    const { school, teacher } = parseRespondent_(respondent);
    const normalizedConcepts = extractConcepts_(combinedText);
    const usageTier = classifyDepthTier_(followUpPairs, discussionText, combinedText);

    const contentForHash = ['v3', respondent, combinedText, discussionStance].join('|');
    const rowHash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, contentForHash)).slice(0, 16);

    let analysis = cacheMap[rowHash];
    if (!analysis) {
      const analysisInput = {
        respondent,
        coreText,
        followUpText,
        discussionStance,
        discussionText,
        combinedText
      };
      if (geminiKey && allCases.length < 40) {
        analysis = analyzeWithGeminiSafe_(geminiKey, analysisInput, normalizedConcepts);
      }
      if (!analysis) {
        analysis = analyzeLocally_(analysisInput, normalizedConcepts);
      }
      analysis.rowHash = rowHash;
      cacheUpdates.push(analysis);
    }

    const normLink = normalizeUrl_(resourceLink);
    allCases.push({
      id: idx + 1,
      rowNumber: idx + 2,
      timestamp: tsIso,
      timeLabel: tsLabel,
      grade,
      classNum,
      gradeClass,
      respondent: respondent || '익명 학생',
      school,
      teacher,
      qaPairs,
      followUpCount: followUpPairs.length,
      discussionStance,
      hasDiscussion: Boolean(discussionStance || discussionText),
      rawTools: normalizedConcepts.length ? normalizedConcepts.join(', ') : (coreText.slice(0, 40) || '교과 탐구'),
      tools: normalizedConcepts.length ? normalizedConcepts : ['교과 핵심 개념'],
      situation: followUpText || coreText,
      details: discussionText || followUpText,
      usageStatus: discussionStance || (followUpPairs.length >= 2 ? '꼬리물기 심화 완료' : '기본 참여'),
      usageTier,
      resourceLink: normLink,
      hasLink: /^https?:\/\//i.test(normLink),
      keywords: analysis.keywords || [],
      clusterId: analysis.clusterId || 'concept',
      clusterName: analysis.clusterName || getClusterById_(analysis.clusterId).name,
      summary: analysis.summary || buildLocalSummary_(coreText, followUpText, discussionText)
    });
  });

  if (cacheUpdates.length > 0) {
    saveAnalysisCache_(ss, cacheUpdates);
  }

  const filterGrade = String(opts.grade || 'all');
  const filterClass = String(opts.classNum || 'all');
  const scopedCases = allCases.filter(c => {
    if (filterGrade !== 'all' && c.grade !== filterGrade) return false;
    if (filterClass !== 'all' && c.classNum !== filterClass) return false;
    return true;
  });

  const availableCourses = listResponseSheets_(ss);
  const activeCourse = availableCourses.find(c => c.sheetName === sheet.getName());
  const lessonMeta = {
    courseName: activeCourse ? activeCourse.courseName : SURVEY_PROFILE.brandName,
    textbookName: activeCourse ? activeCourse.textbookName : SURVEY_PROFILE.textbookName,
    pageRange: activeCourse ? activeCourse.pageRange : SURVEY_PROFILE.pageRange,
    lessonTopic: activeCourse ? activeCourse.lessonTopic : SURVEY_PROFILE.lessonTopic,
    discussionTopic: activeCourse ? activeCourse.discussionTopic : SURVEY_PROFILE.discussionTopic
  };

  const stats = computeAggregations_(scopedCases, lessonMeta);
  const liveVer = getLiveVersion();

  let formUrl = activeCourse && activeCourse.formUrl ? activeCourse.formUrl : '';
  if (!formUrl) {
    try { formUrl = ss.getFormUrl() || ''; } catch (e) {}
  }

  const hasGradeClass = (colMap.grade >= 0 || colMap.classNum >= 0 || colMap.gradeClass >= 0 || gradeSet.size > 0);
  const isAdmin = isAdminAuthorized_(opts);

  return {
    spreadsheetTitle: ss.getName(),
    spreadsheetUrl: isAdmin ? ss.getUrl() : '',
    isAdmin,
    formUrl,
    activeSheetName: sheet.getName(),
    availableCourses,
    lessonMeta,
    hasGradeClass,
    availableGrades: Array.from(gradeSet).sort(),
    availableClasses: Array.from(classSet).sort(),
    selectedGrade: filterGrade,
    selectedClass: filterClass,
    liveVersion: liveVer.version,
    geminiEnabled: Boolean(geminiKey),
    updatedAt: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
    stats,
    clustersMeta: CLUSTERS,
    cases: scopedCases.slice().reverse()
  };
}

function parseRespondent_(text) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return { school: '미기재', teacher: '학생' };
  const parts = clean.split(' ');
  if (parts.length >= 2) {
    return { school: parts[0], teacher: parts.slice(1).join(' ') };
  }
  return { school: '학급 참여자', teacher: clean };
}

/**
 * 교과 핵심 개념 정규화 추출
 */
function extractConcepts_(text) {
  const lower = String(text || '').toLowerCase();
  const found = [];
  CONCEPT_ALIASES.forEach(item => {
    if (item.patterns.some(p => lower.includes(p.toLowerCase()))) {
      found.push(item.canonical);
    }
  });
  return Array.from(new Set(found));
}
const extractTools_ = extractConcepts_;

/**
 * 꼬리물기·토의 응답 충실도 등급 분류
 */
function classifyDepthTier_(followUpPairs, discussionText, combinedText) {
  const len = String(combinedText || '').length;
  const fCount = Array.isArray(followUpPairs) ? followUpPairs.length : 0;
  if ((fCount >= 2 && String(discussionText || '').length >= 20) || len >= 120) return 'high';
  if (fCount >= 1 || len >= 45) return 'medium';
  return 'low';
}

function normalizeUrl_(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return 'https://' + s;
  return s;
}

function getClusterById_(id) {
  return CLUSTERS.find(c => c.id === id) || CLUSTERS[0];
}

/**
 * 자체 한국어 NLP 키워드 추출 + 교과/토의 군집 매칭 엔진
 */
function analyzeLocally_(item, normalizedConcepts) {
  const combined = [item.coreText, item.followUpText, item.discussionStance, item.discussionText, item.combinedText].join(' ');
  const lower = combined.toLowerCase();

  let bestCluster = CLUSTERS[0];
  let bestScore = -1;
  CLUSTERS.forEach(c => {
    let score = 0;
    c.keywords.forEach(kw => {
      if (lower.includes(kw.toLowerCase())) score += 2;
    });
    normalizedConcepts.forEach(t => {
      if (c.keywords.some(kw => t.toLowerCase().includes(kw.toLowerCase()))) score += 1.5;
    });
    if (score > bestScore) {
      bestScore = score;
      bestCluster = c;
    }
  });

  const keywords = [...normalizedConcepts];
  const tokens = extractKoreanKeywords_(combined);
  tokens.forEach(tk => {
    if (keywords.length < 7 && !keywords.includes(tk)) {
      keywords.push(tk);
    }
  });

  const summary = buildLocalSummary_(item.coreText, item.followUpText, item.discussionText);
  return {
    keywords: keywords.slice(0, 6),
    clusterId: bestCluster.id,
    clusterName: bestCluster.name,
    summary,
    tools: normalizedConcepts.join(', ')
  };
}

function extractKoreanKeywords_(text) {
  let normalized = String(text || '').replace(/https?:\/\/\S+/g, ' ');
  COMPOUND_PATTERNS.forEach(([re, rep]) => {
    normalized = normalized.replace(re, rep);
  });
  const cleaned = normalized
    .replace(/[^\w가-힣\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];
  const rawTokens = cleaned.split(' ');
  const freq = {};

  rawTokens.forEach(tok => {
    let w = tok.replace(/(에서부터|에서는|에서도|에서|에게서|에게|으로는|으로도|으로|부터|까지|처럼|보다|하고|하며|해서|하는|한다|했다|했음|이다|입니다|들을|들이|들의|으로서|로써)$/, '');
    if (!PROTECTED_NOUN_END_RE.test(w)) {
      const stripped = w.replace(/(을|를|은|는|이|에|의|와|과|도|로|만|고|며|함)$/, '');
      if (stripped.length >= 2) {
        w = stripped;
      } else {
        const strippedGa = w.replace(/가$/, '');
        if (w.length >= 3 && strippedGa.length >= 2 && !/평$/.test(strippedGa)) {
          w = strippedGa;
        }
      }
    }
    if (w.length < 2 || w.length > 14) return;
    if (/^\d+$/.test(w)) return;
    if (STOPWORDS.has(w) || STOPWORDS.has(tok)) return;
    freq[w] = (freq[w] || 0) + 1;
  });

  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .map(entry => entry[0]);
}

function buildLocalSummary_(coreText, followUpText, discussionText) {
  const d = String(discussionText || '').trim();
  const f = String(followUpText || '').trim();
  const c = String(coreText || '').trim();
  const primary = d || f || c;
  if (f && d) {
    return `${f.slice(0, 32)}${f.length > 32 ? '…' : ''} · 토의: ${d.slice(0, 36)}${d.length > 36 ? '…' : ''}`;
  }
  return primary.slice(0, 75) || '교과서 연계 개념·토의 응답';
}

/**
 * 선택적 Gemini API 호출 (gemini-3.8-flash JSON 모드, 실패 시 로컬 엔진 폴백)
 */
function analyzeWithGeminiSafe_(apiKey, item, normalizedConcepts) {
  try {
    const clusterList = CLUSTERS.map(c => `${c.id}: ${c.name}`).join(', ');
    const prompt = [
      '다음은 학생의 교과서 연계 설문·꼬리물기·토의 문제 응답입니다. JSON만 출력하세요.',
      `핵심개념응답: ${item.coreText}`,
      `꼬리물기응답: ${item.followUpText}`,
      `토의입장: ${item.discussionStance}`,
      `토의주장근거: ${item.discussionText}`,
      `군집 후보: [${clusterList}]`,
      '출력 형식: {"keywords":["키워드1","키워드2","키워드3","키워드4"],"clusterId":"후보id중하나","summary":"핵심 요약 1문장(45자 이내)"}'
    ].join('\n');

    const modelName = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL;
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelName) + ':generateContent?key=' + encodeURIComponent(apiKey);
    const resp = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
      })
    });
    if (resp.getResponseCode() !== 200) return null;
    const body = JSON.parse(resp.getContentText());
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text);
    const cluster = getClusterById_(parsed.clusterId);
    return {
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 6) : normalizedConcepts,
      clusterId: cluster.id,
      clusterName: cluster.name,
      summary: String(parsed.summary || '').slice(0, 80),
      tools: normalizedConcepts.join(', ')
    };
  } catch (e) {
    return null;
  }
}

/**
 * 대시보드 집계(KPI, 토의 입장, 꼬리물기 분기, 워드클라우드, 엣지케이스, 핵심요약)
 */
function computeAggregations_(cases, lessonMeta) {
  const total = cases.length;
  const conceptCounts = {};
  const keywordCounts = {};
  const keywordCasesMap = {};
  const clusterCounts = {};
  const stanceCounts = {};
  const branchCounts = {};
  const tierCounts = { high: 0, medium: 0, low: 0 };
  let linkCount = 0;
  let followUpDoneCount = 0;
  let discussionDoneCount = 0;

  CLUSTERS.forEach(c => { clusterCounts[c.id] = 0; });

  cases.forEach(c => {
    tierCounts[c.usageTier] = (tierCounts[c.usageTier] || 0) + 1;
    if (c.hasLink) linkCount++;
    if ((c.followUpCount || 0) >= 1) followUpDoneCount++;
    if (c.hasDiscussion) discussionDoneCount++;

    if (c.discussionStance) {
      stanceCounts[c.discussionStance] = (stanceCounts[c.discussionStance] || 0) + 1;
    }

    const seenBranchHeader = new Set();
    (c.qaPairs || []).forEach(p => {
      if (p.category === 'followup' && !seenBranchHeader.has(p.header)) {
        seenBranchHeader.add(p.header);
        branchCounts[p.header] = (branchCounts[p.header] || 0) + 1;
      }
    });

    (c.tools || []).forEach(t => {
      conceptCounts[t] = (conceptCounts[t] || 0) + 1;
    });

    clusterCounts[c.clusterId] = (clusterCounts[c.clusterId] || 0) + 1;

    const seenInCase = new Set();
    const recordKw = (rawK, weight) => {
      const k = String(rawK || '').trim();
      if (!k || STOPWORDS.has(k)) return;
      keywordCounts[k] = (keywordCounts[k] || 0) + weight;
      if (!seenInCase.has(k)) {
        seenInCase.add(k);
        if (!keywordCasesMap[k]) keywordCasesMap[k] = [];
        keywordCasesMap[k].push(c);
      }
    };

    (c.keywords || []).forEach(kw => recordKw(kw, 1));
    extractKoreanKeywords_((c.situation || '') + ' ' + (c.details || '')).slice(0, 6).forEach(kw => recordKw(kw, 1));
  });

  const sortedConcepts = Object.entries(conceptCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, share: total ? Math.round((count / total) * 100) : 0 }));

  const discussionStanceStats = Object.entries(stanceCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, share: total ? Math.round((count / total) * 100) : 0 }));

  const followUpBranchStats = Object.entries(branchCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([question, count]) => ({ question, count, share: total ? Math.round((count / total) * 100) : 0 }));

  const wordCloud = Object.entries(keywordCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 48)
    .map(([word, count]) => ({ word, count }));

  // 엣지케이스(희소·독창 사고) 키워드 추출
  const mainstreamSet = new Set(wordCloud.slice(0, Math.min(6, Math.max(3, Math.floor(wordCloud.length * 0.2)))).map(w => w.word));
  const maxEdgeDocCount = total <= 10 ? 1 : Math.max(2, Math.floor(total * 0.15));
  const edgeCaseKeywords = Object.entries(keywordCasesMap)
    .filter(([word, linkedCases]) => {
      if (mainstreamSet.has(word) || word.length < 2) return false;
      return linkedCases.length >= 1 && linkedCases.length <= maxEdgeDocCount;
    })
    .map(([word, linkedCases]) => {
      const sample = linkedCases[linkedCases.length - 1];
      const score = (linkedCases.length === 1 ? 3 : 1.5)
        + (word.length >= 4 ? 2 : 0)
        + (/[a-zA-Z]/.test(word) ? 1.5 : 0)
        + (sample.hasDiscussion ? 1 : 0);
      return {
        word,
        count: linkedCases.length,
        rarityPct: total ? Math.max(1, Math.round((linkedCases.length / total) * 100)) : 0,
        score,
        sampleRespondent: sample.respondent,
        sampleTools: sample.rawTools,
        sampleCluster: sample.clusterName,
        sampleSummary: sample.summary,
        sampleLink: sample.resourceLink
      };
    })
    .sort((a, b) => b.score - a.score || a.count - b.count)
    .slice(0, 12);

  const clusterStats = CLUSTERS.map(c => {
    const count = clusterCounts[c.id] || 0;
    const clusterCases = cases.filter(item => item.clusterId === c.id);
    const topKwMap = {};
    clusterCases.forEach(item => {
      (item.keywords || []).forEach(k => { topKwMap[k] = (topKwMap[k] || 0) + 1; });
    });
    const topKeywords = Object.entries(topKwMap).sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
    return {
      id: c.id,
      name: c.name,
      shortName: c.shortName,
      color: c.color,
      bg: c.bg,
      description: c.description,
      count,
      share: total ? Math.round((count / total) * 100) : 0,
      topKeywords
    };
  }).sort((a, b) => b.count - a.count);

  const highUsageRate = total ? Math.round((tierCounts.high / total) * 100) : 0;
  const followUpRate = total ? Math.round((followUpDoneCount / total) * 100) : 0;
  const discussionRate = total ? Math.round((discussionDoneCount / total) * 100) : 0;
  const linkShareRate = total ? Math.round((linkCount / total) * 100) : 0;
  const timeline = buildTimelineSeries_(cases);
  const executiveSummary = buildExecutiveSummary_(total, sortedConcepts, clusterStats, discussionStanceStats, wordCloud, followUpRate, discussionRate, cases, lessonMeta);

  return {
    totalResponses: total,
    uniqueTools: sortedConcepts.length,
    uniqueConcepts: sortedConcepts.length,
    highUsageCount: tierCounts.high,
    highUsageRate,
    followUpRate,
    discussionRate,
    linkCount,
    linkShareRate,
    tierCounts,
    topTools: sortedConcepts.slice(0, 10),
    topConcepts: sortedConcepts.slice(0, 10),
    discussionStanceStats,
    followUpBranchStats,
    wordCloud,
    edgeCaseKeywords,
    clusterStats,
    timeline,
    executiveSummary
  };
}

function buildTimelineSeries_(cases) {
  if (!cases.length) {
    return [{ label: '대기 중', count: 0, cumulative: 0 }];
  }
  const buckets = {};
  cases.forEach(c => {
    const d = new Date(c.timestamp);
    const label = isNaN(d.getTime())
      ? c.timeLabel
      : Utilities.formatDate(d, 'Asia/Seoul', 'MM/dd HH:mm').slice(0, 10) + '0';
    buckets[label] = (buckets[label] || 0) + 1;
  });
  let cum = 0;
  const series = Object.entries(buckets).map(([label, count]) => {
    cum += count;
    return { label, count, cumulative: cum };
  });
  if (series.length === 1) {
    return [{ label: '시작', count: 0, cumulative: 0 }, series[0]];
  }
  return series.slice(-16);
}

function buildExecutiveSummary_(total, sortedConcepts, clusterStats, stanceStats, wordCloud, followUpRate, discussionRate, cases, lessonMeta) {
  if (total === 0) {
    return {
      headline: '아직 등록된 교과 설문·토의 응답이 없습니다.',
      bullets: ['학생들이 교과서 연계 구글 폼을 제출하면 꼬리물기 응답 분포, 토의 입장, 워드클라우드가 실시간 생성됩니다.'],
      highlights: []
    };
  }
  const pageTag = lessonMeta && lessonMeta.pageRange ? `(${lessonMeta.pageRange})` : '';
  const topConcept = sortedConcepts[0]?.name || '핵심 개념';
  const secondConcept = sortedConcepts[1]?.name;
  const topCluster = clusterStats[0];
  const topStance = stanceStats[0];
  const topKeywords = wordCloud.slice(0, 5).map(w => w.word);

  const headline = `교과서${pageTag} 연계 설문에 총 ${total}명이 참여했으며, '${topCluster.name}'(${topCluster.share}%) 중심의 사고 흐름이 두드러집니다.`;
  const bullets = [
    `가장 많이 언급된 교과 개념은 ${topConcept}${secondConcept ? ' · ' + secondConcept : ''}이며, 꼬리물기 질문 응답률은 ${followUpRate}%, 토의 문제 참여율은 ${discussionRate}%입니다.`,
    topStance
      ? `토의 입장 분포에서는 '${topStance.name}'(${topStance.share}%, ${topStance.count}명)이 가장 높은 비중을 보였습니다.`
      : `핵심 반복 키워드는 [${topKeywords.join(', ')}] 순으로 집계되었습니다.`,
    `핵심 키워드 [${topKeywords.join(', ')}]를 중심으로 소수의 독창적 반론·절충안(엣지케이스)까지 함께 토의 자료로 활용할 수 있습니다.`
  ];

  const highlights = cases
    .slice()
    .sort((a, b) => (b.hasDiscussion ? 40 : 0) + (b.details || '').length - ((a.hasDiscussion ? 40 : 0) + (a.details || '').length))
    .slice(0, 3)
    .map(c => ({
      respondent: c.respondent,
      tools: (c.tools || []).slice(0, 2).join(', '),
      clusterName: c.clusterName,
      summary: c.summary,
      resourceLink: c.resourceLink
    }));

  return { headline, bullets, highlights };
}

function loadAnalysisCache_(ss) {
  const s = ss.getSheetByName(SHEET_NAMES.CACHE);
  if (!s || s.getLastRow() < 2) return {};
  const rows = s.getRange(2, 1, s.getLastRow() - 1, 7).getValues();
  const map = {};
  rows.forEach(r => {
    const hash = String(r[0] || '').trim();
    if (!hash) return;
    map[hash] = {
      rowHash: hash,
      keywords: String(r[1] || '').split(',').map(x => x.trim()).filter(Boolean),
      clusterId: String(r[2] || '').trim() || 'concept',
      clusterName: String(r[3] || '').trim(),
      summary: String(r[4] || '').trim(),
      tools: String(r[5] || '').trim()
    };
  });
  return map;
}

function saveAnalysisCache_(ss, updates) {
  const s = ensureHelperSheet_(ss, SHEET_NAMES.CACHE, ['rowHash', 'keywords', 'clusterId', 'clusterName', 'summary', 'tools', 'updatedAt']);
  const now = new Date().toISOString();
  const rows = updates.map(u => [
    u.rowHash,
    (u.keywords || []).join(', '),
    u.clusterId,
    u.clusterName,
    u.summary,
    u.tools || '',
    now
  ]);
  if (rows.length) {
    s.getRange(s.getLastRow() + 1, 1, rows.length, 7).setValues(rows);
  }
}

function rebuildAnalysisCache() {
  requireAdminSession_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const s = ss.getSheetByName(SHEET_NAMES.CACHE);
  if (s && s.getLastRow() >= 2) {
    s.getRange(2, 1, s.getLastRow() - 1, 7).clearContent();
  }
  bumpDataVersion_();
  SpreadsheetApp.getUi().alert('분석 캐시가 초기화되었습니다. 대시보드에서 최신 기준으로 재분석됩니다.');
}

/**
 * 교과서(고_인공지능 기초 p.14~17) 분기형 꼬리물기 + 토의 문제 학생 응답 샘플 8건 추가
 */
function seedSampleResponses() {
  requireAdminSession_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = getResponseSheet_(ss);
  if (!sheet) {
    setupSurveySpreadsheetInternal_();
    sheet = getResponseSheet_(ss);
  }
  const now = Date.now();
  const samples = [
    [new Date(now - 3600000 * 4.5), '1학년', '1반', '알파고냥이', 'A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다', '인간은 인식-추론-학습-예측-문제해결-생성 단계를 거쳐 식물 상태까지 돌보는 유연한 지능을 발휘함.', '자율주행 자동차가 보행자를 인식하고 브레이크를 예측 제어하는 과정도 유사하지만 돌발 상황 윤리 판단에는 한계가 있음.', '조건부 찬성(안전장치·기준 보완)', '튜링 테스트를 통과하면 기능적 지능은 인정하되, 인간과 같은 의식이 있다고 단정하기보다 목적별 보조 지능으로 구분해야 함.', '기계가 스스로 목표를 수정할 때에도 튜링 테스트 기준을 그대로 쓸 수 있을까?'],
    [new Date(now - 3600000 * 4.0), '1학년', '1반', '화분지킴이', 'B. 개념은 알겠으나 실생활 사례나 작동 원리가 헷갈린다', '튜링 테스트와 존 설의 중국어 방 사고 실험이 정확히 어떤 점에서 대립하는지 헷갈림.', '질문자 입장에서는 같아 보이는데 왜 중국어 방에서는 지능이 아니라고 하는지 실제 챗봇 사례와 비교가 필요함.', '신중·규제 우선(한계·위험 관리 우선)', '규칙 책자만 보고 한자를 조합하는 것은 단순 기호 조작이므로 내용을 이해했다고 보기 어려움.', '챗봇이 틀린 정보를 그럴듯하게 말할 때도 튜링 테스트를 통과할 수 있지 않을까?'],
    [new Date(now - 3600000 * 3.5), '1학년', '2반', '미래엔지니어', 'A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다', '컴퓨터 지능은 방대한 데이터를 학습해 패턴을 찾는 데 강하고, 이미테이션 게임에서 인간처럼 응답하는 모방 능력이 핵심임.', '번역기나 AI 튜터는 빠르게 답변하지만 학습 데이터 편향이 있으면 잘못된 추론을 반복할 수 있음.', '찬성(적극 인정·도입 우선)', '외부에서 관찰했을 때 인간과 구분할 수 없을 정도로 합리적 문제 해결을 수행한다면 실용적 관점에서 지능을 인정할 수 있음.', '내부 사고 과정보다 사회적 역할과 책임 기준을 먼저 정하는 절충안은 어떨까?'],
    [new Date(now - 3600000 * 3.0), '1학년', '2반', '호기심로봇', 'C. 용어가 낯설어 기초 개념부터 다시 확인이 필요하다', '이미테이션 게임과 추론이라는 단어의 정확한 차이가 아직 낯설게 느껴짐.', '그림 I-1의 화분 식물 사례처럼 쉬운 일상 예시로 추론과 예측의 차이를 다시 짚어주시면 좋겠음.', '조건부 찬성(안전장치·기준 보완)', '단순 암기 응답이 아니라 새로운 상황에서 스스로 판단을 내릴 수 있을 때만 지능으로 인정해야 함.', '컴퓨터가 실수했을 때 개발자와 사용자 중 누가 책임지는지 함께 토의하고 싶음.'],
    [new Date(now - 3600000 * 2.5), '1학년', '1반', '논리왕민수', 'A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다', '인간 지능은 맥락과 감정을 함께 고려해 의사결정을 하지만 인공지능은 확률과 탐색 알고리즘 중심으로 최적값을 계산함.', '의료 영상 진단 AI가 병변을 잘 찾아내도 희귀 질환이나 데이터 밖 상황에서는 오판할 수 있음.', '신중·규제 우선(한계·위험 관리 우선)', '중국어 방의 사람처럼 의미를 모른 채 출력만 하는 시스템에 진정한 지능을 부여하면 과도한 신뢰 위험이 커짐.', '튜링 테스트 외에 의미 이해와 상식 추론을 검증하는 새로운 테스트를 만들면 어떨까?'],
    [new Date(now - 3600000 * 2.0), '1학년', '2반', '새벽별빛', 'B. 개념은 알겠으나 실생활 사례나 작동 원리가 헷갈린다', '학습과 예측의 경계가 교과서 그림에서 비슷해 보여서 구분 기준이 헷갈렸음.', '스팸 메일 필터처럼 과거 데이터를 학습해 미래 메일을 예측 분류하는 예시를 들으면 더 명확할 것 같음.', '조건부 찬성(안전장치·기준 보완)', '인간의 생물학적 지능과 똑같지는 않더라도 특정 영역의 문제 해결 지능으로 인정하고 검증 절차를 두어야 함.', '의료·자율주행 분야에서는 인간 최종 확인 절차를 필수로 두는 절충안을 제안함.'],
    [new Date(now - 3600000 * 1.5), '1학년', '1반', '자율주행러', 'A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다', '12쪽 자율주행 자동차가 좌회전과 직진 사이에서 자전거 보행자를 인식해 의사결정하는 것이 지능 시스템의 대표 사례임.', '악천후로 센서 인식이 흐려지거나 도로 표지판이 훼손된 반례 상황에서는 추론 오류가 발생할 수 있음.', '신중·규제 우선(한계·위험 관리 우선)', '모방 능력만으로 지능을 인정하면 자율주행 사고 시 책임 소재가 불명확해지므로 설명 가능성과 안전 규제가 우선되어야 함.', '완전 자율주행 전 단계에서는 운전자 개입 알림 기준을 어떻게 정해야 할까?'],
    [new Date(now - 3600000 * 1.0), '1학년', '2반', '코딩초보', 'C. 용어가 낯설어 기초 개념부터 다시 확인이 필요하다', '생성 지능과 문제 해결 지능이 어떻게 이어지는지 처음 접해서 어렵게 느껴짐.', '식물 성장 일지 작성 예시처럼 학생이 직접 AI로 아이디어를 생성해보는 짧은 체험이 있으면 좋겠음.', '찬성(적극 인정·도입 우선)', '사람처럼 보이도록 설계된 대화형 AI가 실제로 학습과 생활 문제를 해결해 준다면 지능적 존재로 볼 수 있다고 생각함.', '기계가 감정을 흉내 내는 것과 진짜 느끼는 것은 어떻게 구별할 수 있을까?']
  ];

  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, samples.length, SURVEY_HEADERS.length).setValues(samples);
  sheet.getRange(startRow, 1, samples.length, SURVEY_HEADERS.length).setWrap(true).setVerticalAlignment('top');
  sheet.getRange(startRow, 1, samples.length, 1).setNumberFormat('yyyy-MM-dd HH:mm');

  syncGradeClassTabsInternal_();
  bumpDataVersion_();
}
