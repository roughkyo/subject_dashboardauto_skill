// Code.gs 문법, 한국어 교과·평가 키워드 짤림 방지, 분기형 꼬리물기·토의 헤더 매핑, 집계 유닛 테스트
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const codePath = fs.existsSync(path.join(__dirname, '..', 'templates', 'Code.gs'))
  ? path.join(__dirname, '..', 'templates', 'Code.gs')
  : path.join(__dirname, '..', 'apps_script', 'Code.gs');
const code = fs.readFileSync(codePath, 'utf8');
const sandbox = {
  Utilities: {
    formatDate: () => '12/05 09:00',
    computeDigest: () => [1, 2, 3, 4],
    base64Encode: () => 'abcd1234',
    DigestAlgorithm: { MD5: 'MD5' }
  },
  Session: { getScriptTimeZone: () => 'Asia/Seoul' }
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

// 1. 한국어 교과·평가 복합명사 짤림 방지 테스트
const k1 = sandbox.extractKoreanKeywords_('수행평가에서 인공 지능과 기계 학습 원리 탐구함');
assert(k1.includes('수행평가'), '수행평가 보존 실패');
assert(!k1.includes('수행평'), '수행평 짤림 잔존');
assert(k1.includes('인공지능') && k1.includes('기계학습'), '인공지능/기계학습 복합어 정규화 실패');

const k2 = sandbox.extractKoreanKeywords_('데이터 편향과 자율 주행의 탐색 알고리즘을 찬반 토론으로 점검');
assert(k2.includes('데이터편향') && k2.includes('자율주행') && k2.includes('탐색알고리즘') && k2.includes('찬반토론'), '교과 복합명사 정규화 실패');

const k3 = sandbox.extractKoreanKeywords_('바이브 코딩으로 형성 평가를 만들어 해커톤 진행');
assert(k3.includes('바이브코딩') && k3.includes('형성평가') && k3.includes('해커톤'), '바이브코딩/형성평가/해커톤 추출 실패');

// 2. 학년/반 + 분기형 다중 꼬리물기 + 토의 헤더 동적 매핑 테스트
const branchHeaders = [
  '타임스탬프', '학년', '반', '닉네임',
  '1️⃣ [핵심 개념] 교과서 p.14~17 핵심 원리를 설명할 수 있나요?',
  '2️⃣ [꼬리물기 A-1] 핵심 원리 사례와 작동 이유',
  '3️⃣ [꼬리물기 A-2] 한계를 보이는 반례 상황',
  '2️⃣ [꼬리물기 B-1] 가장 헷갈렸던 개념',
  '3️⃣ [꼬리물기 B-2] 헷갈린 이유와 차이점',
  '4️⃣ [토의 입장] 튜링 테스트 통과만으로 지능을 인정할 수 있는가?',
  '5️⃣ [토의 주장] 교과서 개념 근거',
  '6️⃣ [토의 확장] 상대 입장에 대한 질문 또는 절충안'
];
const colMapBranch = sandbox.resolveColumnMap_(branchHeaders);
assert.strictEqual(colMapBranch.grade, 1);
assert.strictEqual(colMapBranch.classNum, 2);
assert.strictEqual(colMapBranch.respondent, 3);
assert.strictEqual(colMapBranch.coreCols.length, 1);
assert.strictEqual(colMapBranch.followUpCols.length, 4);
assert.strictEqual(colMapBranch.discussionStanceCol, 9);
assert.strictEqual(colMapBranch.discussionCols.length, 3);

// 3. 분기형 응답 행에서 타지 않은 분기 빈 열 자동 제외 테스트
const sparseRowA = [
  new Date(), '1학년', '1반', '튜링탐구자',
  'A. 명확히 설명 가능',
  '인간의 인식·추론·학습과 자율주행 센서 판단 연결',
  '악천후에서 센서 오인식 반례 발생',
  '', // B 분기 미선택
  '', // B 분기 미선택
  '신중·규제 우선(한계·위험 관리 우선)',
  '중국어 방 사고 실험처럼 기호 조작만으로는 의미 이해가 아님',
  '실제 물리 환경 상호작용 기준을 추가하면 어떨까?'
];
const qaPairs = sandbox.extractStructuredQaPairs_(sparseRowA, branchHeaders, colMapBranch);
assert.strictEqual(qaPairs.length, 6, '빈 분기 열 제외 후 정확히 6개 문항 추출되어야 함');
assert.strictEqual(qaPairs.filter(p => p.category === 'followup').length, 2);
assert.strictEqual(qaPairs.filter(p => p.category === 'discussion').length, 3);

// 4. 학년/반 미포함 헤더 & 레거시 7열 헤더 호환 테스트
const colMapNoGrade = sandbox.resolveColumnMap_([
  '타임스탬프', '닉네임',
  '1️⃣ [핵심 개념] 원리 선택',
  '2️⃣ [꼬리물기] 이유',
  '4️⃣ [토의 입장] 찬반',
  '5️⃣ [토의 주장] 근거'
]);
assert.strictEqual(colMapNoGrade.grade, -1);
assert.strictEqual(colMapNoGrade.respondent, 1);
assert.strictEqual(colMapNoGrade.discussionStanceCol, 4);

const colMapLegacy = sandbox.resolveColumnMap_([
  '타임스탬프', '닉네임',
  '1️⃣ 자주 사용하는 AI / 디지털 도구 이름',
  '2️⃣ 어떤 상황에서?',
  '3️⃣ 구체적으로 어떻게 활용하였는지 적어주세요',
  '4️⃣ 지금은 잘 활용하고 있나요?',
  '5️⃣ 자료 링크를 올려주실 수 있을까요?'
]);
assert.strictEqual(colMapLegacy.isLegacyFormat, true);
assert.strictEqual(colMapLegacy.tools, 2);
assert.strictEqual(colMapLegacy.link, 6);

// 5. 교과 집계 엔진(computeAggregations_) 테스트
const mockCases = [
  {
    respondent: '튜링탐구자',
    tools: ['인공지능', '자율주행'],
    rawTools: '인공지능, 자율주행',
    situation: '인간의 인식 추론 학습',
    details: '중국어 방 사고 실험처럼 기호 조작 한계',
    usageTier: 'high',
    followUpCount: 2,
    hasDiscussion: true,
    discussionStance: '신중·규제 우선(한계·위험 관리 우선)',
    hasLink: false,
    resourceLink: '',
    keywords: ['인공지능', '자율주행', '중국어방'],
    clusterId: 'critical',
    clusterName: '비판적 사고·윤리·한계',
    summary: '중국어 방 논증 기반 신중 입장',
    timestamp: '2026-12-05T00:10:00.000Z',
    timeLabel: '12/05 09:10',
    qaPairs
  },
  {
    respondent: '미래엔지니어',
    tools: ['튜링 테스트'],
    rawTools: '튜링 테스트',
    situation: '이미테이션 게임 모방 원리',
    details: '기능적 문제 해결 성능 인정',
    usageTier: 'high',
    followUpCount: 1,
    hasDiscussion: true,
    discussionStance: '찬성(적극 인정·도입 우선)',
    hasLink: false,
    resourceLink: '',
    keywords: ['튜링테스트', '이미테이션게임'],
    clusterId: 'discussion_pro',
    clusterName: '토의: 찬성·적극 활용',
    summary: '튜링 테스트 기능적 지능 인정',
    timestamp: '2026-12-05T00:20:00.000Z',
    timeLabel: '12/05 09:20',
    qaPairs: [
      { colIndex: 4, header: branchHeaders[4], value: 'A. 명확히 설명 가능', category: 'core' },
      { colIndex: 7, header: branchHeaders[7], value: '모방 게임 기준', category: 'followup' }
    ]
  }
];
const agg = sandbox.computeAggregations_(mockCases, { pageRange: 'p.14~17' });
assert.strictEqual(agg.totalResponses, 2);
assert.strictEqual(agg.followUpRate, 100);
assert.strictEqual(agg.discussionRate, 100);
assert.strictEqual(agg.discussionStanceStats.length, 2);
assert.strictEqual(agg.followUpBranchStats.length, 3);
assert(agg.wordCloud.length > 0, '워드클라우드 생성 실패');
assert(agg.executiveSummary.headline.includes('p.14~17'), '교과 요약 헤드라인 생성 실패');

// 6. 시트명 및 컬럼 레터 유틸 테스트
assert.strictEqual(sandbox.columnToLetter_(2), 'B');
assert.strictEqual(sandbox.columnToLetter_(27), 'AA');
assert.strictEqual(sandbox.sanitizeSheetName_('인공지능기초/1학년:1반'), '인공지능기초_1학년_1반');

// 7. Suite A: p.146~148 합성곱 신경망(CNN) & 전이 학습 NLP 키워드·개념 추출 테스트
const cnnSentence = '합성곱 신경망의 합성곱 층과 최대 풀링, 풀링 층, 완전 연결 계층에서 커널로 특징 추출 후 전이 학습 수행';
const cnnKw = sandbox.extractKoreanKeywords_(cnnSentence);
['합성곱신경망', '합성곱층', '최대풀링', '풀링층', '완전연결계층', '특징추출', '전이학습'].forEach(term => {
  assert(cnnKw.includes(term), `CNN 복합어 추출 실패: ${term}`);
});
const cnnMaxPoolLayer = sandbox.extractKoreanKeywords_('최대 풀링 층에서 특징을 줄임');
assert(cnnMaxPoolLayer.includes('최대풀링층'), '최대풀링층 복합어 정규화 실패');
const cnnConcepts = sandbox.extractConcepts_(cnnSentence);
assert(cnnConcepts.includes('합성곱 신경망(CNN)'), 'CNN 개념 정규화 실패');
assert(cnnConcepts.includes('전이 학습·사전 훈련'), '전이 학습 개념 정규화 실패');

// 8. Suite B: Mock FormApp + SpreadsheetApp 2-Pass createCourseFormAndSync 드라이런 (p.146~148 블루프린트)
const blueprintPath = fs.existsSync(path.join(__dirname, '..', 'templates', 'survey_blueprint_sample_p146-148.json'))
  ? path.join(__dirname, '..', 'templates', 'survey_blueprint_sample_p146-148.json')
  : path.join(__dirname, '..', 'secondary_data', 'survey_blueprint_p146-148.json');
const cnnBlueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

function createMockEnv() {
  const sheets = [];
  function makeSheet(name) {
    const data = [];
    const formulas = {};
    let hidden = false;
    return {
      getName: () => name,
      setName: (n) => { name = n; },
      getLastRow: () => data.length,
      getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 0),
      appendRow: (row) => { data.push([...row]); },
      getRange: (r, c, nr, nc) => {
        if (typeof r === 'string') {
          return {
            setFormula: (f) => { formulas[r] = f; },
            getFormula: () => formulas[r] || ''
          };
        }
        return {
          getValues: () => {
            const out = [];
            for (let i = 0; i < (nr || 1); i++) {
              const row = data[(r - 1) + i] || [];
              const slice = [];
              for (let j = 0; j < (nc || 1); j++) slice.push(row[(c - 1) + j] !== undefined ? row[(c - 1) + j] : '');
              out.push(slice);
            }
            return out;
          },
          setValues: (vals) => {
            vals.forEach((v, idx) => { data[(r - 1) + idx] = [...v]; });
            return { setFontWeight: () => ({}) };
          },
          setFontWeight: () => ({}),
          setWrap: () => ({ setVerticalAlignment: () => ({}) }),
          setNumberFormat: () => ({})
        };
      },
      setFrozenRows: () => {},
      hideSheet: () => { hidden = true; },
      isHidden: () => hidden,
      _data: data,
      _formulas: formulas
    };
  }
  const initialSheet = makeSheet('시트1');
  sheets.push(initialSheet);

  const mockSS = {
    getId: () => 'mock-ss-id',
    getName: () => '교과용 테스트 시트',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/mock-ss-id/edit',
    getSheets: () => sheets,
    getSheetByName: (n) => sheets.find(s => s.getName() === n) || null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.push(s); return s; }
  };

  let createdFormRecord = null;
  const mockFormApp = {
    DestinationType: { SPREADSHEET: 'SPREADSHEET' },
    PageNavigationType: { SUBMIT: 'SUBMIT' },
    create: (title) => {
      const items = [];
      const pageBreaks = [];
      const formObj = {
        _title: title,
        _collectEmail: null,
        _requireLogin: null,
        _items: items,
        _pageBreaks: pageBreaks,
        setDescription: () => {},
        setCollectEmail: (v) => { formObj._collectEmail = v; },
        setRequireLogin: (v) => { formObj._requireLogin = v; },
        getId: () => 'mock-form-id',
        getPublishedUrl: () => 'https://docs.google.com/forms/d/e/mock/viewform',
        getEditUrl: () => 'https://docs.google.com/forms/d/mock/edit',
        addListItem: () => {
          const it = { _kind: 'list', _title: '', _choices: [], setTitle(t){this._title=t;return this;}, setHelpText(){return this;}, setRequired(){return this;}, setChoiceValues(c){this._choices=c;return this;}, createChoice(l,g){return {label:l,goTo:g};}, setChoices(c){this._choices=c;return this;} };
          items.push(it); return it;
        },
        addMultipleChoiceItem: () => {
          const it = { _kind: 'mc', _title: '', _choices: [], setTitle(t){this._title=t;return this;}, setHelpText(){return this;}, setRequired(){return this;}, setChoiceValues(c){this._choices=c;return this;}, createChoice(l,g){return {label:l,goTo:g};}, setChoices(c){this._choices=c;return this;} };
          items.push(it); return it;
        },
        addTextItem: () => {
          const it = { _kind: 'text', _title: '', setTitle(t){this._title=t;return this;}, setHelpText(){return this;}, setRequired(){return this;} };
          items.push(it); return it;
        },
        addParagraphTextItem: () => {
          const it = { _kind: 'paragraph', _title: '', setTitle(t){this._title=t;return this;}, setHelpText(){return this;}, setRequired(){return this;} };
          items.push(it); return it;
        },
        addCheckboxItem: () => {
          const it = { _kind: 'checkbox', _title: '', setTitle(t){this._title=t;return this;}, setHelpText(){return this;}, setRequired(){return this;}, setChoiceValues(){return this;} };
          items.push(it); return it;
        },
        addScaleItem: () => {
          const it = { _kind: 'scale', _title: '', setTitle(t){this._title=t;return this;}, setHelpText(){return this;}, setRequired(){return this;}, setBounds(){return this;}, setLabels(){return this;} };
          items.push(it); return it;
        },
        addPageBreakItem: () => {
          const pb = { _kind: 'pageBreak', _title: '', _goTo: null, setTitle(t){this._title=t;return this;}, setHelpText(){return this;}, setGoToPage(target){this._goTo=target;return this;} };
          pageBreaks.push(pb); return pb;
        },
        setDestination: () => {
          const respSheet = makeSheet('설문지 응답 시트1');
          respSheet.appendRow(['타임스탬프', ...items.map(i => i._title)]);
          sheets.push(respSheet);
        }
      };
      createdFormRecord = formObj;
      return formObj;
    }
  };

  return {
    mockSS,
    mockFormApp,
    getCreatedForm: () => createdFormRecord,
    SpreadsheetApp: { getActiveSpreadsheet: () => mockSS, flush: () => {} },
    FormApp: mockFormApp,
    DriveApp: { getFileById: () => ({ getParents: () => ({ hasNext: () => false }), moveTo: () => {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => k === 'ADMIN_PIN' ? '9999' : null }) },
    CacheService: {
      _store: {},
      getDocumentCache: () => ({ get: () => '1', put: () => {} }),
      getScriptCache() {
        const st = this._store;
        return {
          get: (k) => st[k] || null,
          put: (k, v) => { st[k] = String(v); },
          remove: (k) => { delete st[k]; }
        };
      }
    }
  };
}

const mockEnv = createMockEnv();
sandbox.SpreadsheetApp = mockEnv.SpreadsheetApp;
sandbox.FormApp = mockEnv.FormApp;
sandbox.DriveApp = mockEnv.DriveApp;
sandbox.PropertiesService = mockEnv.PropertiesService;
sandbox.CacheService = mockEnv.CacheService;

// 8-0. F12 개발자 도구 보안 방어 검증 (위조 bypassPin / isModalAdmin 차단 + 5회 실패 잠금)
const spoofRes = sandbox.createCourseFormAndSync({ courseName: '해킹시도', bypassPin: true, isModalAdmin: true, useGradeClass: true });
assert.strictEqual(spoofRes.status, 'PIN_REQUIRED', 'F12 위조 bypassPin/isModalAdmin 차단 실패');

// 5회 PIN 오류 시 10분 잠금 검증
for (let i = 1; i <= 4; i++) {
  const r = sandbox.verifyAdminPin('0000');
  assert.strictEqual(r.ok, false);
}
const lock5 = sandbox.verifyAdminPin('0000');
assert.strictEqual(lock5.ok, false);
assert(lock5.message.includes('잠겼습니다'), '5회 오류 잠금 실패');
const blockedEvenValid = sandbox.verifyAdminPin('9999');
assert.strictEqual(blockedEvenValid.ok, false, '잠금 중 올바른 PIN도 차단되어야 함');
mockEnv.CacheService._store = {}; // 테스트용 잠금 해제
const validPinRes = sandbox.verifyAdminPin('9999');
assert.strictEqual(validPinRes.ok, true, '올바른 관리자 PIN 검증 실패');
assert(validPinRes.spreadsheetUrl.includes('spreadsheets'), '인증 후 시트 URL 반환 실패');

// 8-1. 학년/반 미포함 재확인 게이트 동작 검증 (관리자 PIN 포함)
const gateRes = sandbox.createCourseFormAndSync({ courseName: 'CNN 미확인 테스트', useGradeClass: false, confirmedNoGradeClass: false, adminPin: '9999' });
assert.strictEqual(gateRes.status, 'CONFIRM_NO_GRADE_CLASS', '학년/반 미포함 재확인 게이트 실패');

// 8-2. p.146~148 CNN 블루프린트 실제 2-Pass 분기 폼 생성 검증 (관리자 PIN 포함)
const createRes = sandbox.createCourseFormAndSync({ ...cnnBlueprint, adminPin: '9999' });
assert.strictEqual(createRes.status, 'CREATED', 'CNN 블루프린트 폼 생성 실패');
assert.strictEqual(createRes.createdTabs.length, 9, '3학년 x 3반 = 9개 탭 생성 실패');

const formObj = mockEnv.getCreatedForm();
assert.strictEqual(formObj._collectEmail, false, '이메일 수집 OFF 설정 누락');
assert.strictEqual(formObj._requireLogin, false, '로그인 요구 OFF 설정 누락');
assert.strictEqual(formObj._pageBreaks.length, 4, 'PageBreakItem 4개(followup_a/b/c, discussion) 생성 실패');

// 1차 핵심 개념 선택지가 followup_a/b/c PageBreakItem에 정확히 연결되었는지 검증
const coreMc = formObj._items.find(i => i._kind === 'mc' && i._title.includes('핵심 개념'));
assert(coreMc && coreMc._choices.length === 3, '핵심 개념 분기 문항 누락');
assert.strictEqual(coreMc._choices[0].goTo, formObj._pageBreaks[0], '선택지 A가 followup_a에 연결되지 않음');
assert.strictEqual(coreMc._choices[1].goTo, formObj._pageBreaks[1], '선택지 B가 followup_b에 연결되지 않음');
assert.strictEqual(coreMc._choices[2].goTo, formObj._pageBreaks[2], '선택지 C가 followup_c에 연결되지 않음');

// 각 꼬리물기 섹션 종료 후 discussion PageBreakItem 합류 검증 (오프바이원 버그 방지)
// _pageBreaks[1]은 followup_a 끝 경계(=followup_b 시작), _pageBreaks[2]는 followup_b 끝, _pageBreaks[3]은 followup_c 끝
const discPb = formObj._pageBreaks[3];
assert.strictEqual(formObj._pageBreaks[1]._goTo, discPb, 'followup_a 종료 후 discussion 합류 연결 누락');
assert.strictEqual(formObj._pageBreaks[2]._goTo, discPb, 'followup_b 종료 후 discussion 합류 연결 누락');
assert.strictEqual(formObj._pageBreaks[3]._goTo, discPb, 'followup_c 종료 후 discussion 합류 연결 누락');

// 학년/반 QUERY 수식 열 문자 정합성 검증 (B=학년, C=반)
const tab11 = mockEnv.mockSS.getSheetByName('인공지능 기초_1학년_1반');
assert(tab11 && tab11._formulas['A1'].includes("WHERE B = '1학년' AND C = '1반'"), 'QUERY 수식 열 문자 매핑 오류');

// 8-3. 생성된 시트 헤더에 실제 p.146~148 CNN 학생 분기 응답(A/B/C 각 1명) 투입 후 대시보드 집계 검증
const respSheet = mockEnv.mockSS.getSheetByName('설문지 응답 시트1');
const generatedHeaders = respSheet._data[0];
assert.strictEqual(generatedHeaders.length, 14, '타임스탬프+학년+반+닉네임+핵심1+꼬리6+토의3 = 14열 기대');

respSheet.appendRow([
  new Date(), '1학년', '1반', '커널마스터',
  'A. 개념과 원리를 사례를 들어 명확히 설명할 수 있다',
  '합성곱 층은 커널로 고양이 이미지 특징을 추출하고, 최대 풀링 층은 크기를 줄여 완전 연결 계층으로 넘깁니다.',
  'ImageNet 사전 훈련 모델을 의료 데이터셋에 전이 학습할 때 영상 촬영 환경 차이가 크면 오분류가 생길 수 있습니다.',
  '', '', '', '',
  '조건부 찬성(안전장치·보완 전제)',
  'ILSVRC 오류율이 인간보다 낮아졌어도 전이 학습 시 도메인 편향 검증이 필요하므로 의사 최종 확인을 병행해야 합니다.',
  '양성/악성 판별 근거 영역(히트맵)을 함께 보여주면 신뢰도가 높아지지 않을까요?'
]);
respSheet.appendRow([
  new Date(), '1학년', '2반', '풀링탐험가',
  'B. 개념은 알겠으나 실생활 사례나 작동 원리가 헷갈린다',
  '', '',
  '최대 풀링과 합성곱 연산의 차이',
  'Image kernels에서 커널 가중치 곱셈 후 더하는 과정을 보고서야 특징 추출 원리가 이해됐습니다.',
  '', '',
  '신중·규제 우선(한계·위험 관리 우선)',
  '의료 데이터셋은 일반 사물 사진과 다르므로 높은 정확도 수치만 믿고 자동 진단을 확대하는 것은 위험합니다.',
  '소수 희귀 질환 데이터에 대한 추가 검증 기준은 어떻게 세울 수 있을까요?'
]);
respSheet.appendRow([
  new Date(), '1학년', '3반', '비전새내기',
  'C. 용어 자체가 낯설고 기초 개념부터 다시 확인이 필요하다',
  '', '', '', '',
  '전이 학습과 커널 용어',
  'CNN EXPLAINER 사이트의 고양이 사진 단계별 변환을 교실에서 함께 따라 해보고 싶습니다.',
  '찬성(적극 인정·도입 우선)',
  '대량의 데이터로 사전 훈련된 모델을 활용하면 의료 영상 판독 속도와 정확도를 크게 높일 수 있습니다.',
  ''
]);

const cnnDash = sandbox.getDashboardData({ sheetName: '설문지 응답 시트1', isModalAdmin: true });
assert.strictEqual(cnnDash.isAdmin, false, '미인증 방문자 위조 isModalAdmin 차단 실패');
assert.strictEqual(cnnDash.spreadsheetUrl, '', '미인증 방문자에게 spreadsheetUrl이 노출됨');
const adminDash = sandbox.getDashboardData({ sheetName: '설문지 응답 시트1', adminPin: '9999' });
assert.strictEqual(adminDash.isAdmin, true, '관리자 PIN 인증 후 isAdmin:true 기대');
assert(adminDash.spreadsheetUrl.includes('spreadsheets'), '관리자 인증 후 spreadsheetUrl 반환 실패');
assert.strictEqual(cnnDash.stats.totalResponses, 3, 'CNN 응답 3건 집계 실패');
assert.strictEqual(cnnDash.stats.followUpRate, 100, 'CNN 꼬리물기 응답률 100% 기대');
assert.strictEqual(cnnDash.stats.discussionRate, 100, 'CNN 토의 참여율 100% 기대');
assert.strictEqual(cnnDash.stats.discussionStanceStats.length, 3, 'CNN 토의 입장 3개 집계 실패');
assert.strictEqual(cnnDash.cases[0].qaPairs.length, 5, '비전새내기(C분기) 실제 응답 문항만 5개 추출되어야 함');
assert.strictEqual(cnnDash.cases[2].qaPairs.length, 6, '커널마스터(A분기) 실제 응답 문항만 6개 추출되어야 함');

console.log('ALL TESTS PASSED! (Curriculum NLP + CNN p.146-148 + Mock FormApp 2-Pass Branching + Aggregation)');
