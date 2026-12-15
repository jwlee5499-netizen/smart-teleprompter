import { WordToken, ScriptLine, ChapterMarker } from '../types';

export const globalAudioState = {
  volume: 0,
  lastVoiceTime: 0,
  lastLoudVoiceTime: 0,
  lastTranscript: '',
  lastTranscriptTime: 0,
  matchStatus: 'idle' as 'idle' | 'matched' | 'searching' | 'resyncing',
  lastMatchZone: 'NONE' as string,
  srRunning: false,
  srRecoveries: 0,
  noiseFloor: 0,
  debugLog: [] as string[],
  debugHeaderCount: 0,
  debugScriptLines: [] as ScriptLine[],
  debugScriptTitle: '',
};

export function clearVoiceDebugLog(
  headerLines: string[] = [],
  scriptLines: ScriptLine[] = [],
  scriptTitle: string = ''
): void {
  globalAudioState.debugLog = [...headerLines];
  globalAudioState.debugHeaderCount = headerLines.length;
  globalAudioState.debugScriptLines = scriptLines;
  globalAudioState.debugScriptTitle = scriptTitle;
}

export function pushVoiceDebugLog(entry: string): void {
  globalAudioState.debugLog.push(entry);
  const maxTotal = globalAudioState.debugHeaderCount + 200;
  if (globalAudioState.debugLog.length > maxTotal) {
    // 헤더는 보존하고 오래된 이벤트만 회전 (최근 200개 이벤트 유지)
    globalAudioState.debugLog.splice(
      globalAudioState.debugHeaderCount,
      globalAudioState.debugLog.length - maxTotal
    );
  }
}

export function getVoiceDebugLogText(): string {
  if (globalAudioState.debugLog.length === 0) {
    return '[Smart Teleprompter 진단 로그] 아직 기록된 음성 인식 이벤트가 없습니다. 프롬프터를 시작하고 말씀하신 뒤 다시 눌러 주세요.';
  }

  const lines = globalAudioState.debugScriptLines;
  const headerPart = globalAudioState.debugLog.slice(0, globalAudioState.debugHeaderCount);
  const eventPart = globalAudioState.debugLog.slice(globalAudioState.debugHeaderCount);

  const contextLines: string[] = [];
  if (lines.length > 0) {
    // 이벤트에 등장한 토큰 인덱스의 범위를 자동 추출해 실제 테스트 구간 대본 줄을 포함
    let minTok = Infinity;
    let maxTok = -1;
    for (const ev of eventPart) {
      const matches = ev.matchAll(/(?:cur=|->\s*)(\d+):/g);
      for (const m of matches) {
        const idx = Number(m[1]);
        if (Number.isFinite(idx)) {
          if (idx < minTok) minTok = idx;
          if (idx > maxTok) maxTok = idx;
        }
      }
    }

    let startLine = 0;
    let endLine = Math.min(lines.length - 1, 14);
    if (minTok <= maxTok) {
      let foundStart = -1;
      let foundEnd = -1;
      for (let i = 0; i < lines.length; i++) {
        const toks = lines[i].tokens;
        if (toks.length === 0) continue;
        const firstIdx = toks[0].index;
        const lastIdx = toks[toks.length - 1].index;
        if (foundStart === -1 && lastIdx >= minTok) foundStart = i;
        if (firstIdx <= maxTok) foundEnd = i;
      }
      if (foundStart !== -1 && foundEnd !== -1) {
        startLine = Math.max(0, foundStart - 2);
        endLine = Math.min(lines.length - 1, Math.min(foundEnd + 3, startLine + 39));
      }
    }

    contextLines.push(`--- Active Script Lines (L${startLine}..L${endLine}) ---`);
    for (let i = startLine; i <= endLine; i++) {
      const l = lines[i];
      contextLines.push(
        `L${i}(s${l.sentenceIndex}${l.isNonSpokenInsert ? ',NON_SPOKEN' : ''}): ${l.tokens
          .map((t) => `${t.index}:${t.word}`)
          .join(' ')}`
      );
    }
  }

  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  const lastTrAgo =
    globalAudioState.lastTranscriptTime > 0
      ? `${Math.round(now - globalAudioState.lastTranscriptTime)}ms ago`
      : 'never';
  const statusLine = `status: srRunning=${globalAudioState.srRunning}, srRecoveries=${globalAudioState.srRecoveries}, vol=${globalAudioState.volume}, floor=${Math.round(globalAudioState.noiseFloor)}, lastTranscript=${lastTrAgo}`;

  return [...headerPart, statusLine, ...contextLines, '--- Events ---', ...eventPart].join('\n');
}

interface IWindow extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
  AudioContext?: any;
  webkitAudioContext?: any;
}

/**
 * 토크형 촬영 출연자 구분 및 강조용 프리셋 컬러 팔레트
 */
export interface FontColorPreset {
  tag: string;
  label: string;
  hex: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
}

export const FONT_COLOR_PRESETS: FontColorPreset[] = [
  {
    tag: '노랑',
    label: '노랑 (출연자1)',
    hex: '#fde047',
    bgClass: 'bg-yellow-400',
    borderClass: 'border-yellow-400/60',
    textClass: 'text-yellow-300',
  },
  {
    tag: '하늘',
    label: '하늘 (출연자2)',
    hex: '#38bdf8',
    bgClass: 'bg-sky-400',
    borderClass: 'border-sky-400/60',
    textClass: 'text-sky-300',
  },
  {
    tag: '초록',
    label: '초록 (출연자3)',
    hex: '#4ade80',
    bgClass: 'bg-emerald-400',
    borderClass: 'border-emerald-400/60',
    textClass: 'text-emerald-300',
  },
  {
    tag: '핑크',
    label: '핑크 (출연자4)',
    hex: '#f472b6',
    bgClass: 'bg-pink-400',
    borderClass: 'border-pink-400/60',
    textClass: 'text-pink-300',
  },
  {
    tag: '주황',
    label: '주황 (출연자5)',
    hex: '#fb923c',
    bgClass: 'bg-orange-400',
    borderClass: 'border-orange-400/60',
    textClass: 'text-orange-300',
  },
  {
    tag: '보라',
    label: '보라 (출연자6)',
    hex: '#c084fc',
    bgClass: 'bg-purple-400',
    borderClass: 'border-purple-400/60',
    textClass: 'text-purple-300',
  },
  {
    tag: '민트',
    label: '민트 (출연자7)',
    hex: '#2dd4bf',
    bgClass: 'bg-teal-400',
    borderClass: 'border-teal-400/60',
    textClass: 'text-teal-300',
  },
  {
    tag: '연두',
    label: '연두 (출연자8)',
    hex: '#a3e635',
    bgClass: 'bg-lime-400',
    borderClass: 'border-lime-400/60',
    textClass: 'text-lime-300',
  },
  {
    tag: '라벤더',
    label: '라벤더 (출연자9)',
    hex: '#a5b4fc',
    bgClass: 'bg-indigo-300',
    borderClass: 'border-indigo-400/60',
    textClass: 'text-indigo-300',
  },
  {
    tag: '빨강',
    label: '빨강 (강조)',
    hex: '#f87171',
    bgClass: 'bg-red-400',
    borderClass: 'border-red-400/60',
    textClass: 'text-red-300',
  },
];

export const FONT_COLOR_MAP: Record<string, string> = {
  노랑: '#fde047',
  옐로우: '#fde047',
  yellow: '#fde047',
  하늘: '#38bdf8',
  파랑: '#60a5fa',
  블루: '#38bdf8',
  blue: '#38bdf8',
  초록: '#4ade80',
  그린: '#4ade80',
  green: '#4ade80',
  핑크: '#f472b6',
  분홍: '#f472b6',
  pink: '#f472b6',
  주황: '#fb923c',
  오렌지: '#fb923c',
  orange: '#fb923c',
  보라: '#c084fc',
  퍼플: '#c084fc',
  purple: '#c084fc',
  민트: '#2dd4bf',
  mint: '#2dd4bf',
  연두: '#a3e635',
  라임: '#a3e635',
  lime: '#a3e635',
  라벤더: '#a5b4fc',
  남보라: '#a5b4fc',
  lavender: '#a5b4fc',
  indigo: '#a5b4fc',
  빨강: '#f87171',
  레드: '#f87171',
  red: '#f87171',
  흰색: '#ffffff',
  화이트: '#ffffff',
  white: '#ffffff',
};

/**
 * 특수문자 및 기호를 제거하고 순수 한글/영숫자만 추출
 */
export function cleanWord(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/[\(\[\（\〔\【\〈\《\「\)\]\）\〕\】\〉\》\」]/g, '')
    .replace(/[^\w\sㄱ-ㅎㅏ-ㅣ가-힣]/g, '')
    .trim();
}

/**
 * 숫자 및 한글 수사 상호 매칭 사전 (0~9999 + 연도 + 단위 + 영문 약어 한글 발음 자동 생성)
 */
const NUMBER_TO_KOREAN: Record<string, string[]> = {
  '0': ['영', '공'],
  '1': ['일', '첫', '하나', '한', '첫번째', '일번'],
  '2': ['이', '둘', '두', '두번째', '이번'],
  '3': ['삼', '셋', '세', '세번째', '삼번'],
  '4': ['사', '넷', '네', '네번째', '사번'],
  '5': ['오', '다섯', '다섯번째', '오번'],
  '6': ['육', '여섯', '여섯번째', '육번'],
  '7': ['칠', '일곱', '일곱번째', '칠번'],
  '8': ['팔', '여덟', '여덟번째', '팔번'],
  '9': ['구', '아홉', '아홉번째', '구번'],
  '10': ['십', '열', '열번째', '십번'],
};

const SINO_DIGITS = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const NATIVE_ONES = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'];
const NATIVE_MODIFIERS = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const NATIVE_TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];

function numberToSinoKorean(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n > 9999) return '';
  if (n === 0) return '영';
  const thou = Math.floor(n / 1000);
  const hund = Math.floor((n % 1000) / 100);
  const ten = Math.floor((n % 100) / 10);
  const one = n % 10;
  let out = '';
  if (thou > 0) out += (thou === 1 ? '' : SINO_DIGITS[thou]) + '천';
  if (hund > 0) out += (hund === 1 ? '' : SINO_DIGITS[hund]) + '백';
  if (ten > 0) out += (ten === 1 ? '' : SINO_DIGITS[ten]) + '십';
  if (one > 0) out += SINO_DIGITS[one];
  return out;
}

function numberToNativeKoreanVariants(n: number): string[] {
  if (!Number.isFinite(n) || n < 1 || n > 99) return [];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  const results = new Set<string>();
  const full = NATIVE_TENS[ten] + NATIVE_ONES[one];
  const mod = (ten === 2 && one === 0 ? '스무' : NATIVE_TENS[ten]) + NATIVE_MODIFIERS[one];
  if (full) results.add(full);
  if (mod) results.add(mod);
  return Array.from(results);
}

const ENGLISH_LETTER_KOREAN: Record<string, string> = {
  a: '에이', b: '비', c: '씨', d: '디', e: '이', f: '에프', g: '지',
  h: '에이치', i: '아이', j: '제이', k: '케이', l: '엘', m: '엠', n: '엔',
  o: '오', p: '피', q: '큐', r: '알', s: '에스', t: '티', u: '유',
  v: '브이', w: '더블유', x: '엑스', y: '와이', z: '제트',
};

const ENGLISH_PHONETIC_MAP: Record<string, string[]> = {
  ai: ['에이아이'],
  it: ['아이티'],
  sns: ['에스엔에스'],
  ppt: ['피피티'],
  pdf: ['피디에프'],
  ceo: ['씨이오', '시이오'],
  cto: ['씨티오', '시티오'],
  cfo: ['씨에프오', '시에프오'],
  pd: ['피디'],
  mc: ['엠씨', '엠시'],
  dj: ['디제이'],
  bj: ['비제이'],
  cj: ['씨제이', '시제이'],
  cf: ['씨에프', '시에프'],
  mv: ['엠브이'],
  ost: ['오에스티'],
  bgm: ['비지엠'],
  vcr: ['브이씨알', '브이시알'],
  cg: ['씨지', '시지'],
  qna: ['큐앤에이', '큐엔에이'],
  ox: ['오엑스', '오엑'],
  pr: ['피알'],
  hr: ['에이치알'],
  ir: ['아이알'],
  md: ['엠디'],
  pm: ['피엠'],
  po: ['피오'],
  vip: ['브이아이피'],
  mvp: ['엠브이피'],
  gpt: ['지피티'],
  chatgpt: ['챗지피티', '챗gpt'],
  llm: ['엘엘엠'],
  api: ['에이피아이'],
  ui: ['유아이'],
  ux: ['유엑스'],
  tv: ['티비', '티브이'],
  pc: ['피씨', '피시'],
  vr: ['브이알'],
  ar: ['에이알'],
  xr: ['엑스알'],
  qr: ['큐알'],
  ip: ['아이피'],
  url: ['유알엘'],
  qa: ['큐에이'],
  faq: ['에프에이큐'],
  esg: ['이에스지'],
  kpi: ['케이피아이'],
  roi: ['알오아이'],
  gdp: ['지디피'],
  b2b: ['비투비'],
  b2c: ['비투씨'],
  dx: ['디엑스'],
  uxui: ['유엑스유아이'],
  youtube: ['유튜브', '유투브'],
  instagram: ['인스타그램', '인스타'],
  google: ['구글'],
  kakao: ['카카오'],
  naver: ['네이버'],
  zoom: ['줌'],
  slack: ['슬랙'],
  notion: ['노션'],
  excel: ['엑셀'],
  powerpoint: ['파워포인트'],
  windows: ['윈도우', '윈도'],
  apple: ['애플'],
  iphone: ['아이폰'],
  android: ['안드로이드'],
  samsung: ['삼성'],
  nvidia: ['엔비디아'],
  openai: ['오픈에이아이'],
  gemini: ['제미나이', '제미니'],
  claude: ['클로드'],
  copilot: ['코파일럿'],
  data: ['데이터', '데이타'],
  digital: ['디지털'],
  platform: ['플랫폼', '플렛폼'],
  content: ['콘텐츠', '컨텐츠'],
  contents: ['콘텐츠', '컨텐츠'],
  marketing: ['마케팅'],
  global: ['글로벌'],
  local: ['로컬'],
  social: ['소셜', '소샬'],
  system: ['시스템'],
  service: ['서비스'],
  business: ['비즈니스', '비지니스'],
  project: ['프로젝트'],
  solution: ['솔루션'],
  network: ['네트워크'],
  startup: ['스타트업'],
  feedback: ['피드백'],
  partner: ['파트너'],
  brand: ['브랜드'],
  trend: ['트렌드'],
  channel: ['채널'],
  studio: ['스튜디오'],
  camera: ['카메라'],
  video: ['비디오'],
  media: ['미디어'],
  design: ['디자인'],
  cloud: ['클라우드'],
  server: ['서버'],
  mobile: ['모바일'],
  online: ['온라인'],
  offline: ['오프라인'],
  update: ['업데이트'],
  process: ['프로세스'],
  leader: ['리더'],
  manager: ['매니저'],
  team: ['팀'],
  issue: ['이슈'],
  point: ['포인트'],
  focus: ['포커스'],
  check: ['체크'],
  test: ['테스트'],
  event: ['이벤트'],
  review: ['리뷰'],
  interview: ['인터뷰'],
  seminar: ['세미나'],
  workshop: ['워크숍', '워크샵'],
  conference: ['컨퍼런스', '콘퍼런스'],
  insight: ['인사이트'],
  impact: ['임팩트'],
  vision: ['비전', '비젼'],
  mission: ['미션'],
  value: ['밸류', '벨류'],
  growth: ['그로스'],
  scale: ['스케일'],
  model: ['모델'],
  tech: ['테크'],
  software: ['소프트웨어'],
  hardware: ['하드웨어'],
  algorithm: ['알고리즘'],
  automation: ['오토메이션', '자동화'],
  security: ['시큐리티', '보안'],
  analytics: ['애널리틱스', '어낼리틱스'],
  transformation: ['트랜스포메이션', '전환'],
  communication: ['커뮤니케이션', '소통'],
  presentation: ['프레젠테이션', '프리젠테이션'],
  portfolio: ['포트폴리오'],
  infrastructure: ['인프라스트럭처', '인프라'],
  infra: ['인프라'],
  interface: ['인터페이스'],
  experience: ['익스피리언스', '경험'],
  performance: ['퍼포먼스'],
  innovation: ['이노베이션', '혁신'],
  collaboration: ['콜라보레이션', '콜라보', '컬래버레이션'],
  schedule: ['스케줄', '스케쥴'],
  budget: ['버짓'],
  target: ['타겟', '타깃'],
  report: ['리포트', '레포트'],
  message: ['메시지', '메세지'],
  robot: ['로봇', '로보트'],
  cafe: ['카페', '까페'],
  menu: ['메뉴'],
  energy: ['에너지'],
  center: ['센터', '센타'],
  member: ['멤버', '맴버'],
  coffee: ['커피'],
  guide: ['가이드'],
  concept: ['컨셉', '콘셉트'],
  detail: ['디테일'],
  story: ['스토리'],
  style: ['스타일'],
  level: ['레벨'],
  basic: ['베이직', '베이식'],
  classic: ['클래식'],
  special: ['스페셜', '스폐셜'],
  original: ['오리지널', '오리지날'],
  standard: ['스탠다드', '스탠더드'],
  premium: ['프리미엄'],
  culture: ['컬처', '컬쳐'],
  future: ['퓨처', '퓨쳐'],
  nature: ['네이처'],
  lecture: ['렉처'],
  feature: ['피처'],
  venture: ['벤처', '벤쳐'],
  prompter: ['프롬프터', '프롬프트'],
  smart: ['스마트'],
  pro: ['프로'],
  ok: ['오케이'],
  vs: ['대', '브이에스'],
};

/**
 * 한국어 외래어 이표기/줄임말/발음 변형 통합 정규화:
 * "콘텐츠" <-> "컨텐츠", "워크숍" <-> "워크샵", "메시지" <-> "메세지",
 * "비즈니스" <-> "비지니스", "유튜브" <-> "유투브", "비전" <-> "비젼",
 * "스페셜" <-> "스폐셜", "타겟" <-> "타깃", "카페" <-> "까페", "로봇" <-> "로보트" 등을 동일하게 인식합니다.
 */
const LOANWORD_REPLACEMENTS: Array<[RegExp, string]> = [
  [/콘(?=텐츠|셉|퍼런스|택)/g, '컨'],
  [/콜(?=라보|래버)/g, '컬'],
  [/래버/g, '라보'],
  [/메세지/g, '메시지'],
  [/비지니스/g, '비즈니스'],
  [/워크샵/g, '워크숍'],
  [/유투브/g, '유튜브'],
  [/스폐셜/g, '스페셜'],
  [/타깃/g, '타겟'],
  [/레포트/g, '리포트'],
  [/오리지날/g, '오리지널'],
  [/스탠더드/g, '스탠다드'],
  [/센타/g, '센터'],
  [/까페/g, '카페'],
  [/로보트/g, '로봇'],
  [/프리젠테이션/g, '프레젠테이션'],
  [/플렛폼/g, '플랫폼'],
  [/컨셉트/g, '컨셉'],
  [/데이타/g, '데이터'],
  [/맴버/g, '멤버'],
  [/벨류/g, '밸류'],
  [/프롬프트/g, '프롬프터'],
  [/비젼/g, '비전'],
  [/스케쥴/g, '스케줄'],
  [/컬쳐/g, '컬처'],
  [/퓨쳐/g, '퓨처'],
  [/벤쳐/g, '벤처'],
  [/소샬/g, '소셜'],
  [/윈도(?=우|$)/g, '윈도우'],
];

const KOREAN_LOANWORD_EQUIV_GROUPS: string[][] = [
  ['인프라스트럭처', '인프라'],
  ['콜라보레이션', '컬래버레이션', '콜라보'],
  ['인스타그램', '인스타'],
  ['트랜스포메이션', '트랜스폼', '디엑스', 'dx'],
  ['커뮤니케이션', '커뮤니케', '소통'],
  ['프레젠테이션', '프리젠테이션', '피티', 'pt'],
  ['익스피리언스', '경험'],
  ['오토메이션', '자동화'],
  ['시큐리티', '보안'],
  ['이노베이션', '혁신'],
  ['파워포인트', '피피티', 'ppt'],
  ['인공지능', '에이아이', 'ai'],
  ['유튜브', '유투브'],
  ['챗지피티', '지피티', 'gpt'],
];

const LOANWORD_GROUP_ID_MAP = new Map<string, number>();
KOREAN_LOANWORD_EQUIV_GROUPS.forEach((group, groupIdx) => {
  group.forEach((term) => {
    LOANWORD_GROUP_ID_MAP.set(normalizeLoanwordPhonetic(term), groupIdx);
  });
});

export function normalizeLoanwordPhonetic(str: string): string {
  if (!str) return '';
  let s = str.toLowerCase();
  for (let i = 0; i < LOANWORD_REPLACEMENTS.length; i++) {
    const [re, rep] = LOANWORD_REPLACEMENTS[i];
    s = s.replace(re, rep);
  }
  return normalizeKoreanPhonetic(s);
}

function stripTrailingKoreanParticle(word: string): string {
  if (word.length <= 2) return word;
  const last2 = word.slice(-2);
  if (word.length >= 4 && ['에서', '으로', '에게', '한테', '부터', '까지', '처럼', '보다', '하고', '에는', '에도', '와는', '과는'].includes(last2)) {
    return word.slice(0, -2);
  }
  const last1 = word[word.length - 1];
  if ('은는이가을를에도로와과의만'.includes(last1)) {
    return word.slice(0, -1);
  }
  return word;
}

export function isLoanwordEquivalent(scriptWord: string, spokenWord: string): boolean {
  if (!scriptWord || !spokenWord) return false;
  const a = normalizeLoanwordPhonetic(stripTrailingKoreanParticle(scriptWord));
  const b = normalizeLoanwordPhonetic(stripTrailingKoreanParticle(spokenWord));
  if (!a || !b) return false;
  if (a === b) return true;

  // 동의/줄임 외래어 그룹 매칭 (예: "트랜스포메이션을" <-> "디엑스로", "인프라스트럭처" <-> "인프라")
  const gA = LOANWORD_GROUP_ID_MAP.get(a);
  const gB = LOANWORD_GROUP_ID_MAP.get(b);
  if (gA !== undefined && gA === gB) return true;

  // 3음절 이상 긴 외래어 줄임말 접두 매칭 (예: "인프라스트럭처" <-> "인프라", "커뮤니케이션" <-> "커뮤니케")
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen >= 3 && maxLen >= 5 && (a.startsWith(b) || b.startsWith(a))) {
    return true;
  }

  return false;
}

/**
 * 한국어 발음 유사 정규화 (에/애, 얘/예, ㅚ/ㅙ/ㅞ -> 웨 등 STT가 자주 혼동하는 모음 통합)
 */
export function normalizeKoreanPhonetic(str: string): string {
  if (!str) return '';
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const cho = Math.floor(idx / 588);
      let jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      // 애(1)->에(5), 얘(3)->예(7), ㅙ(10)/ㅚ(11)->ㅞ(15), ㅢ(19)->ㅣ(20) (무늬->무니, 희->히)
      if (jung === 1) jung = 5;
      else if (jung === 3) jung = 7;
      else if (jung === 10 || jung === 11) jung = 15;
      else if (jung === 19) jung = 20;
      out += String.fromCharCode(0xac00 + (cho * 21 + jung) * 28 + jong);
    } else {
      out += str[i];
    }
  }
  return out;
}

/**
 * 대본 토큰에 포함된 숫자(2026년, 15초, 30%) 및 영문 약어(AI, GPT, KPI 등)를
 * Chrome 음성인식이 반환하는 한글 발음 후보들로 사전 확장합니다.
 */
export function buildPhoneticVariants(rawWord: string, cleaned: string): string[] {
  if (!cleaned) return [];
  const variants = new Set<string>();

  // 1) 퍼센트 기호 포함 (예: "30%" -> "삼십퍼센트", "삼십프로")
  const pctMatch = rawWord.match(/(\d{1,4})\s*%/);
  if (pctMatch) {
    const n = parseInt(pctMatch[1], 10);
    const sino = numberToSinoKorean(n);
    if (sino) {
      variants.add(sino + '퍼센트');
      variants.add(sino + '프로');
      variants.add(pctMatch[1] + '퍼센트');
      variants.add(pctMatch[1] + '프로');
    }
  }

  // 2) 숫자 + 선택적 한글 단위/접미사 (예: "2026년" -> "이천이십육년", "15초" -> "십오초", "3번째" -> "세번째")
  const numLeadMatch = cleaned.match(/^(\d{1,4})(.*)$/);
  if (numLeadMatch) {
    const numStr = numLeadMatch[1];
    const suffix = numLeadMatch[2] || '';
    const n = parseInt(numStr, 10);
    const sino = numberToSinoKorean(n);
    if (sino) variants.add(sino + suffix);
    if (n >= 1 && n <= 99) {
      for (const nat of numberToNativeKoreanVariants(n)) {
        variants.add(nat + suffix);
      }
    }
    if (NUMBER_TO_KOREAN[numStr]) {
      for (const base of NUMBER_TO_KOREAN[numStr]) {
        variants.add(base + suffix);
      }
    }
  }

  // 3) 영문 단어/약어 + 선택적 한글/숫자 (대소문자 무관: "mc훈" -> "엠씨훈", "platform을" -> "플랫폼을", "a팀" -> "에이팀")
  const engLeadMatch = cleaned.match(/^([a-z]{1,16})([가-힣0-9]*)$/);
  if (engLeadMatch) {
    const eng = engLeadMatch[1];
    const koSuffix = engLeadMatch[2] || '';
    const mapped = ENGLISH_PHONETIC_MAP[eng];
    if (mapped) {
      for (const m of mapped) variants.add(m + koSuffix);
    } else if (
      eng.length >= 1 &&
      eng.length <= 5 &&
      (koSuffix.length > 0 || /^[A-Z]{1,5}$/.test(rawWord.replace(/[^A-Za-z]/g, '')))
    ) {
      // 한글이 붙은 영문 약어(mc훈, a를, x입니다) 또는 대문자 단일/약어(O, X, O,X, A, B, ETF, MBTI)는 알파벳 한글 음가로 자동 확장
      let spelled = '';
      for (let i = 0; i < eng.length; i++) {
        spelled += ENGLISH_LETTER_KOREAN[eng[i]] || '';
      }
      if (spelled) variants.add(spelled + koSuffix);
    }
  }

  // 3-B) 한글 + 영문 약어 + 선택적 한글 (예: "김pd" -> "김피디", "이mc님" -> "이엠씨님", "팀a" -> "팀에이")
  const koEngMatch = cleaned.match(/^([가-힣]+)([a-z]{1,5})([가-힣]*)$/);
  if (koEngMatch) {
    const koPrefix = koEngMatch[1];
    const eng = koEngMatch[2];
    const koSuffix = koEngMatch[3] || '';
    const mapped = ENGLISH_PHONETIC_MAP[eng];
    if (mapped) {
      for (const m of mapped) variants.add(koPrefix + m + koSuffix);
    } else {
      let spelled = '';
      for (let i = 0; i < eng.length; i++) {
        spelled += ENGLISH_LETTER_KOREAN[eng[i]] || '';
      }
      if (spelled) variants.add(koPrefix + spelled + koSuffix);
    }
  }

  // 4) 혼합 영문숫자 약어 (예: "B2B", "B2C")
  if (ENGLISH_PHONETIC_MAP[cleaned]) {
    for (const m of ENGLISH_PHONETIC_MAP[cleaned]) variants.add(m);
  }

  variants.delete(cleaned);
  return Array.from(variants);
}

/**
 * 한국어 조사/어미 접미사 판별 (어간이 동일하고 조사·어미만 1~2글자 바뀐 경우에만 유사어로 인정)
 * 주의: "합니다" vs "입니다", "중요합니다" vs "감사합니다" 처럼 어간이 다른 단어가 어미만 같다고 매칭되는 것을 원천 차단!
 */
const KOREAN_PARTICLES_1CHAR = normalizeKoreanPhonetic('은는이가을를에도로와과의만며고서면요죠');
const KOREAN_ENDINGS_2CHAR = new Set(
  [
    '에서', '으로', '에게', '한테', '부터', '까지', '처럼', '보다', '라고', '하고', '이나', '에는', '에도', '와는', '과는',
    '니다', '어요', '아요', '해요', '세요', '까요', '네요', '군요', '지만', '는데', '면서', '하며',
  ].map(normalizeKoreanPhonetic)
);
const KOREAN_ENDINGS_3CHAR = new Set(
  [
    '합니다', '습니다', '됩니다', '입니다', '했어요', '았어요', '었어요', '겠어요', '할게요', '볼게요',
  ].map(normalizeKoreanPhonetic)
);

/**
 * 한국어 단어 유사도 매칭 (현재 읽고 있는 문장 Zone 1 내부 전용):
 * - 정확 일치 및 모음 발음 정규화 일치 (에/애, 얘/예, ㅚ/ㅙ/ㅞ, 콘/컨)
 * - 숫자 <-> 한글 수사 일치 (1 <-> 일/첫, 2026 <-> 이천이십육)
 * - 동일한 어간(최소 2글자 이상) + 한국어 조사/어미 1~2글자 변화만 제한적으로 허용
 * - ★ 어간이 다른데 어미("~합니다", "~습니다")만 겹치는 가짜 유사 매칭(syllableSimilarity)은 완전히 제거!
 */
/**
 * 한국어 연음(Liaison) 발음 키 생성:
 * 받침 뒤에 무음 초성 'ㅇ'이 이어질 때 연음으로 통합하여
 * "정무늬" <-> "정문이", "빵무늬로" <-> "빵문이로", "정무늬입니다" <-> "정문이입니다", "한국어" <-> "한구거"를
 * 정확히 동일한 발음으로 인식합니다.
 */
const CHO_JAMO = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];
const JONG_JAMO = [
  '', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ',
  'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

export function toKoreanPronunciationKey(str: string): string {
  if (!str) return '';
  let out = '';
  let prevCoda = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const cho = Math.floor(idx / 588);
      let jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      if (jung === 1) jung = 5;
      else if (jung === 3) jung = 7;
      else if (jung === 10 || jung === 11) jung = 15;
      else if (jung === 19) jung = 20;
      // 받침 뒤 무음 초성 'ㅇ' 연음 통합 + 유성 공명음(ㄴ=4, ㄹ=8, ㅁ=16, ㅇ=21) 뒤 약화 초성 'ㅎ'(18) 탈락 통합
      // -> "정무늬" <-> "정문이" <-> "정문희", "빵무늬로" <-> "빵문이로" <-> "빵문희로" 정확 일치!
      const isSilentLiaison = cho === 11 && prevCoda !== 0;
      const isSonorantHDrop =
        cho === 18 && (prevCoda === 4 || prevCoda === 8 || prevCoda === 16 || prevCoda === 21);
      if (!isSilentLiaison && !isSonorantHDrop) {
        out += CHO_JAMO[cho];
      }
      out += String.fromCharCode(0x314f + jung);
      if (jong !== 0) {
        out += JONG_JAMO[jong];
        prevCoda = jong;
      } else {
        prevCoda = 0;
      }
    } else {
      out += str[i];
      prevCoda = 0;
    }
  }
  return out;
}

export function isKoreanWordSimilar(scriptWord: string, spokenWord: string): boolean {
  if (!scriptWord || !spokenWord) return false;
  if (scriptWord === spokenWord) return true;

  const normScript = normalizeKoreanPhonetic(scriptWord.replace(/^콘/, '컨'));
  const normSpoken = normalizeKoreanPhonetic(spokenWord.replace(/^콘/, '컨'));
  if (normScript === normSpoken) return true;
  if (normScript.length >= 2 && normSpoken.length >= 2 && toKoreanPronunciationKey(normScript) === toKoreanPronunciationKey(normSpoken)) {
    return true;
  }

  const minLen = Math.min(normScript.length, normSpoken.length);
  const maxLen = Math.max(normScript.length, normSpoken.length);

  // 1. 숫자 <-> 한글 수사 상호 매칭 대응
  if (NUMBER_TO_KOREAN[scriptWord]?.includes(spokenWord) || NUMBER_TO_KOREAN[spokenWord]?.includes(scriptWord)) {
    return true;
  }
  const digitMatch = scriptWord.match(/^(\d{1,4})(.*)$/);
  if (digitMatch) {
    const numVal = parseInt(digitMatch[1], 10);
    const sino = numberToSinoKorean(numVal);
    if (sino && (spokenWord === sino || spokenWord.startsWith(sino))) {
      return true;
    }
    const numWords = NUMBER_TO_KOREAN[digitMatch[1]];
    if (numWords && numWords.some((nw) => spokenWord.startsWith(nw))) {
      return true;
    }
  }

  if (minLen < 2 || maxLen - minLen > 2) return false;

  // 2. 2글자 단어에서 첫 글자(어근)가 같고 두 번째 글자가 모두 1글자 조사인 경우만 허용 ("돈을" <-> "돈이")
  if (
    minLen === 2 &&
    maxLen === 2 &&
    normScript[0] === normSpoken[0] &&
    KOREAN_PARTICLES_1CHAR.includes(normScript[1]) &&
    KOREAN_PARTICLES_1CHAR.includes(normSpoken[1])
  ) {
    return true;
  }

  // 3. 한쪽이 다른 쪽의 접두사(어간)이고, 남는 꼬리 1~2글자가 실제 한국어 조사/어미일 때만 허용
  // ("발표" <-> "발표를" 허용, 단 "우리" <-> "우리나라" / "기술" <-> "기술자들" 차단!)
  if (normScript.startsWith(normSpoken) || normSpoken.startsWith(normScript)) {
    const longer = normScript.length >= normSpoken.length ? normScript : normSpoken;
    const tail = longer.slice(minLen);
    if (tail.length === 1 && KOREAN_PARTICLES_1CHAR.includes(tail)) {
      return true;
    }
    if (tail.length === 2 && KOREAN_ENDINGS_2CHAR.has(tail)) {
      return true;
    }
  }

  // 4. 3글자 이상 단어에서 앞 어간(최소 2글자, 또는 긴 단어의 앞 3글자+)이 완전히 같고
  //    양쪽 꼬리가 모두 1~2글자 조사/어미 교체인 경우만 허용 ("발표를" <-> "발표는", "시작합니다" <-> "시작해요")
  let commonPrefix = 0;
  while (commonPrefix < minLen && normScript[commonPrefix] === normSpoken[commonPrefix]) {
    commonPrefix++;
  }

  if (commonPrefix >= 3 && maxLen - commonPrefix <= 3) {
    // 앞 3글자 이상 어간이 완전히 같은 동사/명사 활용형 ("시작하겠습니다" <-> "시작합니다", "프로그래밍" <-> "프로그래밍을")
    return true;
  }

  if (commonPrefix === 2) {
    const tailA = normScript.slice(2);
    const tailB = normSpoken.slice(2);
    const validTail = (t: string) =>
      t.length === 0 ||
      (t.length === 1 && KOREAN_PARTICLES_1CHAR.includes(t)) ||
      (t.length === 2 && KOREAN_ENDINGS_2CHAR.has(t)) ||
      (t.length === 3 && KOREAN_ENDINGS_3CHAR.has(t));
    if (validTail(tailA) && validTail(tailB)) {
      return true;
    }
  }

  return false;
}

/**
 * 문장 경계를 넘어가는 점프(Zone 2 / Zone 3 / Zone 4) 전용 엄격 단어 일치:
 * 다른 문장으로 점프할 때는 느슨한 어미 추측을 배제하고 정확 일치(발음/숫자/약어 포함) 또는
 * 2글자 이상 명사 어간 + 1글자 조사 차이만 엄격히 인정합니다.
 */
export function isStrictCrossSentenceWordMatch(scriptWord: string, spokenWord: string): boolean {
  if (!scriptWord || !spokenWord) return false;
  if (scriptWord === spokenWord) return true;

  const normScript = normalizeKoreanPhonetic(scriptWord.replace(/^콘/, '컨'));
  const normSpoken = normalizeKoreanPhonetic(spokenWord.replace(/^콘/, '컨'));
  if (normScript === normSpoken) return true;
  if (normScript.length >= 2 && normSpoken.length >= 2 && toKoreanPronunciationKey(normScript) === toKoreanPronunciationKey(normSpoken)) {
    return true;
  }

  if (NUMBER_TO_KOREAN[scriptWord]?.includes(spokenWord) || NUMBER_TO_KOREAN[spokenWord]?.includes(scriptWord)) {
    return true;
  }
  const digitMatch = scriptWord.match(/^(\d{1,4})(.*)$/);
  if (digitMatch) {
    const numVal = parseInt(digitMatch[1], 10);
    const sino = numberToSinoKorean(numVal);
    const suffix = digitMatch[2] || '';
    if (sino && spokenWord === sino + suffix) return true;
    const numWords = NUMBER_TO_KOREAN[digitMatch[1]];
    if (numWords && numWords.some((nw) => spokenWord === nw + suffix)) return true;
  }

  // 2글자 이상 어간이 완전히 같고 1글자 조사만 다른 경우만 허용 (예: "답변으로" vs "답변은" X, "답변을" vs "답변이" O)
  const minLen = Math.min(normScript.length, normSpoken.length);
  const maxLen = Math.max(normScript.length, normSpoken.length);
  if (minLen >= 2 && maxLen - minLen <= 1) {
    if (minLen === maxLen && minLen >= 3 && normScript.slice(0, minLen - 1) === normSpoken.slice(0, minLen - 1)) {
      const lastA = normScript[minLen - 1];
      const lastB = normSpoken[minLen - 1];
      if (KOREAN_PARTICLES_1CHAR.includes(lastA) && KOREAN_PARTICLES_1CHAR.includes(lastB)) {
        return true;
      }
    } else if (maxLen - minLen === 1 && (normScript.startsWith(normSpoken) || normSpoken.startsWith(normScript))) {
      const longer = normScript.length > normSpoken.length ? normScript : normSpoken;
      if (KOREAN_PARTICLES_1CHAR.includes(longer[longer.length - 1])) {
        return true;
      }
    }
  }

  return false;
}

/**
 * 괄호( 지문, 외래어/영문 병기 등 ) 내부의 공백이 일반 어절 분리로 쪼개지지 않도록 보존하여 어절 목록을 추출합니다.
 * 예: "카슨(Anne Carson)을 발표했는데요" -> ["카슨(Anne Carson)을", "발표했는데요"]
 * 예: "(자료화면 제시 15초) 다음으로" -> ["(자료화면 제시 15초)", "다음으로"]
 */
export function extractWordsPreservingParentheses(str: string): string[] {
  const words: string[] = [];
  let current = '';
  let inParen = false;

  const OPEN_BRACKETS = '([（〔【〈《「';
  const CLOSE_BRACKETS = ')]）〕】〉》」';

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (OPEN_BRACKETS.includes(ch)) {
      inParen = true;
      current += ch;
    } else if (CLOSE_BRACKETS.includes(ch)) {
      inParen = false;
      current += ch;
    } else if (/\s/.test(ch)) {
      if (inParen) {
        current += ch;
      } else {
        if (current.trim()) {
          words.push(current.trim());
          current = '';
        }
      }
    } else {
      current += ch;
    }
  }
  if (current.trim()) {
    words.push(current.trim());
  }
  return words;
}

export const DEFAULT_MIN_SPEAKER_COUNT = 10;

export interface SpeakerColorAssignment {
  key: string;
  label: string;
  colorHex: string;
  colorTag: string;
  lineCount: number;
  isCustom?: boolean;
}

export interface SpeakerDetectionOptions {
  customSpeakers?: string[];
  excludedSpeakers?: string[];
  speakerColors?: Record<string, string>;
  /** 자동 발표자 인식 최소 등장 횟수 (기본값 10: 10회 미만은 발표자에서 제외) */
  minSpeakerCount?: number;
}

const NON_SPEAKER_LABELS = new Set([
  // 문서 메타데이터 / 방송 큐시트 / 삽입(비발화) 항목
  '참고', '참고사항', '주의', '주의사항', '유의', '유의사항', '예시', '예', '사례',
  '시간', '장소', '일시', '날짜', '제목', '부제', '주제', '소주제', '제목없음',
  '내용', '목차', '요약', '결론', '배경', '포인트', '핵심', '팁', 'tip', 'note', '메모', '비고',
  '대상', '목적', '목표', '개요', '구성', '순서', '분량', '러닝타임', '예상시간', '번호', '순번', '구분', '대사', '멘트',
  'http', 'https', 'url', 'link', '링크', '출처', '자료',
  '자막', '하단자막', '상단자막', '전체자막', '타이틀', '타이틀자막', '자막삽입',
  '화면', '자료화면', '자료영상', '자료사진', '참고화면', '화면전환', '화면설명', '인서트', '인써트', 'insert', 'ins',
  '인서트영상', '인써트영상', '인서트화면', '인써트화면',
  '영상', '동영상', '클립', 'clip', '예고', '예고편', '하이라이트', '브릿지', '브리지', 'bridge', '범퍼', 'bumper', '크레딧', '엔딩크레딧',
  '오디오', '음향', '사운드', 'sound', 'audio', '효과음', '배경음', '배경음악', '음악', '징글', 'jingle',
  'bgm', '비지엠', 'sfx', 'se', 'cg', '씨지', '그래픽', '도표', '그래프', '이미지', '사진', '슬라이드', 'ppt', '피피티', '캡처',
  'vcr', 'vtr', 'pip', '카메라', 'cam', '풀샷', '바스트샷', '클로즈업', '조명', '무대', '세트', '소품', '연출', '지문',
  '큐', 'cue', '장면', '씬', 'scene', 'cut', '컷', 's#', '페이드인', '페이드아웃', '디졸브', '암전', '블랙아웃',
  '오프닝', 'opening', '인트로', 'intro', '프롤로그', 'prologue',
  '바디', 'body', '본론', '본문', '메인', 'main', '전개', '코너', '파트', 'part', '섹션', 'section', '챕터', 'chapter', '항목',
  '클로징', 'closing', '아웃트로', 'outro', '엔딩', 'ending', '에필로그', 'epilogue',
  '웃음', '박수', '침묵', '정적', '잠시멈춤', '잠시후', '함께', '일동', '효과', '전환', '끝', '마무리', 'end', 'fin',
  // 문장 시작 머릿말 / 개요 소제목 (발표자 오인 차단)
  '첫째', '둘째', '셋째', '넷째', '다섯째', '첫번째', '두번째', '세번째', '네번째', '다섯번째',
  '장점', '단점', '특징', '이유', '원인', '결과', '방법', '해결', '해결책', '대안', '전략', '원칙',
  '기준', '조건', '정의', '개념', '의미', '차이', '비교', '분석', '평가', '전망', '과제', '문제', '문제점',
  '개선', '개선방안', '적용', '활용', '추천', '정리', '들어가며', '나오며', '키워드', '핵심내용', '주요내용',
  '기대효과', '질의응답', 'q&a', 'qa', 'faq', '단계', '스텝', 'step', 'check', '체크', '확인',
  '안내', '공지', '알림', '경고', '필수', '선택', '기타', '추가', '보충', '설명', '요점', '핵심포인트',
  '결론적으로', '요약하면', '정리하면', '예를들어', '참고로', '중요', '강조', '요약정리',
]);

/**
 * 실제 발표자의 발화가 아닌 중간 삽입 텍스트(인트로/바디/인써트/자막/자료화면/VCR/BGM 등) 키워드 목록
 */
const NON_SPOKEN_INSERT_KEYWORDS = new Set([
  '인트로', 'intro', '오프닝', 'opening', '프롤로그', 'prologue',
  '바디', 'body', '본론', '본문', '메인', 'main', '전개',
  '아웃트로', 'outro', '클로징', 'closing', '엔딩', 'ending', '에필로그', 'epilogue', '마무리', '끝', 'end', 'fin',
  '인써트', '인서트', 'insert', 'ins', '인써트영상', '인서트영상', '인써트화면', '인서트화면',
  '자료화면', '자료영상', '자료사진', '자료', '참고화면', '참고자료', '화면', '화면전환', '화면구성', '화면설명',
  '자막', '하단자막', '상단자막', '전체자막', '타이틀', '타이틀자막', '자막삽입',
  'cg', '씨지', '그래픽', '도표', '그래프', '이미지', '사진', '슬라이드', 'ppt', '피피티', '캡처',
  '영상', '동영상', 'vcr', 'vtr', 'pip', '클립', 'clip', '예고', '예고편', '하이라이트',
  '브릿지', '브리지', 'bridge', '범퍼', 'bumper', '크레딧', '엔딩크레딧', '타이틀롤',
  '음향', '오디오', 'audio', '사운드', 'sound', 'bgm', '비지엠', '배경음', '배경음악', '음악', '효과음', 'sfx', 'se', '징글', 'jingle',
  '카메라', 'cam', '풀샷', '바스트샷', '클로즈업', '조명', '무대', '세트', '소품', '동선', '연출', '지문',
  '큐', 'cue', '컷', 'cut', '씬', 'scene', '장면', 's#', '페이드인', '페이드아웃', '디졸브', '암전', '블랙아웃',
  '코너', '파트', 'part', '섹션', 'section', '챕터', 'chapter', '스텝', 'step',
  '제목', '부제', '주제', '소주제', '일시', '날짜', '시간', '장소', '출연', '출연자', '출연진', '등장인물', '참석자', '비고', '메모', '참고', '주의', '주의사항', '유의사항',
]);

const SPOKEN_POLITE_ENDING_REGEX =
  /(?:니다|해요|세요|예요|에요|까요|죠|네요|거든요|잖아요|할게요|볼까요|군요|나요|어요|아요)[.?!]?$/;

const STRICT_SPACE_CUE_KEYWORDS = new Set([
  '인트로', 'intro', '오프닝', 'opening', '프롤로그', 'prologue',
  '바디', 'body', '아웃트로', 'outro', '클로징', 'closing', '엔딩', 'ending', '에필로그', 'epilogue',
  '인써트', '인서트', 'insert', 'ins', '인써트영상', '인서트영상', '인써트화면', '인서트화면',
  '자료화면', '자료영상', '자료사진', '참고화면', '화면전환', '화면구성', '화면설명',
  '자막', '하단자막', '상단자막', '전체자막', '타이틀자막', '자막삽입',
  'cg', '씨지', 'vcr', 'vtr', 'pip', 'bgm', '비지엠', '배경음', '배경음악', '효과음', 'sfx', 'se',
  '브릿지', '브리지', '범퍼', '크레딧', '엔딩크레딧', '페이드인', '페이드아웃', '디졸브', '암전', '블랙아웃',
  's#', 'cue', 'cut', 'cam', '풀샷', '바스트샷', '클로즈업',
]);

const SPOKEN_CLAUSE_HINT_REGEX =
  /(?:은|는|이|가|을|를|에|에서|으로|로|에게|한테|하면|서면|되면|이면|때는|위해|위한|대한|같은|처럼|하고|이며|이고|는데|지만|면서|니까|거든)[,.\s]?$/;

/**
 * 한 줄 전체가 "(웃음)", "(박수)", "(잠시 멈춤)" 같은 짧은 연기 지문인지 판별
 * (이 줄 자체는 색상을 입히지 않되, 같은 발표자의 다음 대사 색상은 유지)
 */
export function isInlineActingBeatLine(cleanLine: string): boolean {
  const trimmed = cleanLine.trim();
  if (!trimmed || trimmed.length > 16) return false;
  if (!/^\([^()]{1,14}\)$/.test(trimmed)) return false;
  const inner = trimmed.slice(1, -1).trim();
  if (/(?:인써트|인서트|자료|화면|영상|vcr|vtr|자막|bgm|음악|효과음|cg|슬라이드|ppt|클립|전환|암전|인트로|바디|아웃트로|오프닝|클로징)/i.test(inner)) {
    return false;
  }
  return true;
}

/**
 * 실제 발표자가 말하는 대사가 아니라 중간에 삽입되는 구역/연출/인써트 텍스트인지 판별
 * (예: "인트로", "바디 1", "인써트: 현장 영상 15초", "[자료화면]", "자막: ...", "BGM: ...", "---")
 */
export function isInsertedNonSpokenCueLine(rawCleanLine: string): boolean {
  const trimmed = rawCleanLine.trim();
  if (!trimmed) return false;

  // 1) 구분선(---, ===, ***) 또는 순수 타임코드/소요시간
  if (/^[-=_*·•~]{2,}$/.test(trimmed)) return true;
  if (/^(?:[\[\(]?\d{1,2}:\d{2}(?::\d{2})?[\]\)]?(?:\s*[~\-]\s*[\[\(]?\d{1,2}:\d{2}(?::\d{2})?[\]\)]?)?|\d+\s*(?:초|분))$/.test(trimmed)) {
    return true;
  }

  // 2) ※ 제작진 참고/지시 표시
  if (/^※/.test(trimmed)) return true;

  // 3) 짧은 연기 지문 (웃음)/(박수)은 별도 처리 (발화 흐름 유지)
  if (isInlineActingBeatLine(trimmed)) return false;

  // 4) 줄 전체가 괄호로 감싸인 연출/자료화면/인써트 지문: (자료화면 제시 15초), [인써트 영상], <자막>, 【VCR】
  if (/^(?:\([^()]+\)|\[[^\[\]]+\]|【[^【】]+】|<[^<>]+>|《[^《》]+》|「[^「」]+」|『[^『』]+』)$/.test(trimmed)) {
    return true;
  }

  // 선행 타임코드·글머리 기호·번호 제거 후 키워드 검사
  const stripped = trimmed
    .replace(/^(?:[\[\(]?\d{1,2}:\d{2}(?::\d{2})?[\]\)]?)\s+/, '')
    .replace(/^[▶▷▸●○■□◆◇▪•★☆\-\*]+\s*/, '')
    .replace(/^(?:#?\d{1,3}[.)])\s*/, '')
    .trim();

  if (!stripped) return false;

  // 5) 순수 구역/단계 표기: "1부", "2장", "Part 1", "Scene 2", "S#1"
  if (isTimeOrSectionLabel(stripped)) return true;

  // 5-B) 방송 코너/섹션 제목 + 소요시간 표기: "3. 키워드 토크 5문5답 – 잘 쓴 글 (3m 30s)", "8. 마무리 (3m)", "오프닝 (4분)"
  if (
    trimmed.length <= 64 &&
    !SPOKEN_POLITE_ENDING_REGEX.test(trimmed) &&
    /\(\s*\d{1,3}\s*(?:분|초|m|s|min|sec)(?:\s*\d{1,2}\s*(?:초|s|sec))?\s*\)\s*$/i.test(trimmed)
  ) {
    return true;
  }

  // 6) 괄호 접두사 형태: "[인써트] 현장 영상 15초", "(자료화면) 2026년 통계", "<자막> ..."
  const bracketLead = stripped.match(/^[\[\(\【\<\《\「『]([^\]\)\】\>\》\」』\r\n]{1,18})[\]\)\】\>\》\」』]\s*(.*)$/);
  if (bracketLead) {
    const innerKey = normalizeSpeakerKey(bracketLead[1]).replace(/\d+$/, '');
    if (NON_SPOKEN_INSERT_KEYWORDS.has(innerKey)) {
      return true;
    }
  }

  // 7) 단독 비발화 삽입 키워드 (+ 선택적 번호/영문 태그): "인트로", "바디", "바디 1", "인써트", "인써트 2", "VCR 1"
  const standaloneCue = stripped.match(/^([가-힣a-zA-Z#]+)(?:\s*[-#]?\s*(?:\d{1,3}|[a-zA-Z]))?\.?$/);
  if (standaloneCue) {
    const kwKey = standaloneCue[1].toLowerCase();
    if (NON_SPOKEN_INSERT_KEYWORDS.has(kwKey)) {
      return true;
    }
  }

  // 8) 비발화 삽입 키워드 + 명확한 구분자(: / - / | / > / → / 탭): "인써트: 현장 인터뷰", "바디 - 핵심 변화", "자막: ..."
  const delimCue = stripped.match(
    /^([가-힣a-zA-Z#]+(?:\s*\d{1,3})?)\s*(?:[:：]|->|→|⇒|\t+|\s+[\/|–—>-]\s+)\s*(.*)$/
  );
  if (delimCue) {
    const kwKey = delimCue[1].replace(/\s*\d{1,3}$/, '').replace(/\s+/g, '').toLowerCase();
    if (NON_SPOKEN_INSERT_KEYWORDS.has(kwKey)) {
      return true;
    }
  }

  // 9) 명확한 방송 연출/구역 키워드 + 짧은 연출 구문 (콜론·괄호 없는 일반 명사 '카메라 앞에 서면...' 등의 오분류 방지!)
  // 예: "인써트 영상 15초", "인트로 타이틀 노출", "바디 파트 시작", "자료화면 삽입"
  const spaceCue = stripped.match(/^([가-힣a-zA-Z#]+)(?:\s*\d{1,3})?\s+(.+)$/);
  if (
    spaceCue &&
    stripped.length <= 28 &&
    !SPOKEN_POLITE_ENDING_REGEX.test(stripped) &&
    !SPOKEN_CLAUSE_HINT_REGEX.test(stripped) &&
    !/[‘’“”"']/.test(stripped)
  ) {
    const kwKey = spaceCue[1].toLowerCase();
    if (STRICT_SPACE_CUE_KEYWORDS.has(kwKey)) {
      return true;
    }
  }

  // 10) 방송 연출 동사/명사 종결 문구: "... 영상 삽입", "... 자료화면 재생", "... 화면 전환"
  if (
    !SPOKEN_POLITE_ENDING_REGEX.test(stripped) &&
    /(?:영상|화면|자막|클립|사진|도표|그래프|음악|효과음|자료|타이틀)\s*(?:삽입|재생|노출|표시|전환|제시|인써트|인서트|종료|시작)[.]?$/.test(
      stripped
    )
  ) {
    return true;
  }

  return false;
}

const HEADING_SUFFIX_REGEX =
  /(?:사항|방법|이유|포인트|전략|사례|내용|단계|목표|결과|효과|조건|기준|원칙|문제점|주의점|핵심|요약|정리|개요|특징|장점|단점|비교|분석|설명|안내|방안|방향|현황|배경|목적|일정|순서)$/;

const CAST_LIST_HEADER_LABELS = new Set([
  '출연', '출연자', '출연진', '등장인물', '참석자', '발표자목록', '패널목록', '진행진', '출연자목록',
]);

const NON_SPEAKER_FIRST_WORDS = new Set([
  '네', '예', '아니', '아니요', '아', '어', '음', '그', '이', '저', '자', '이제', '여기', '저기', '거기',
  '오늘', '어제', '내일', '지금', '방금', '먼저', '우선', '일단', '다음', '다음으로', '마지막', '마지막으로', '끝으로',
  '그리고', '하지만', '그러나', '그래서', '그런데', '또한', '그러면', '그럼', '따라서', '즉', '특히', '물론', '반면', '다만', '오히려',
  '혹시', '만약', '만일', '정말', '진짜', '사실', '실제', '실제로', '매우', '아주', '너무', '조금', '약간', '가장', '보통', '원래', '아마',
  '최근', '현재', '이번', '모든', '많은', '바로', '계속', '다시', '더', '또', '다', '좀', '막', '딱',
  '저는', '제가', '나는', '내가', '우리', '우리는', '우리가', '여러분', '여러분들', '모두', '다들', '함께',
  '안녕하세요', '반갑습니다', '감사합니다', '고맙습니다', '맞습니다', '그렇습니다', '좋습니다', '알겠습니다',
  '첫째', '둘째', '셋째', '첫번째', '두번째', '세번째', '하나', '둘', '셋', '왜냐하면', '이렇게', '그렇게',
  '이때', '그때', '여기서', '거기서', '여기에', '거기에', '앞으로', '지금부터', '계속해서', '이어서', '참고로', '결론적으로',
  '무엇보다', '한마디로', '기본적으로', '일반적으로', '구체적으로', '개인적으로', '실질적으로', '결국', '예를',
  '어떻게', '무엇', '어떤', '이런', '그런', '저런', '이거', '그거', '이게', '그게',
  '문제는', '이유는', '방법은', '결론은', '중요한', '핵심은', '사실은', '결국은',
  'the', 'and', 'but', 'for', 'this', 'that', 'hello', 'thank', 'thanks', 'yes', 'no', 'well', 'now', 'so',
]);

const SPEAKER_ROLE_REGEX =
  /^(?:진행자?|사회자?|엠씨|mc|호스트|host|아나운서|캐스터|리포터|기자|출연자?|출연진|게스트|guest|패널|panel|강사|교수|선생님|박사|원장|대표|팀장|실장|부장|과장|작가|감독|pd|피디|질문자?|답변자?|인터뷰어|인터뷰이|나레이터|내레이터|내레이션|성우|화자|발표자|해설자?|상담사|내담자|전문가|의사|변호사|학생|멘토|멘티|남자?|여자?|남성|여성|진행|사회|질문|답변|스피커|speaker|moderator|panelist|presenter|interviewer|interviewee|narrator|q|a)(?:\s*[a-zA-Z0-9가-힣]{0,4})?$/i;

const SPEAKER_HONORIFIC_SUFFIX_REGEX =
  /^[가-힣a-zA-Z]{2,8}(?:님|씨|교수님?|박사님?|선생님|원장님?|대표님?|팀장님?|실장님?|부장님?|과장님?|기자님?|작가님?|감독님?|강사님?|아나운서|변호사|의사|위원장?|의원|사장님?|회장님?|mc|pd)$/i;

const STAGE_DIRECTION_HINTS =
  /웃음|웃으며|박수|침묵|정적|멈춤|화면|자료|자막|효과|bgm|sfx|전환|등장|퇴장|고개|끄덕|미소|시선|카메라|초|분|인사|놀라며|강조|진지|속삭|한숨|울먹|단호|밝게|천천히|빠르게/i;

function stripMatchingOuterBrackets(str: string): string {
  let out = str.trim();
  const outerPairs: Array<[string, string]> = [
    ['[', ']'],
    ['(', ')'],
    ['【', '】'],
    ['<', '>'],
    ['《', '》'],
    ['「', '」'],
    ['『', '』'],
    ['〔', '〕'],
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const [open, close] of outerPairs) {
      if (out.startsWith(open) && out.endsWith(close) && out.length > 2) {
        out = out.slice(1, -1).trim();
        changed = true;
        break;
      }
    }
  }
  return out;
}

export function normalizeSpeakerKey(label: string): string {
  const withoutBullet = label
    .trim()
    .replace(/^[▶▷▸●○■□◆◇▪•★☆※\-\*]+\s*/, '')
    .replace(/[:：]+$/, '');
  const cleaned = stripMatchingOuterBrackets(withoutBullet)
    .replace(/[:：]+$/, '')
    .replace(/\s+/g, '')
    .toLowerCase();

  // 인터뷰 순번형 Q1/Q2 -> q, A1/A2 -> a, 질문1/질문2 -> 질문, 답변1/답변2 -> 답변 통합
  const qaNumMatch = cleaned.match(/^(q|a|질문|답변)\d{1,3}$/i);
  if (qaNumMatch) {
    return qaNumMatch[1].toLowerCase();
  }
  return cleaned;
}

function cleanSpeakerDisplayLabel(label: string): string {
  let out = label
    .trim()
    .replace(/^[▶▷▸●○■□◆◇▪•★☆※\-\*]+\s*/, '')
    .replace(/[:：]+$/, '');
  out = stripMatchingOuterBrackets(out)
    .replace(/[:：]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // "유재석 (웃으며)" 처럼 이름 뒤에 연출 지문 괄호가 붙은 경우 순수 이름만 추출
  const trailingStageParen = out.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (trailingStageParen && STAGE_DIRECTION_HINTS.test(trailingStageParen[2])) {
    out = trailingStageParen[1].trim();
  }

  // 인터뷰 순번형 Q1 -> Q, A1 -> A, 질문1 -> 질문, 답변1 -> 답변
  const qaNumMatch = out.match(/^(q|a|질문|답변)\s*\d{1,3}$/i);
  if (qaNumMatch) {
    return qaNumMatch[1].length === 1 ? qaNumMatch[1].toUpperCase() : qaNumMatch[1];
  }

  return out;
}

function stripLeadingCuePrefix(workingLine: string): string {
  let s = workingLine.trim();
  // 선행 타임코드 제거: [00:15], (00:15), 00:15, 00:01:23
  s = s.replace(/^(?:[\[\(]?\d{1,2}:\d{2}(?::\d{2})?[\]\)]?)\s+/, '');
  // 선행 글머리 기호 제거: ▶, ●, ■, ◆, •, ★, ※
  s = s.replace(/^[▶▷▸●○■□◆◇▪•★☆※]+\s*/, '');
  // 선행 순번(1. / 1) / #1)은 바로 뒤에 명시적 화자 기호([이름] 또는 이름:)가 오는 경우에만 제거
  const numLead = s.match(/^(?:#?\d{1,3}[.)]|S#\d+)\s+(.+)$/i);
  if (numLead) {
    const afterNum = numLead[1].trim();
    if (/^(?:[\[\【\<\《\「『〔]|[가-힣a-zA-Z0-9][가-힣a-zA-Z0-9_\s·\-()]{0,16}\s*[:：])/.test(afterNum)) {
      s = afterNum;
    }
  }
  return s.trim();
}

function isTimeOrSectionLabel(label: string): boolean {
  const clean = label.trim();
  if (/^\d+(?:[:.\-~]\d+)*$/.test(clean)) return true;
  if (/^(?:오전|오후|am|pm)\s*\d{1,2}$/i.test(clean)) return true;
  if (/^\d+\s*(?:분|초|시간|부|장|절|화|회|강|차시|단계|번|년|월|일|%|명|개|원|달러)$/.test(clean)) return true;
  if (/^(?:part|step|scene|cut|chapter|section|ep|s#|no\.?)\s*\d+$/i.test(clean)) return true;
  if (/^(?:제\s*)?\d+\s*(?:부|장|파트|챕터|코너|주제|단계|항목|질문).*$/i.test(clean)) return true;
  return false;
}

function isNonSpeakerLabel(rawLabel: string): boolean {
  const clean = cleanSpeakerDisplayLabel(rawLabel);
  if (!clean || clean.length > 18) return true;
  if (/[.?!,;"'`~@#%^&*+=\\]/.test(clean)) return true;
  if (isTimeOrSectionLabel(clean)) return true;
  const key = normalizeSpeakerKey(clean);
  if (!key || NON_SPEAKER_LABELS.has(key)) return true;
  if (!isLikelySpeakerRole(clean) && HEADING_SUFFIX_REGEX.test(key)) return true;
  return false;
}

function isLikelySpeakerRole(rawLabel: string): boolean {
  const clean = cleanSpeakerDisplayLabel(rawLabel);
  if (!clean || clean.length > 18) return false;
  const withoutParen = clean.replace(/\([^)]*\)/g, '').trim();
  if (!withoutParen) return false;
  return (
    SPEAKER_ROLE_REGEX.test(withoutParen) ||
    SPEAKER_HONORIFIC_SUFFIX_REGEX.test(withoutParen.replace(/\s+/g, ''))
  );
}

function isLikelyCastListHeader(rawCandidate: string, restText: string): string[] | null {
  const key = normalizeSpeakerKey(rawCandidate);
  if (!CAST_LIST_HEADER_LABELS.has(key)) return null;
  const trimmedRest = restText.trim();
  if (!trimmedRest) return null;
  // 대사 문장(예: "출연자: 안녕하세요 반갑습니다.")은 출연자 목록이 아니라 실제 대사임
  if (/[.?!]$/.test(trimmedRest) || trimmedRest.length > 90) return null;
  const parts = trimmedRest
    .split(/[,/·•&、]|\s+및\s+/)
    .map((p) => cleanSpeakerDisplayLabel(p))
    .filter((p) => p.length >= 1 && p.length <= 16 && !isNonSpeakerLabel(p));
  if (parts.length >= 2) {
    return parts;
  }
  return null;
}

function isValidSingleSpaceSpeakerCandidate(token: string): boolean {
  const clean = cleanSpeakerDisplayLabel(token);
  if (!clean || clean.length > 10) return false;
  if (isNonSpeakerLabel(clean)) return false;
  const key = normalizeSpeakerKey(clean);
  if (NON_SPEAKER_FIRST_WORDS.has(key)) return false;
  if (
    !isLikelySpeakerRole(clean) &&
    /(?:습니다|ㅂ니다|세요|까요|네요|군요|지만|에서|으로|에게|한테|까지|부터|처럼|보다|라고|하고|하는|되는|있는|없는|했던|했다|한다|된다|이다|해요|예요|에요|면서|하며|되면|하면)$/.test(
      clean
    )
  ) {
    return false;
  }
  if (!isLikelySpeakerRole(clean) && clean.length >= 2 && /[은는가를을에도만으로과와]$/.test(clean)) {
    return false;
  }
  return true;
}

function getTagForHex(hex: string): string {
  const found = FONT_COLOR_PRESETS.find((p) => p.hex.toLowerCase() === hex.toLowerCase());
  return found ? found.tag : '노랑';
}

function getHexForTag(tag: string): string | undefined {
  return FONT_COLOR_MAP[tag.trim().toLowerCase()];
}

function extractLeadingLineColor(line: string): {
  colorHex?: string;
  colorTag?: string;
  rest: string;
  hasClosingTag: boolean;
} {
  const trimmed = line.trim();
  const hasClosingTag = /\{\/[^}]*\}/.test(trimmed);
  const lineColorMatch = trimmed.match(/^\{([^/}]+)\}(\s*)/);

  if (lineColorMatch) {
    const tagKey = lineColorMatch[1].trim().toLowerCase();
    const mappedHex = FONT_COLOR_MAP[tagKey];
    if (mappedHex) {
      const restAfterTag = trimmed.slice(lineColorMatch[0].length);
      const firstCloseIdx = restAfterTag.search(/\{\/[^}]*\}/);
      const nextOpenIdx = restAfterTag.search(/\{([^/}]+)\}/);
      const hasLeadingSpace = lineColorMatch[2].length > 0;
      const isLineLevelWithInnerInline =
        hasLeadingSpace &&
        firstCloseIdx !== -1 &&
        nextOpenIdx !== -1 &&
        nextOpenIdx < firstCloseIdx;

      if (!hasClosingTag || isLineLevelWithInnerInline) {
        return {
          colorHex: mappedHex,
          colorTag: getTagForHex(mappedHex),
          rest: restAfterTag.trim(),
          hasClosingTag,
        };
      }
    }
  }

  return { rest: trimmed, hasClosingTag };
}

interface ParsedSpeakerMatch {
  speakerLabel: string;
  speakerKey: string;
  rawMatchedLabel: string;
  inlineColorHex?: string;
  inlineColorTag?: string;
  restText: string;
  isStandaloneSpeakerHeader?: boolean;
  matchStyle: 'bracket' | 'colon' | 'delimiter' | 'standalone-bracket' | 'standalone-plain' | 'space';
}

function parseExplicitSpeakerPrefix(workingLine: string): ParsedSpeakerMatch | null {
  const strippedCue = stripLeadingCuePrefix(workingLine);
  const inlineColorPrefix = strippedCue.match(/^\{([^/}]+)\}\s*/);
  let inlineColorHex: string | undefined;
  let inlineColorTag: string | undefined;
  let candidateLine = strippedCue;

  if (inlineColorPrefix) {
    const cKey = inlineColorPrefix[1].trim().toLowerCase();
    if (FONT_COLOR_MAP[cKey]) {
      inlineColorHex = FONT_COLOR_MAP[cKey];
      inlineColorTag = getTagForHex(inlineColorHex);
      candidateLine = strippedCue.slice(inlineColorPrefix[0].length).trim();
    }
  }

  // 1) 괄호형 화자 + 대사: [진행자] 대사, [진행자]: 대사, 【진행자】 대사, <진행자> 대사, 《진행자》 대사, 「진행자」 대사, 『진행자』 대사, (진행자) 대사
  const bracketPairs: Array<[string, string, boolean]> = [
    ['\\[', '\\]', false],
    ['【', '】', false],
    ['<', '>', false],
    ['《', '》', false],
    ['「', '」', false],
    ['『', '』', false],
    ['〔', '〕', false],
    ['\\(', '\\)', true],
  ];

  for (const [openRe, closeRe, isRoundParen] of bracketPairs) {
    const re = new RegExp(`^${openRe}([^${closeRe}\\r\\n]{1,20})${closeRe}(?:\\{\\/[^}]*\\})?\\s*(?:[:：\\-/|>→⇒]\\s*)?(.+)$`);
    const m = candidateLine.match(re);
    if (m) {
      const rawInner = m[1].trim();
      const label = cleanSpeakerDisplayLabel(rawInner);
      const rest = m[2].trim();
      if (!label || !rest) continue;
      if (isNonSpeakerLabel(label)) continue;
      if (isRoundParen && (STAGE_DIRECTION_HINTS.test(rawInner) || label.length > 8)) continue;
      return {
        speakerLabel: label,
        speakerKey: normalizeSpeakerKey(label),
        rawMatchedLabel: rawInner,
        inlineColorHex,
        inlineColorTag,
        restText: rest,
        matchStyle: 'bracket',
      };
    }
  }

  // 2) 콜론형 화자: "진행자: 대사", "김철수(MC): 대사", "유재석 (웃으며): 대사", "김철수 교수님 : 대사", 단독 "진행자:"
  const colonMatch = candidateLine.match(
    /^([가-힣a-zA-Z0-9][가-힣a-zA-Z0-9_\s·\-()]{0,17})\s*[:：]\s*(.*)$/
  );
  if (colonMatch) {
    const rawMatched = colonMatch[1].trim();
    const rawCandidate = cleanSpeakerDisplayLabel(rawMatched);
    const rest = colonMatch[2].trim();
    const spaceCount = (rawCandidate.match(/\s+/g) || []).length;

    const isInvalid =
      !rawCandidate ||
      spaceCount > 2 ||
      isNonSpeakerLabel(rawCandidate) ||
      /^\/\//.test(rest) ||
      isLikelyCastListHeader(rawCandidate, rest) !== null;

    if (!isInvalid) {
      return {
        speakerLabel: rawCandidate,
        speakerKey: normalizeSpeakerKey(rawCandidate),
        rawMatchedLabel: rawMatched,
        inlineColorHex,
        inlineColorTag,
        restText: rest,
        isStandaloneSpeakerHeader: rest.length === 0,
        matchStyle: 'colon',
      };
    }
  }

  // 3) 명확한 구분자 형식: 탭(\t), 3칸 이상 열 공백, 화살표(->/→/⇒/>), 파이프(|), 짧은 화자명 + 슬래시(/)/대시(-)
  // (문장 속 단순 이중공백 오타나 "첫째 - 설명" 머릿말 오탐을 막기 위해 엄격히 매칭)
  const strongDelimMatch = candidateLine.match(
    /^([가-힣a-zA-Z0-9][가-힣a-zA-Z0-9_·()]{0,12})(?:\t+|\s{3,}|\s*(?:->|→|⇒)\s+|\s+[>|]\s+)(.+)$/
  );
  if (strongDelimMatch) {
    const rawMatched = strongDelimMatch[1].trim();
    const rawCandidate = cleanSpeakerDisplayLabel(rawMatched);
    const rest = strongDelimMatch[2].trim();
    if (
      rawCandidate &&
      rest &&
      !isNonSpeakerLabel(rawCandidate) &&
      !NON_SPEAKER_FIRST_WORDS.has(normalizeSpeakerKey(rawCandidate))
    ) {
      return {
        speakerLabel: rawCandidate,
        speakerKey: normalizeSpeakerKey(rawCandidate),
        rawMatchedLabel: rawMatched,
        inlineColorHex,
        inlineColorTag,
        restText: rest,
        matchStyle: 'delimiter',
      };
    }
  }

  const softDelimMatch = candidateLine.match(
    /^([가-힣a-zA-Z0-9][가-힣a-zA-Z0-9_·()]{0,7})\s+[\/–—-]\s+(.+)$/
  );
  if (softDelimMatch) {
    const rawMatched = softDelimMatch[1].trim();
    const rawCandidate = cleanSpeakerDisplayLabel(rawMatched);
    const rest = softDelimMatch[2].trim();
    if (
      rawCandidate &&
      rest &&
      !isNonSpeakerLabel(rawCandidate) &&
      !NON_SPEAKER_FIRST_WORDS.has(normalizeSpeakerKey(rawCandidate))
    ) {
      return {
        speakerLabel: rawCandidate,
        speakerKey: normalizeSpeakerKey(rawCandidate),
        rawMatchedLabel: rawMatched,
        inlineColorHex,
        inlineColorTag,
        restText: rest,
        matchStyle: 'delimiter',
      };
    }
  }

  return null;
}

function matchStandaloneBracketLine(workingLine: string): {
  label: string;
  rawMatchedLabel: string;
  key: string;
  inlineColorHex?: string;
  inlineColorTag?: string;
} | null {
  const cleanLine = stripLeadingCuePrefix(workingLine);
  const m = cleanLine.match(
    /^(?:\{([^/}]+)\}\s*)?[\[\【\<\《\「『〔\(]([^\]\】\>\》\」』〕\)\r\n]{1,20})[\]\】\>\》\」』〕\)](\{\/[^}]*\})?\s*[:：]?$/
  );
  if (!m) return null;
  const rawInner = m[2].trim();
  const isRound = cleanLine.includes('(') && cleanLine.includes(')');
  if (isRound && (STAGE_DIRECTION_HINTS.test(rawInner) || rawInner.length > 8)) return null;

  let inlineColorHex: string | undefined;
  let inlineColorTag: string | undefined;
  if (m[1]) {
    const hex = getHexForTag(m[1]);
    if (hex) {
      inlineColorHex = hex;
      inlineColorTag = getTagForHex(hex);
    }
  }
  const label = cleanSpeakerDisplayLabel(rawInner);
  if (!label) return null;
  return {
    label,
    rawMatchedLabel: rawInner,
    key: normalizeSpeakerKey(label),
    inlineColorHex,
    inlineColorTag,
  };
}

function matchStandalonePlainCandidate(workingLine: string): {
  label: string;
  rawMatchedLabel: string;
  key: string;
} | null {
  const cleanLine = stripLeadingCuePrefix(
    workingLine.replace(/\{([^/}]+)\}/g, '').replace(/\{\/[^}]*\}/g, '')
  );
  if (!cleanLine || cleanLine.length > 14) return null;
  if (/^#{1,3}\s+/.test(cleanLine)) return null;
  if (/^[\[\(\【\<\《\「『〔]/.test(cleanLine)) return null;
  if (isNonSpeakerLabel(cleanLine)) return null;
  if ((cleanLine.match(/\s+/g) || []).length > 1) return null;
  if (!/^[가-힣a-zA-Z0-9][가-힣a-zA-Z0-9_\s·\-()]{0,13}$/.test(cleanLine)) return null;
  if (NON_SPEAKER_FIRST_WORDS.has(normalizeSpeakerKey(cleanLine))) return null;
  if (
    !isLikelySpeakerRole(cleanLine) &&
    /(?:습니다|ㅂ니다|세요|까요|네요|군요|했다|한다|된다|이다|해요|예요|에요)$/.test(cleanLine)
  ) {
    return null;
  }
  return {
    label: cleanSpeakerDisplayLabel(cleanLine),
    rawMatchedLabel: cleanLine,
    key: normalizeSpeakerKey(cleanLine),
  };
}

interface AnalyzedScriptSpeakers {
  speakers: SpeakerColorAssignment[];
  lineMatches: Map<number, ParsedSpeakerMatch>;
  castHeaderLineIndices: Set<number>;
}

/**
 * 대본 전체를 면밀히 다단계(Multi-pass) 분석하여 진짜 발표자만 정확히 추려냅니다:
 * 1) 출연자 목록 헤더(출연자: A, B, C) 및 사용자 직접 추가 출연자 수집
 * 2) 명시적 화자 형식([이름], 이름:, 이름\t, 이름 →, 타임코드/번호 접두사 등) + 단독 화자 줄 수집
 * 3) 동일 인물 표기 병합 ("김철수(MC)" -> "김철수", "유재석 (웃으며)" -> "유재석", "Q1/Q2" -> "Q")
 * 4) 엄격한 최소 등장 횟수(기본 10회 이상) 필터로 문장 시작 머릿말·소제목·1회성 항목을 100% 제거
 * 5) 확정된 발표자들에게 중복 없는 고유 색상 자동 배정
 */
function analyzeScriptSpeakers(
  text: string,
  options?: SpeakerDetectionOptions
): AnalyzedScriptSpeakers {
  const minSpeakerCount = Math.max(
    1,
    typeof options?.minSpeakerCount === 'number' && Number.isFinite(options.minSpeakerCount)
      ? Math.floor(options.minSpeakerCount)
      : DEFAULT_MIN_SPEAKER_COUNT
  );

  const rawLines = text.split('\n');
  const excludedSet = new Set((options?.excludedSpeakers || []).map(normalizeSpeakerKey).filter(Boolean));
  const customSpeakerMap = new Map<string, string>();
  (options?.customSpeakers || []).forEach((name) => {
    const clean = cleanSpeakerDisplayLabel(name);
    const key = normalizeSpeakerKey(clean);
    if (clean && key && !excludedSet.has(key) && !customSpeakerMap.has(key)) {
      customSpeakerMap.set(key, clean);
    }
  });

  const castHintMap = new Map<string, string>();
  const castHeaderLineIndices = new Set<number>();

  const preparedLines = rawLines.map((raw, idx) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return {
        idx,
        empty: true,
        rest: '',
        cleanCheck: '',
        colorHex: undefined as string | undefined,
        colorTag: undefined as string | undefined,
      };
    }
    const leading = extractLeadingLineColor(trimmed);
    const cleanCheck = leading.rest.replace(/\{([^/}]+)\}/g, '').replace(/\{\/[^}]*\}/g, '').trim();
    return {
      idx,
      empty: !leading.rest,
      rest: leading.rest,
      cleanCheck,
      colorHex: leading.colorHex,
      colorTag: leading.colorTag,
    };
  });

  const getNextNonEmptyLine = (lineIdx: number) => {
    for (let j = lineIdx + 1; j < preparedLines.length && j <= lineIdx + 2; j++) {
      if (!preparedLines[j].empty) return preparedLines[j];
    }
    return null;
  };

  // Pass 0: 출연자 목록 헤더 감지 (예: "출연자: 유재석, 박명수, 정준하")
  preparedLines.forEach((pl) => {
    if (pl.empty || /^#{1,3}\s+/.test(pl.cleanCheck)) return;
    const colon = pl.cleanCheck.match(/^([가-힣a-zA-Z0-9\s]{1,12})\s*[:：]\s*(.+)$/);
    if (colon) {
      const castNames = isLikelyCastListHeader(colon[1], colon[2]);
      if (castNames) {
        castHeaderLineIndices.add(pl.idx);
        castNames.forEach((name) => {
          const key = normalizeSpeakerKey(name);
          if (key && !excludedSet.has(key) && !castHintMap.has(key)) {
            castHintMap.set(key, name);
          }
        });
      }
    }
  });

  // Pass 1: 명시적 화자 형식 후보 수집
  const candidateLineMatches = new Map<number, ParsedSpeakerMatch>();

  preparedLines.forEach((pl) => {
    if (pl.empty || castHeaderLineIndices.has(pl.idx) || /^#{1,3}\s+/.test(pl.cleanCheck)) return;
    const explicit = parseExplicitSpeakerPrefix(pl.rest);
    if (explicit && !excludedSet.has(explicit.speakerKey)) {
      candidateLineMatches.set(pl.idx, explicit);
    }
  });

  // Pass 2A: 단독 괄호 화자 [이름] 및 단독 이름 줄(표/방송대본) 후보 수집
  preparedLines.forEach((pl) => {
    if (pl.empty || candidateLineMatches.has(pl.idx) || castHeaderLineIndices.has(pl.idx)) return;
    if (/^#{1,3}\s+/.test(pl.cleanCheck)) return;

    const sb = matchStandaloneBracketLine(pl.rest);
    if (sb && !excludedSet.has(sb.key) && !isNonSpeakerLabel(sb.label)) {
      candidateLineMatches.set(pl.idx, {
        speakerLabel: sb.label,
        speakerKey: sb.key,
        rawMatchedLabel: sb.rawMatchedLabel,
        inlineColorHex: sb.inlineColorHex,
        inlineColorTag: sb.inlineColorTag,
        restText: '',
        isStandaloneSpeakerHeader: true,
        matchStyle: 'standalone-bracket',
      });
      return;
    }

    const sp = matchStandalonePlainCandidate(pl.rest);
    if (sp && !excludedSet.has(sp.key)) {
      const nextLine = getNextNonEmptyLine(pl.idx);
      if (nextLine && !/^#{1,3}\s+/.test(nextLine.cleanCheck)) {
        const nextIsAlsoPlainHeader =
          matchStandalonePlainCandidate(nextLine.rest) !== null && nextLine.cleanCheck.length <= 10;
        if (!nextIsAlsoPlainHeader || customSpeakerMap.has(sp.key) || castHintMap.has(sp.key)) {
          candidateLineMatches.set(pl.idx, {
            speakerLabel: sp.label,
            speakerKey: sp.key,
            rawMatchedLabel: sp.rawMatchedLabel,
            restText: '',
            isStandaloneSpeakerHeader: true,
            matchStyle: 'standalone-plain',
          });
        }
      }
    }
  });

  // Pass 2B: 동일 인물의 역할 괄호 표기 통합 ("김철수(MC)" + "김철수" -> "김철수")
  const rawCandidateKeys = new Set<string>();
  candidateLineMatches.forEach((m) => rawCandidateKeys.add(m.speakerKey));
  customSpeakerMap.forEach((_, k) => rawCandidateKeys.add(k));
  castHintMap.forEach((_, k) => rawCandidateKeys.add(k));

  candidateLineMatches.forEach((m) => {
    const parenSplit = m.speakerLabel.match(/^(.+?)\s*\([^)]+\)$/);
    if (parenSplit) {
      const baseLabel = cleanSpeakerDisplayLabel(parenSplit[1]);
      const baseKey = normalizeSpeakerKey(baseLabel);
      if (baseKey && rawCandidateKeys.has(baseKey)) {
        m.speakerLabel = baseLabel;
        m.speakerKey = baseKey;
      }
    }
  });

  // Pass 2C: 현재까지 수집된 후보들의 빈도 계산 (단일 공백 폴백 여부 판단용)
  const prelimCounts = new Map<string, number>();
  candidateLineMatches.forEach((m) => {
    prelimCounts.set(m.speakerKey, (prelimCounts.get(m.speakerKey) || 0) + 1);
  });

  const alreadyQualifiedExplicitKeys = new Set<string>();
  prelimCounts.forEach((cnt, key) => {
    if (cnt >= minSpeakerCount) alreadyQualifiedExplicitKeys.add(key);
  });

  // 알려진 커스텀 / 출연자 목록 / 이미 자격을 충족한 화자 이름 (긴 이름 우선)
  const priorityLabelEntries: Array<{ key: string; label: string }> = [];
  const addedPriorityKeys = new Set<string>();
  const pushPriority = (key: string, label: string) => {
    if (!key || !label || addedPriorityKeys.has(key) || excludedSet.has(key)) return;
    addedPriorityKeys.add(key);
    priorityLabelEntries.push({ key, label });
  };
  customSpeakerMap.forEach((label, key) => pushPriority(key, label));
  castHintMap.forEach((label, key) => pushPriority(key, label));
  candidateLineMatches.forEach((m) => {
    if (alreadyQualifiedExplicitKeys.has(m.speakerKey)) {
      pushPriority(m.speakerKey, m.speakerLabel);
    }
  });
  priorityLabelEntries.sort((a, b) => b.label.length - a.label.length);

  // Pass 2D: 단일 공백 형식("이름 대사") 보완 탐색
  // - 1) 사용자 등록/출연자 목록/이미 확정된 화자의 누락된 콜론 줄은 항상 복구
  // - 2) 대본 전체가 기호 없이 "이름 대사"로만 쓰인 경우(명시적 확정 화자가 0명일 때)에 한해
  //      최소 등장 횟수(기본 10회) 이상 등장하는 2명 이상의 순수 이름만 발표자로 승격
  const bareSpaceCandidates = new Map<number, { label: string; key: string; rest: string }>();
  const bareSpaceCounts = new Map<string, number>();

  preparedLines.forEach((pl) => {
    if (pl.empty || candidateLineMatches.has(pl.idx) || castHeaderLineIndices.has(pl.idx)) return;
    if (/^#{1,3}\s+/.test(pl.cleanCheck)) return;

    const cueStripped = stripLeadingCuePrefix(pl.rest);

    for (const entry of priorityLabelEntries) {
      const escaped = entry.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`^${escaped}\\s+(.+)$`, 'i');
      const m = cueStripped.match(re);
      if (m && m[1].trim()) {
        candidateLineMatches.set(pl.idx, {
          speakerLabel: entry.label,
          speakerKey: entry.key,
          rawMatchedLabel: entry.label,
          restText: m[1].trim(),
          matchStyle: 'space',
        });
        return;
      }
    }

    // 이미 명시적/단독 줄 형식으로 자격을 충족한 화자가 존재하면 일반 문장 첫 어절을 화자로 추론하지 않음 (머릿말 오탐 원천 차단)
    if (alreadyQualifiedExplicitKeys.size > 0) return;

    const m = cueStripped.match(/^([가-힣a-zA-Z0-9][가-힣a-zA-Z0-9_·()]{0,9})\s+(.+)$/);
    if (!m) return;
    const rawToken = cleanSpeakerDisplayLabel(m[1]);
    const rest = m[2].trim();
    if (!rawToken || !rest) return;
    const key = normalizeSpeakerKey(rawToken);
    if (excludedSet.has(key)) return;

    if (isValidSingleSpaceSpeakerCandidate(rawToken)) {
      bareSpaceCandidates.set(pl.idx, { label: rawToken, key, rest });
      bareSpaceCounts.set(key, (bareSpaceCounts.get(key) || 0) + 1);
    }
  });

  if (alreadyQualifiedExplicitKeys.size === 0) {
    const qualifiedBareKeys = new Set<string>();
    bareSpaceCounts.forEach((cnt, key) => {
      const combinedCnt = cnt + (prelimCounts.get(key) || 0);
      if (combinedCnt >= minSpeakerCount) {
        qualifiedBareKeys.add(key);
      }
    });

    if (qualifiedBareKeys.size >= 2 || (qualifiedBareKeys.size >= 1 && customSpeakerMap.size >= 1)) {
      bareSpaceCandidates.forEach((cand, idx) => {
        if (qualifiedBareKeys.has(cand.key)) {
          candidateLineMatches.set(idx, {
            speakerLabel: cand.label,
            speakerKey: cand.key,
            rawMatchedLabel: cand.label,
            restText: cand.rest,
            matchStyle: 'space',
          });
        }
      });
    }
  }

  // Pass 3A: 전체 대본 기준 후보별 총 등장 횟수 최종 집계
  const totalCountMap = new Map<string, number>();
  candidateLineMatches.forEach((m) => {
    totalCountMap.set(m.speakerKey, (totalCountMap.get(m.speakerKey) || 0) + 1);
  });

  // Pass 3B: 엄격한 발표자 확정 게이트!
  // - 사용자가 직접 추가한 발표자(customSpeakerMap)는 횟수와 무관하게 항상 포함
  // - 자동 감지된 후보는 반드시 minSpeakerCount(기본 10회) 이상 등장해야 발표자로 인정!
  //   (10회 미만 문장 머릿말·소제목·일회성 표기는 모두 탈락시켜 일반 본문으로 보존)
  const confirmedSpeakerKeys = new Set<string>();
  customSpeakerMap.forEach((_, key) => confirmedSpeakerKeys.add(key));
  totalCountMap.forEach((cnt, key) => {
    if (cnt >= minSpeakerCount) {
      confirmedSpeakerKeys.add(key);
    }
  });

  // 탈락한 후보 줄을 lineMatches에서 완전히 제거 (본문 텍스트/색상 훼손 방지)
  const lineMatches = new Map<number, ParsedSpeakerMatch>();
  candidateLineMatches.forEach((m, idx) => {
    if (confirmedSpeakerKeys.has(m.speakerKey)) {
      lineMatches.set(idx, m);
    }
  });

  // Pass 4: 확정된 발표자 목록 생성 및 중복 없는 고유 색상 배정
  const order: string[] = [];
  const labelMap = new Map<string, string>();
  const explicitColorMap = new Map<string, { hex: string; tag: string }>();
  const countMap = new Map<string, number>();

  preparedLines.forEach((pl) => {
    const matched = lineMatches.get(pl.idx);
    if (!matched) return;
    const key = matched.speakerKey;
    if (!labelMap.has(key)) {
      order.push(key);
      labelMap.set(key, customSpeakerMap.get(key) || matched.speakerLabel);
      countMap.set(key, 0);
    }
    countMap.set(key, (countMap.get(key) || 0) + 1);

    const detectedHex = matched.inlineColorHex || pl.colorHex;
    const detectedTag = matched.inlineColorTag || pl.colorTag;
    if (detectedHex && detectedTag && !explicitColorMap.has(key)) {
      explicitColorMap.set(key, { hex: detectedHex, tag: detectedTag });
    }
  });

  // 사용자가 직접 추가한 출연자는 대본에 아직 0회여도 항상 목록에 표시
  customSpeakerMap.forEach((label, key) => {
    if (!labelMap.has(key)) {
      order.push(key);
      labelMap.set(key, label);
      countMap.set(key, 0);
    }
  });

  // 사용자 지정 색상 오버라이드 반영 (최우선 순위)
  const finalOverrideMap = new Map<string, { hex: string; tag: string }>();
  if (options?.speakerColors) {
    Object.entries(options.speakerColors).forEach(([rawKey, tag]) => {
      const k = normalizeSpeakerKey(rawKey);
      const hex = getHexForTag(tag);
      if (k && hex) {
        finalOverrideMap.set(k, { hex, tag: getTagForHex(hex) });
      }
    });
  }

  // 이미 확정된(오버라이드 + 명시 태그) 색상을 중복 방지 집합에 등록
  const usedHexes = new Set<string>();
  order.forEach((key) => {
    const preferred = finalOverrideMap.get(key) || explicitColorMap.get(key);
    if (preferred) {
      usedHexes.add(preferred.hex.toLowerCase());
    }
  });

  let nextPresetIdx = 0;
  const pickNextPreset = (): { hex: string; tag: string } => {
    for (let i = 0; i < FONT_COLOR_PRESETS.length; i++) {
      const candidate = FONT_COLOR_PRESETS[(nextPresetIdx + i) % FONT_COLOR_PRESETS.length];
      if (!usedHexes.has(candidate.hex.toLowerCase())) {
        usedHexes.add(candidate.hex.toLowerCase());
        nextPresetIdx = (nextPresetIdx + i + 1) % FONT_COLOR_PRESETS.length;
        return { hex: candidate.hex, tag: candidate.tag };
      }
    }
    const fallback = FONT_COLOR_PRESETS[nextPresetIdx % FONT_COLOR_PRESETS.length];
    nextPresetIdx = (nextPresetIdx + 1) % FONT_COLOR_PRESETS.length;
    return { hex: fallback.hex, tag: fallback.tag };
  };

  const speakers: SpeakerColorAssignment[] = order.map((key) => {
    const assigned = finalOverrideMap.get(key) || explicitColorMap.get(key) || pickNextPreset();
    return {
      key,
      label: labelMap.get(key) || key,
      colorHex: assigned.hex,
      colorTag: assigned.tag,
      lineCount: countMap.get(key) || 0,
      isCustom: customSpeakerMap.has(key),
    };
  });

  return { speakers, lineMatches, castHeaderLineIndices };
}

/**
 * 대본 전체를 분석하여 발표자(화자) 목록과 각 발표자별 통일 색상을 결정합니다.
 */
export function detectSpeakersAndColors(
  text: string,
  options?: SpeakerDetectionOptions
): SpeakerColorAssignment[] {
  return analyzeScriptSpeakers(text, options).speakers;
}

/**
 * 대본 텍스트 전체에서 특정 발표자의 이름을 새 이름으로 일괄 변경합니다.
 */
export function renameSpeakerInScript(
  text: string,
  oldSpeakerKey: string,
  newSpeakerLabel: string,
  options?: SpeakerDetectionOptions
): string {
  const cleanNew = cleanSpeakerDisplayLabel(newSpeakerLabel);
  if (!cleanNew) return text;
  const targetKey = normalizeSpeakerKey(oldSpeakerKey);
  const { lineMatches } = analyzeScriptSpeakers(text, options);
  const rawLines = text.split('\n');

  return rawLines
    .map((rawLine, idx) => {
      const matched = lineMatches.get(idx);
      if (!matched || matched.speakerKey !== targetKey) return rawLine;

      const trimmed = rawLine.trim();
      const leading = extractLeadingLineColor(trimmed);
      const colorPrefix = leading.colorTag ? `{${leading.colorTag}} ` : '';
      const targetText = matched.rawMatchedLabel || matched.speakerLabel;
      const escapedOld = targetText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const replacedRest = leading.rest.replace(new RegExp(escapedOld, 'i'), cleanNew);
      return `${colorPrefix}${replacedRest}`;
    })
    .join('\n');
}

/**
 * 대본 텍스트 전체에서 같은 발표자의 모든 줄에 동일한 {색상} 태그를 일괄 적용/통일합니다.
 * - colorOverrides: 특정 발표자(key)의 색상을 사용자가 지정한 태그(예: '핑크')로 변경할 때 사용
 */
export function unifySpeakerColorsInScript(
  text: string,
  colorOverrides?: Record<string, string>,
  options?: SpeakerDetectionOptions
): string {
  const mergedOptions: SpeakerDetectionOptions = {
    ...options,
    speakerColors: {
      ...(options?.speakerColors || {}),
      ...(colorOverrides || {}),
    },
  };
  const { speakers, lineMatches, castHeaderLineIndices } = analyzeScriptSpeakers(text, mergedOptions);
  if (speakers.length === 0) return text;

  // 모든 출연자가 중복 없는 고유 색상을 갖도록 최종 색상표 구성
  const speakerTagMap = new Map<string, string>();
  const usedTags = new Set<string>();

  // 1) 사용자 지정 오버라이드 먼저 고정
  speakers.forEach((sp) => {
    const overrideTag = mergedOptions.speakerColors?.[sp.key];
    if (overrideTag && getHexForTag(overrideTag)) {
      const canonicalTag = getTagForHex(getHexForTag(overrideTag)!);
      speakerTagMap.set(sp.key, canonicalTag);
      usedTags.add(canonicalTag);
    }
  });

  // 2) 나머지 출연자는 기존 색상이 다른 출연자와 겹치지 않으면 유지, 겹치면 빈 프리셋 색상 자동 배정
  speakers.forEach((sp) => {
    if (speakerTagMap.has(sp.key)) return;
    if (!usedTags.has(sp.colorTag)) {
      speakerTagMap.set(sp.key, sp.colorTag);
      usedTags.add(sp.colorTag);
      return;
    }
    const freePreset = FONT_COLOR_PRESETS.find((p) => !usedTags.has(p.tag));
    const chosenTag = freePreset ? freePreset.tag : sp.colorTag;
    speakerTagMap.set(sp.key, chosenTag);
    usedTags.add(chosenTag);
  });

  const rawLines = text.split('\n');
  let activeSpeakerTag: string | undefined;
  let consecutiveBlanks = 0;

  const updatedLines = rawLines.map((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      consecutiveBlanks++;
      if (consecutiveBlanks >= 2) {
        activeSpeakerTag = undefined;
      }
      return rawLine;
    }
    consecutiveBlanks = 0;

    const { rest } = extractLeadingLineColor(trimmed);
    const cleanCheck = rest.replace(/\{([^/}]+)\}/g, '').replace(/\{\/[^}]*\}/g, '').trim();
    const matched = lineMatches.get(idx);

    if (castHeaderLineIndices.has(idx)) {
      activeSpeakerTag = undefined;
      return rest;
    }

    if (/^#{1,3}\s+/.test(cleanCheck) || (!matched && /^\[([^\]]+)\]$/.test(cleanCheck))) {
      activeSpeakerTag = undefined;
      return rest;
    }

    // 실제 발표자 발화가 아닌 중간 삽입 텍스트(인트로/바디/인써트/자막/자료화면 등)는
    // 색상을 부여하지 않고 기존에 잘못 붙은 색상 태그도 제거하며, 이후 삽입 설명줄로 색상이 번지지 않게 끊음
    if (!matched && isInsertedNonSpokenCueLine(cleanCheck)) {
      activeSpeakerTag = undefined;
      return rest;
    }

    // 발표자 대사 중간의 짧은 연기 지문 (웃음)/(박수)은 색상을 빼되 다음 대사의 화자 색상은 유지
    if (!matched && isInlineActingBeatLine(cleanCheck)) {
      return rest;
    }

    if (matched) {
      const targetTag = speakerTagMap.get(matched.speakerKey);
      activeSpeakerTag = targetTag;
      if (!targetTag) return rawLine;

      const withoutLeadingTag = rest.replace(/^\{([^/}]+)\}\s*/, (match, tag) =>
        FONT_COLOR_MAP[tag.trim().toLowerCase()] ? '' : match
      );
      return `{${targetTag}} ${withoutLeadingTag}`;
    }

    // 실제 발표자 아래 이어지는 발화 대사 줄만 같은 색상으로 통일
    if (activeSpeakerTag) {
      return `{${activeSpeakerTag}} ${rest}`;
    }

    // 발표자 발화 구간 밖(대본 상단 메타정보 또는 인트로/바디/인써트 아래 삽입 설명)은 색깔 표시 없이 유지
    return rest;
  });

  return updatedLines.join('\n');
}

/**
 * 대본 텍스트를 문장(Sentence) 단위의 라인 구조, 단어 토큰, 챕터 태그, 폰트 색상, 감지된 발표자 목록으로 파싱
 */
export function tokenizeScript(
  text: string,
  options?: SpeakerDetectionOptions
): {
  tokens: WordToken[];
  lines: ScriptLine[];
  chapters: ChapterMarker[];
  sentenceLines: ScriptLine[];
  speakers: SpeakerColorAssignment[];
} {
  const { speakers, lineMatches, castHeaderLineIndices } = analyzeScriptSpeakers(text, options);
  const autoSpeakerColorMap = new Map<string, string>();
  const speakerDisplayLabelMap = new Map<string, string>();
  speakers.forEach((sp) => {
    autoSpeakerColorMap.set(sp.key, sp.colorHex);
    speakerDisplayLabelMap.set(sp.key, sp.label);
  });

  const rawLines = text.split('\n');
  const tokens: WordToken[] = [];
  const lines: ScriptLine[] = [];
  const chapters: ChapterMarker[] = [];
  const sentenceLines: ScriptLine[] = [];

  let tokenCounter = 0;
  let lineCounter = 0;
  let sentenceCounter = 0;
  let activeContinuationSpeakerColor: string | undefined;
  let pendingSpeakerLabel: string | undefined;
  let consecutiveBlankLines = 0;

  rawLines.forEach((rawLineText, rawIdx) => {
    let workingLine = rawLineText.trim();

    // 빈 줄 처리 (빈 줄 2개 이상 연속 시 발표자 연속 색상도 초기화하여 삽입 구간 색상 번짐 방지)
    if (!workingLine) {
      consecutiveBlankLines++;
      if (consecutiveBlankLines > 1) {
        pendingSpeakerLabel = undefined;
        activeContinuationSpeakerColor = undefined;
      }
      lines.push({
        lineIndex: lineCounter++,
        sentenceIndex: -1,
        tokens: [],
        rawText: '',
      });
      return;
    }
    consecutiveBlankLines = 0;

    // 1. 줄 시작 부분에 전체 줄 색상 태그가 있는 경우 확인
    const leadingColor = extractLeadingLineColor(workingLine);
    let lineDefaultColor: string | undefined = leadingColor.colorHex;
    const hasClosingTagInLine = leadingColor.hasClosingTag;
    workingLine = leadingColor.rest;

    if (!workingLine) {
      lines.push({
        lineIndex: lineCounter++,
        sentenceIndex: -1,
        tokens: [],
        rawText: '',
      });
      return;
    }

    const matchedSpeaker = lineMatches.get(rawIdx);

    // 2. 챕터 태그 감지 (# 1. 도입부, ## 소제목, 또는 화자가 아닌 단독 [파트명])
    const cleanForChapterCheck = workingLine
      .replace(/\{([^/}]+)\}/g, '')
      .replace(/\{\/[^}]*\}/g, '')
      .trim();
    const isHashTag = /^#{1,3}\s+(.+)/.test(cleanForChapterCheck);
    const isStandaloneBracketTag = !matchedSpeaker && /^\[([^\]]+)\]$/.test(cleanForChapterCheck);
    let chapterTitle: string | undefined;

    if (isHashTag) {
      const match = cleanForChapterCheck.match(/^#{1,3}\s+(.+)/);
      if (match) chapterTitle = match[1].trim();
    } else if (isStandaloneBracketTag) {
      const match = cleanForChapterCheck.match(/^\[([^\]]+)\]$/);
      if (match) chapterTitle = match[1].trim();
    }

    if (chapterTitle) {
      activeContinuationSpeakerColor = undefined;
      pendingSpeakerLabel = undefined;
      const thisLineIdx = lineCounter++;
      chapters.push({
        id: `chap-${thisLineIdx}`,
        title: chapterTitle,
        lineIndex: thisLineIdx,
        tokenIndex: tokenCounter,
      });
      lines.push({
        lineIndex: thisLineIdx,
        sentenceIndex: -1,
        tokens: [],
        rawText: rawLineText,
        isChapterHeading: true,
        chapterTitle: chapterTitle,
        color: undefined,
      });
      return;
    }

    // 2-B. 비발화 삽입 텍스트 판별 (인트로, 바디, 인써트, 자막, 자료화면, VCR, BGM, 출연자 목록 등)
    const isCastHeader = castHeaderLineIndices.has(rawIdx);
    const isNonSpokenCue =
      !matchedSpeaker && (isCastHeader || isInsertedNonSpokenCueLine(cleanForChapterCheck));
    const isActingBeat = !matchedSpeaker && !isNonSpokenCue && isInlineActingBeatLine(cleanForChapterCheck);
    let isNonSpokenInsertLine = false;

    if (isNonSpokenCue) {
      activeContinuationSpeakerColor = undefined;
      pendingSpeakerLabel = undefined;
      lineDefaultColor = undefined;
      isNonSpokenInsertLine = true;
    } else if (isActingBeat) {
      // 짧은 연기 지문 (웃음)/(박수)은 자체 색상 없이 표시하되 다음 대사의 발표자 색상은 유지
      lineDefaultColor = undefined;
      isNonSpokenInsertLine = true;
    }

    // 3. 발표자(화자) 이름 추출 및 같은 발표자 자동 동일 색상 적용
    let lineSpeakerLabel: string | undefined;
    let speakerColor: string | undefined = lineDefaultColor;

    if (matchedSpeaker) {
      const spKey = matchedSpeaker.speakerKey;
      const unifiedSpeakerHex = autoSpeakerColorMap.get(spKey);
      const hasUserColorOverride = Boolean(options?.speakerColors?.[spKey]);

      lineSpeakerLabel = speakerDisplayLabelMap.get(spKey) || matchedSpeaker.speakerLabel;

      if (hasUserColorOverride && unifiedSpeakerHex) {
        // 사용자가 이 출연자의 색상을 명시적으로 변경한 경우 항상 해당 색상으로 통일
        lineDefaultColor = unifiedSpeakerHex;
        speakerColor = unifiedSpeakerHex;
      } else if (matchedSpeaker.inlineColorHex) {
        speakerColor = matchedSpeaker.inlineColorHex;
        if (!hasClosingTagInLine) {
          lineDefaultColor = speakerColor;
        }
      } else if (!lineDefaultColor && unifiedSpeakerHex) {
        lineDefaultColor = unifiedSpeakerHex;
        speakerColor = unifiedSpeakerHex;
      } else if (lineDefaultColor) {
        speakerColor = lineDefaultColor;
      }

      activeContinuationSpeakerColor = speakerColor || unifiedSpeakerHex;

      // 단독 화자 헤더 줄("[진행자]", "진행자:", "유재석")인 경우 다음 줄 대사에 화자 배지와 색상을 물려줌
      if (matchedSpeaker.isStandaloneSpeakerHeader) {
        pendingSpeakerLabel = lineSpeakerLabel;
        return;
      }

      pendingSpeakerLabel = undefined;
      workingLine = matchedSpeaker.restText;
    } else if (!isNonSpokenInsertLine) {
      if (pendingSpeakerLabel) {
        lineSpeakerLabel = pendingSpeakerLabel;
        pendingSpeakerLabel = undefined;
      }
      if (!lineDefaultColor && activeContinuationSpeakerColor) {
        lineDefaultColor = activeContinuationSpeakerColor;
        speakerColor = activeContinuationSpeakerColor;
      } else if (!activeContinuationSpeakerColor && speakers.length > 0 && !hasClosingTagInLine) {
        // 발표자 구간 밖(인트로/바디/인써트 아래 삽입 설명 등)에는 발표자 색상을 입히지 않음
        lineDefaultColor = undefined;
        speakerColor = undefined;
        isNonSpokenInsertLine = true;
      }
    }

    // 4. 한 줄에 여러 문장이 있는 경우 문장 부호(. ? !) 기준으로 분리하되 인라인 색상 상태는 유지
    const sentenceChunks = workingLine
      .split(/(?<=[가-힣a-zA-Z][.?!](?:\{\/[^}]*\})?)\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let activeInlineColor: string | undefined = lineDefaultColor;

    sentenceChunks.forEach((chunk, chunkIdx) => {
      const rawWords = extractWordsPreservingParentheses(chunk);
      if (rawWords.length === 0) return;

      const thisLineIdx = lineCounter++;
      const thisSentenceIdx = sentenceCounter++;
      const lineTokens: WordToken[] = [];

      rawWords.forEach((rawWord) => {
        let wordText = rawWord;
        let resetAfterThisWord = false;

        // 단어 앞이나 중간에 시작 색상 태그 {색상} 이 있는 경우 추출
        const openTagRegex = /\{([^/}]+)\}/g;
        let openMatch: RegExpExecArray | null;
        while ((openMatch = openTagRegex.exec(wordText)) !== null) {
          const tagKey = openMatch[1].trim().toLowerCase();
          if (FONT_COLOR_MAP[tagKey]) {
            activeInlineColor = FONT_COLOR_MAP[tagKey];
          }
        }
        wordText = wordText.replace(/\{([^/}]+)\}/g, '');

        // 닫는 색상 태그 {/} 또는 {/색상} 이 있는 경우 현재 단어까지 색상을 적용한 뒤 기본 줄 색상으로 복귀
        if (/\{\/[^}]*\}/.test(wordText)) {
          resetAfterThisWord = true;
          wordText = wordText.replace(/\{\/[^}]*\}/g, '');
        }

        const trimmedWord = wordText.trim();
        const wordColor = isNonSpokenInsertLine ? undefined : activeInlineColor;

        if (resetAfterThisWord) {
          activeInlineColor = lineDefaultColor;
        }

        if (!trimmedWord) return;

        // 괄호/지문 및 부가어절(영단어/외래어 병기 등) 분석
        const OPEN_BRACKETS = '([（〔【〈《「';
        const CLOSE_BRACKETS = ')]）〕】〉》」';
        const hasOpen = [...trimmedWord].some((ch) => OPEN_BRACKETS.includes(ch));
        const hasClose = [...trimmedWord].some((ch) => CLOSE_BRACKETS.includes(ch));

        let isParenthetical = false;
        let cleaned = cleanWord(trimmedWord);
        let altCleaned: string | undefined;

        if (hasOpen || hasClose) {
          // 괄호 안의 내용을 완전히 제거했을 때 외부에 남는 한국어/텍스트 확인
          const stripped = trimmedWord
            .replace(/[\(\[\（\〔\【\〈\《\「][^\)\]\）\〕\】\〉\》\」]*[\)\]\）\〕\】\〉\》\」]/g, '')
            .trim();

          if (!stripped) {
            // (자료화면 제시), (웃음) 등 괄호 밖 텍스트가 없는 순수 지문/비발화 연출
            isParenthetical = true;
            cleaned = '';
          } else {
            // "카슨(Anne Carson)을" 또는 "스마트폰(Smartphone)" 처럼 본문 명사/조사에 괄호 병기가 붙은 경우:
            // 괄호 밖의 본문(예: "카슨을", "스마트폰")을 기본 cleanWord로 추출하여 음성인식의 기준어로 삼습니다.
            cleaned = cleanWord(stripped);
            isParenthetical = false;

            // 괄호 안의 내용(예: "Anne Carson", "Smartphone")도 보조 인식어(altCleanWord)로 등록
            const parenMatch = trimmedWord.match(/[\(\[\（\〔\【\〈\《\「]([^\)\]\）\〕\】\〉\》\」]*)[\)\]\）\〕\】\〉\》\」]/);
            if (parenMatch && parenMatch[1]) {
              altCleaned = cleanWord(parenMatch[1]);
            }
          }
        }

        const phoneticVariants =
          !isParenthetical && !isNonSpokenInsertLine
            ? buildPhoneticVariants(trimmedWord, cleaned)
            : [];

        const token: WordToken = {
          index: tokenCounter,
          word: trimmedWord,
          cleanWord: cleaned,
          altCleanWord: altCleaned,
          isParenthetical,
          isNonSpoken: isNonSpokenInsertLine || undefined,
          phoneticWords: phoneticVariants.length > 0 ? phoneticVariants : undefined,
          lineIndex: thisLineIdx,
          sentenceIndex: thisSentenceIdx,
          color: wordColor,
        };
        tokens.push(token);
        lineTokens.push(token);
        tokenCounter++;
      });

      if (lineTokens.length === 0) return;

      const scriptLine: ScriptLine = {
        lineIndex: thisLineIdx,
        sentenceIndex: thisSentenceIdx,
        tokens: lineTokens,
        rawText: chunk,
        isNonSpokenInsert: isNonSpokenInsertLine || undefined,
        color: isNonSpokenInsertLine ? undefined : speakerColor || lineDefaultColor,
        speakerLabel: chunkIdx === 0 ? lineSpeakerLabel : undefined,
      };

      lines.push(scriptLine);
      sentenceLines.push(scriptLine);
    });
  });

  chapters.forEach((ch) => {
    if (tokens.length > 0 && ch.tokenIndex >= tokens.length) {
      ch.tokenIndex = tokens.length - 1;
    }
  });

  return { tokens, lines, chapters, sentenceLines, speakers };
}

/**
 * 한국어 단일 음절 및 고빈도 조사/단어/구어체 추임새 (문맥 앵커 추출 및 단독 원거리 점프 방지용)
 */
const KOREAN_STOPWORDS = new Set([
  '네', '예', '그', '이', '저', '수', '것', '등', '및', '또', '더', '잘', '못', '안', '다', '참', '좀',
  '를', '을', '에', '와', '과', '도', '로', '으로', '하고', '에서', '에게', '한테',
  '어', '음', '아', '자', '뭐', '막', '이제', '사실', '약간', '그냥', '진짜', '되게', '정말', '일단',
  '그래서', '그런데', '근데', '그리고', '하지만', '그러면', '그럼', '저기'
]);

export function isSkippableToken(token: WordToken | undefined): boolean {
  return Boolean(token && (token.isParenthetical || token.isNonSpoken));
}

function isTokenMatch(token: WordToken | undefined, spokenWord: string): boolean {
  if (!token || !spokenWord) return false;
  if (
    token.cleanWord &&
    (token.cleanWord === spokenWord ||
      isKoreanWordSimilar(token.cleanWord, spokenWord) ||
      isLoanwordEquivalent(token.cleanWord, spokenWord))
  ) {
    return true;
  }
  if (token.phoneticWords) {
    for (let i = 0; i < token.phoneticWords.length; i++) {
      const pv = token.phoneticWords[i];
      if (pv === spokenWord || isKoreanWordSimilar(pv, spokenWord) || isLoanwordEquivalent(pv, spokenWord)) {
        return true;
      }
    }
  }
  if (token.altCleanWord) {
    if (
      token.altCleanWord === spokenWord ||
      isKoreanWordSimilar(token.altCleanWord, spokenWord) ||
      isLoanwordEquivalent(token.altCleanWord, spokenWord)
    ) {
      return true;
    }
    // 영어 병기 또는 복합어 (예: "anne carson" 안에 "carson" 또는 "anne"이 포함된 경우)
    if (
      token.altCleanWord
        .split(/\s+/)
        .some((w) => w === spokenWord || isKoreanWordSimilar(w, spokenWord) || isLoanwordEquivalent(w, spokenWord))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * 현재 문장(Zone 1) 내부 전용 유연 발음 정규화:
 * 예사소리/된소리(ㅅ/ㅆ, ㄱ/ㄲ, ㄷ/ㄸ, ㅂ/ㅃ, ㅈ/ㅉ)와 혼동 모음(ㅐ/ㅔ, ㅚ/ㅙ/ㅞ)을 통합해
 * "엠씨훈" <-> "엠시훈", "임시훈" <-> "엠씨훈", "프롬프터" <-> "프롬프트"처럼 비슷하게 인식된 발화에도 멈추지 않고 따라갑니다.
 */
function normalizeKoreanLoosePhonetic(str: string): string {
  if (!str) return '';
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      let cho = Math.floor(idx / 588);
      let jung = Math.floor((idx % 588) / 28);
      const jong = idx % 28;
      // 된소리 -> 예사소리 (ㄲ->ㄱ, ㄸ->ㄷ, ㅃ->ㅂ, ㅆ->ㅅ, ㅉ->ㅈ)
      if (cho === 1) cho = 0;
      else if (cho === 4) cho = 3;
      else if (cho === 8) cho = 7;
      else if (cho === 10) cho = 9;
      else if (cho === 13) cho = 12;
      // 혼동 모음 통합 (애->에, 얘->예, ㅙ/ㅚ->ㅞ)
      if (jung === 1) jung = 5;
      else if (jung === 3) jung = 7;
      else if (jung === 10 || jung === 11) jung = 15;
      out += String.fromCharCode(0xac00 + (cho * 21 + jung) * 28 + jong);
    } else {
      out += str[i];
    }
  }
  return out;
}

function getKoreanChoseong(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return -1;
  return Math.floor((code - 0xac00) / 588);
}

/**
 * 현재 문장(Zone 1) 근거리 전용 유연 발음 매칭:
 * 문장 밖(Zone 2/3/4)에서는 절대 쓰지 않으며, 현재 읽고 있는 문장 안에서 STT가 1음절 정도 다르게 인식해도
 * 스크롤이 멈추지 않도록 부드럽게 통과시켜 줍니다.
 */
export function isSoftCurrentSentenceWordMatch(scriptWord: string, spokenWord: string): boolean {
  if (!scriptWord || !spokenWord) return false;
  if (isKoreanWordSimilar(scriptWord, spokenWord)) return true;

  const a = normalizeKoreanLoosePhonetic(scriptWord.replace(/^콘/, '컨'));
  const b = normalizeKoreanLoosePhonetic(spokenWord.replace(/^콘/, '컨'));
  if (a === b) return true;

  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen < 2 || maxLen - minLen > 2) return false;

  // 3글자 이상 동일 길이: 최대 1음절만 다른 경우 ("엠씨훈" <-> "임시훈", "프롬프터" <-> "프롬프트", "병법서" <-> "정법서")
  // (단, 첫 글자가 다를 때는 "~합니다/~습니다" 같은 일반 어미 2글자만 겹치는 오매칭은 제외)
  if (a.length === b.length && a.length >= 3) {
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) diff++;
    }
    if (diff <= 1) {
      const c0a = getKoreanChoseong(a[0]);
      const c0b = getKoreanChoseong(b[0]);
      if ((c0a !== -1 && c0a === c0b) || !KOREAN_ENDINGS_2CHAR.has(a.slice(-2))) {
        return true;
      }
    }
    // 4글자 이상 연음 경계 1자모 차이 ("정무늬로" ㅈㅓㅇㅁㅜㄴㅣㄹㅗ <-> "정문으로" ㅈㅓㅇㅁㅜㄴㅡㄹㅗ)
    if (a.length >= 4) {
      const pkA = toKoreanPronunciationKey(a);
      const pkB = toKoreanPronunciationKey(b);
      if (pkA.length === pkB.length && pkA.length >= 7) {
        let jamoDiff = 0;
        for (let i = 0; i < pkA.length; i++) {
          if (pkA[i] !== pkB[i]) {
            jamoDiff++;
            if (jamoDiff > 1) break;
          }
        }
        if (jamoDiff <= 1) return true;
      }
    }
  }

  // 3글자 이상 길이 1~2 차이: 앞 2음절이 동일하고 어간이 겹치는 활용형/오인식 ("함께하는" <-> "함께한", "진행하겠습니다" <-> "진행할게요")
  if (minLen >= 3 && a.slice(0, 2) === b.slice(0, 2)) {
    return true;
  }

  // 2글자 고유명사/단어에서 두 글자 초성이 모두 같고 최소 1음절이 일치하는 경우 ("엠시" <-> "엠씨", "훈님" <-> "훈임")
  if (a.length === 2 && b.length === 2) {
    const c0a = getKoreanChoseong(a[0]);
    const c0b = getKoreanChoseong(b[0]);
    const c1a = getKoreanChoseong(a[1]);
    const c1b = getKoreanChoseong(b[1]);
    if (c0a !== -1 && c0a === c0b && c1a !== -1 && c1a === c1b && (a[0] === b[0] || a[1] === b[1])) {
      return true;
    }
  }

  return false;
}

function isSoftTokenMatch(token: WordToken | undefined, spokenWord: string): boolean {
  if (!token || !spokenWord) return false;
  if (isTokenMatch(token, spokenWord)) return true;
  if (token.cleanWord && isSoftCurrentSentenceWordMatch(token.cleanWord, spokenWord)) {
    return true;
  }
  if (token.phoneticWords) {
    for (let i = 0; i < token.phoneticWords.length; i++) {
      if (isSoftCurrentSentenceWordMatch(token.phoneticWords[i], spokenWord)) {
        return true;
      }
    }
  }
  return false;
}

function isStrictTokenMatch(token: WordToken | undefined, spokenWord: string): boolean {
  if (!token || !spokenWord) return false;
  if (token.cleanWord && isStrictCrossSentenceWordMatch(token.cleanWord, spokenWord)) {
    return true;
  }
  if (token.phoneticWords) {
    for (let i = 0; i < token.phoneticWords.length; i++) {
      if (isStrictCrossSentenceWordMatch(token.phoneticWords[i], spokenWord)) {
        return true;
      }
    }
  }
  if (token.altCleanWord) {
    if (isStrictCrossSentenceWordMatch(token.altCleanWord, spokenWord)) {
      return true;
    }
    if (token.altCleanWord.split(/\s+/).some((w) => isStrictCrossSentenceWordMatch(w, spokenWord))) {
      return true;
    }
  }
  return false;
}

function getNextSpokenIndex(tokens: WordToken[], fromIndex: number): number {
  let idx = fromIndex;
  while (idx < tokens.length && isSkippableToken(tokens[idx])) {
    idx++;
  }
  return idx;
}

/**
 * 공백을 무시한 연속 한국어 음절 스트림 매칭:
 * - "할 수 있습니다" <-> "할수있습니다", "AI 시대" <-> "에이아이시대", "2026년 변화" <-> "이천이십육년변화"
 *   처럼 띄어쓰기/숫자/영문약어 표기가 달라도 정확한 토큰 위치를 찾아냅니다.
 * - minTokens: 반드시 최소 N개의 서로 다른 토큰에 걸쳐 일치해야 인정 (예: "팀장님께서" 1단어 5글자로
 *   다음 문장/단락으로 조기 점프하는 버그를 원천 차단!)
 */
function findSpacelessSyllableMatch(
  spokenWords: string[],
  tokens: WordToken[],
  rangeStart: number,
  rangeEnd: number,
  minChars: number,
  minTokens: number = 1,
  allowOneTypo: boolean = false
): number | null {
  if (rangeStart > rangeEnd || spokenWords.length === 0) return null;

  const spokenJoined = normalizeKoreanPhonetic(spokenWords.join(''));
  if (spokenJoined.length < minChars) return null;

  // 대본 구간 [rangeStart..rangeEnd]의 비스킵 토큰을 공백 없는 정규화 음절 스트림으로 직렬화
  let scriptStream = '';
  const charToTokenIdx: number[] = [];
  const isTokenStart: boolean[] = [];

  for (let i = rangeStart; i <= rangeEnd; i++) {
    const tok = tokens[i];
    if (!tok || isSkippableToken(tok)) continue;
    // 숫자/영문 약어 포함 토큰은 한글 발음 우선 사용 (예: "mc훈" -> "엠씨훈", "AI" -> "에이아이", "김pd" -> "김피디")
    const primary =
      tok.phoneticWords && tok.phoneticWords.length > 0 && /[\da-z]/.test(tok.cleanWord)
        ? tok.phoneticWords[0]
        : tok.cleanWord;
    if (!primary) continue;
    const norm = normalizeKoreanPhonetic(primary);
    for (let c = 0; c < norm.length; c++) {
      scriptStream += norm[c];
      charToTokenIdx.push(i);
      isTokenStart.push(c === 0);
    }
  }

  if (scriptStream.length < minChars) return null;

  const countDistinctTokens = (startCharPos: number, endCharPos: number): number => {
    let count = 0;
    let lastTok = -1;
    for (let p = startCharPos; p <= endCharPos; p++) {
      const t = charToTokenIdx[p];
      if (t !== lastTok) {
        count++;
        lastTok = t;
      }
    }
    return count;
  };

  // 1) 최신 발화 끝부분 기준 가장 긴 정확 음절 일치 우선 탐색
  // ★ 핵심: 반드시 토큰의 첫 음절 경계(isTokenStart[pos] === true)에서 시작하는 일치만 인정!
  //   (예: "정문으[로 인사드리고]"가 5어절 뒤 "빵무늬[로 인사드리고]"의 중간 '로'부터 걸쳐 오점프하는 버그 원천 차단!)
  const maxProbeLen = Math.min(spokenJoined.length, 18);
  for (let len = maxProbeLen; len >= minChars; len--) {
    const probe = spokenJoined.slice(spokenJoined.length - len);
    let searchFrom = 0;
    while (searchFrom <= scriptStream.length - len) {
      const pos = scriptStream.indexOf(probe, searchFrom);
      if (pos === -1) break;
      const endCharPos = pos + len - 1;
      if (isTokenStart[pos] && countDistinctTokens(pos, endCharPos) >= minTokens) {
        return charToTokenIdx[endCharPos];
      }
      searchFrom = pos + 1;
    }
  }

  // 2) 끝부분 1~2음절에 조사/어미 차이가 있을 수 있으므로 1~2음절 앞 슬라이딩 프로브도 확인 (토큰 시작 경계 필수!)
  if (spokenJoined.length >= minChars + 2) {
    for (let shift = 1; shift <= 2; shift++) {
      const probeLen = Math.min(spokenJoined.length - shift, 14);
      if (probeLen < minChars) break;
      const probe = spokenJoined.slice(spokenJoined.length - shift - probeLen, spokenJoined.length - shift);
      let searchFrom = 0;
      while (searchFrom <= scriptStream.length - probeLen) {
        const pos = scriptStream.indexOf(probe, searchFrom);
        if (pos === -1) break;
        const endCharPos = pos + probeLen - 1;
        if (isTokenStart[pos] && countDistinctTokens(pos, endCharPos) >= minTokens) {
          return charToTokenIdx[endCharPos];
        }
        searchFrom = pos + 1;
      }
    }
  }

  // 3) 장문 재동기화 시 9음절 이상 구절에서 중간 1~2글자 오인식 보정 (앞 4음절 + 뒤 4음절 순서 앵커)
  if (allowOneTypo && spokenJoined.length >= 9) {
    const tail = spokenJoined.slice(-14);
    const headAnchor = tail.slice(0, 4);
    const tailAnchor = tail.slice(-4);
    let searchFrom = 0;
    while (searchFrom < scriptStream.length) {
      const hPos = scriptStream.indexOf(headAnchor, searchFrom);
      if (hPos === -1) break;
      if (isTokenStart[hPos]) {
        const expectedSpan = tail.length - 4;
        const windowStart = hPos + Math.max(4, expectedSpan - 2);
        const windowEnd = Math.min(scriptStream.length, hPos + expectedSpan + 6);
        const sub = scriptStream.slice(windowStart, windowEnd);
        const tRel = sub.indexOf(tailAnchor);
        if (tRel !== -1) {
          const endCharPos = Math.min(windowStart + tRel + 3, charToTokenIdx.length - 1);
          if (countDistinctTokens(hPos, endCharPos) >= minTokens) {
            return charToTokenIdx[endCharPos];
          }
        }
      }
      searchFrom = hPos + 1;
    }
  }

  return null;
}

/**
 * 음성 인식된 텍스트와 대본 토큰을 스마트하게 매칭합니다.
 *
 * [핵심 원칙: 엄격한 현재 문장 완독 보호 + 비발화 삽입글 스킵 + 장문 자동 재동기화]
 * 1. 현재 문장 완독 보호(Premature Jump Shield):
 *    - 현재 문장에서 이미 읽은 단어(예: "팀장")가 STT 버퍼에 남아 있어도 다음 문장이나 문장 끝의
 *      동일 단어("팀장")로 절대 조기 점프하지 않습니다.
 *    - 한 문장 내 단일 단어 매칭은 최대 +4 발화 어절 이내(최신 2어절 기준)로 제한해 문장 중간 건너뛰기를 차단합니다.
 * 2. Zone 2 (바로 다음 발화 문장):
 *    - 현재 문장에 아직 3어절 이상 남아 있을 때는 다음 문장으로 넘어가려면 반드시 3어절 연속 일치
 *      또는 현재 문장에 없는 새로운 2어절(최신 2어절 기준) 일치가 필요합니다.
 *    - 공백 무시 음절 매칭은 반드시 2개 이상 서로 다른 토큰에 걸쳐 일치해야 인정합니다.
 * 3. Zone 3 (확장 전방 탐색 +120어절) & Zone 4 (긴 대본 광역 재동기화):
 *    - 3어절 연속 일치 또는 3토큰 이상 걸친 8~10음절 공백 무시 앵커만 허용하여 오점프를 원천 차단합니다.
 */
export function findMatchingTokenIndex(
  spokenPhrase: string,
  tokens: WordToken[],
  currentIndex: number,
  missedStreak: number = 0
): number | null {
  if (!spokenPhrase || tokens.length === 0) return null;

  const spokenWords = spokenPhrase
    .split(/\s+/)
    .map(cleanWord)
    .filter((w) => w.length > 0);

  if (spokenWords.length === 0) return null;

  // 1. 현재 유효 시작 위치 계산 (괄호 지문 및 인트로/바디/인써트 비발화 토큰 자동 스킵!)
  const clampedCurrent = Math.max(0, Math.min(tokens.length - 1, currentIndex));
  const startIdx = isSkippableToken(tokens[clampedCurrent])
    ? getNextSpokenIndex(tokens, clampedCurrent)
    : clampedCurrent;

  if (startIdx >= tokens.length) return null;

  // 2. 현재 문장의 시작~끝 및 다음 실제 발화 문장의 인덱스 경계 계산
  const currentSentenceIdx = tokens[startIdx].sentenceIndex;
  let currentSentenceStart = startIdx;
  while (
    currentSentenceStart > 0 &&
    tokens[currentSentenceStart - 1].sentenceIndex === currentSentenceIdx
  ) {
    currentSentenceStart--;
  }

  let currentSentenceEnd = startIdx;
  while (
    currentSentenceEnd + 1 < tokens.length &&
    tokens[currentSentenceEnd + 1].sentenceIndex === currentSentenceIdx
  ) {
    currentSentenceEnd++;
  }

  const zone1End = currentSentenceEnd;

  // 현재 문장에서 아직 읽지 않고 남아 있는 발화 어절 수 계산
  let lastSpokenInCurrentSentence = currentSentenceEnd;
  while (
    lastSpokenInCurrentSentence > startIdx &&
    isSkippableToken(tokens[lastSpokenInCurrentSentence])
  ) {
    lastSpokenInCurrentSentence--;
  }
  let remainingSpokenInCurrent = 0;
  for (let i = startIdx + 1; i <= lastSpokenInCurrentSentence; i++) {
    if (!isSkippableToken(tokens[i])) remainingSpokenInCurrent++;
  }

  // 헬퍼: 해당 발화 단어가 현재 문장의 이미 읽은 구간(currentSentenceStart..startIdx)에 등장했는지 확인
  // (예: 현재 문장 앞쪽의 "김 팀장"이 버퍼에 남아 다음 문장의 "김 팀장"으로 오점프하는 현상 차단 — 1글자 성씨 포함)
  const isWordInCurrentAlreadyRead = (word: string): boolean => {
    if (!word) return false;
    for (let i = currentSentenceStart; i <= startIdx; i++) {
      if (isSkippableToken(tokens[i])) continue;
      if (word.length === 1) {
        if (tokens[i].cleanWord === word) return true;
      } else if (isTokenMatch(tokens[i], word)) {
        return true;
      }
    }
    return false;
  };

  // 다음 실제 발화 문장(Zone 2)의 경계 계산 (괄호 지문 및 인트로/바디/인써트/자막 줄은 모두 건너뜀!)
  // ★ 짧은 1~2어절 인사/감탄 문장(예: "반갑습니다.")이 바로 아래에 있는 경우,
  //    화자가 한 호흡에 "안녕하세요 반갑습니다 웹소설 작가..."로 이어 말할 때도 막히지 않도록
  //    현재 문장이 끝난 상태(remainingSpokenInCurrent === 0)에서는 짧은 브릿지 문장 다음 문장 앞부분까지 Zone 2에 포함합니다!
  let nextSentenceStart = -1;
  let nextSentenceEnd = -1;
  let nextSentenceIdx = -1;
  let nextSentenceSpokenCount = 0;
  for (let i = currentSentenceEnd + 1; i < tokens.length; i++) {
    if (tokens[i].sentenceIndex > currentSentenceIdx) {
      if (nextSentenceIdx === -1) {
        if (isSkippableToken(tokens[i])) continue;
        nextSentenceIdx = tokens[i].sentenceIndex;
        nextSentenceStart = i;
        nextSentenceEnd = i;
        nextSentenceSpokenCount = 1;
      } else if (tokens[i].sentenceIndex === nextSentenceIdx) {
        nextSentenceEnd = i;
        if (!isSkippableToken(tokens[i])) nextSentenceSpokenCount++;
      } else {
        break;
      }
    }
  }

  // 짧은 1~2어절 브릿지 문장(예: "반갑습니다.") 확장: 바로 다음 문장 앞부분까지 Zone 2 범위에 자연스럽게 연결
  if (remainingSpokenInCurrent === 0 && nextSentenceStart !== -1 && nextSentenceSpokenCount <= 2) {
    let bridgeSentIdx = -1;
    let bridgeSpokenAdded = 0;
    for (let i = nextSentenceEnd + 1; i < tokens.length; i++) {
      if (tokens[i].sentenceIndex > nextSentenceIdx) {
        if (bridgeSentIdx === -1) {
          if (isSkippableToken(tokens[i])) continue;
          bridgeSentIdx = tokens[i].sentenceIndex;
          nextSentenceEnd = i;
          bridgeSpokenAdded = 1;
        } else if (tokens[i].sentenceIndex === bridgeSentIdx) {
          nextSentenceEnd = i;
          if (!isSkippableToken(tokens[i])) {
            bridgeSpokenAdded++;
            if (bridgeSpokenAdded >= 5) break;
          }
        } else {
          break;
        }
      }
    }
  }

  // =========================================================================
  // [1단계: Zone 1 - 현재 읽고 있는 문장 절대 최우선 매칭]
  // ★ 현재 문장에 아직 읽지 않은 어절이 남아 있을 때만(remainingSpokenInCurrent > 0) 실행합니다!
  //   (1어절 문장 "안녕하세요!"처럼 이미 끝난 문장에서는 Zone 1이 0번을 다시 반환해 Zone 2를 막는 버그를 원천 차단!)
  // =========================================================================
  if (remainingSpokenInCurrent > 0) {
    globalAudioState.lastMatchZone = 'Z1';

  // 1-A) Zone 1 내 3어절 연속 일치 (최신 끝부분부터 탐색하되, 가장 가까운 앞쪽 토큰 우선)
  if (spokenWords.length >= 3) {
    for (let s = spokenWords.length - 3; s >= Math.max(0, spokenWords.length - 8); s--) {
      const w1 = spokenWords[s];
      const w2 = spokenWords[s + 1];
      const w3 = spokenWords[s + 2];
      if (w1.length < 2 && w2.length < 2) continue;

      for (let i = startIdx; i <= zone1End - 2; i++) {
        if (isSkippableToken(tokens[i])) continue;
        if (isTokenMatch(tokens[i], w1)) {
          let j = getNextSpokenIndex(tokens, i + 1);
          if (i + 1 < tokens.length && tokens[i + 1].isParenthetical && isTokenMatch(tokens[i + 1], w2)) {
            j = i + 1;
          }
          if (j <= zone1End && isTokenMatch(tokens[j], w2)) {
            let k = getNextSpokenIndex(tokens, j + 1);
            if (j + 1 < tokens.length && tokens[j + 1].isParenthetical && isTokenMatch(tokens[j + 1], w3)) {
              k = j + 1;
            }
            if (k <= zone1End && isTokenMatch(tokens[k], w3)) {
              return k;
            }
          }
        }
      }
    }
  }

  // 1-B) Zone 1 내 2어절 연속 일치 (최신 6어절 범위 내, 한국어 띄어쓰기 결합 포함)
  if (spokenWords.length >= 2) {
    for (let s = spokenWords.length - 2; s >= Math.max(0, spokenWords.length - 6); s--) {
      const w1 = spokenWords[s];
      const w2 = spokenWords[s + 1];
      if (w1.length < 2 && w2.length < 2) continue;

      for (let i = startIdx; i <= zone1End - 1; i++) {
        if (isSkippableToken(tokens[i])) continue;
        let j = getNextSpokenIndex(tokens, i + 1);
        if (i + 1 < tokens.length && tokens[i + 1].isParenthetical && isTokenMatch(tokens[i + 1], w2)) {
          j = i + 1;
        }

        if (isTokenMatch(tokens[i], w1) && j <= zone1End && isTokenMatch(tokens[j], w2)) {
          return j;
        }

        if (j <= zone1End) {
          const combinedW1 = tokens[i].cleanWord + tokens[j].cleanWord;
          if (combinedW1 === w1 || isKoreanWordSimilar(combinedW1, w1)) {
            const k = getNextSpokenIndex(tokens, j + 1);
            if (k <= zone1End && isTokenMatch(tokens[k], w2)) {
              return k;
            }
          }
        }
      }
    }
  }

  // 1-C) Zone 1 근거리 공백 무시 음절 일치 (전방 +6 발화 어절 이내; 영문+한글 'mc훈' <-> '엠씨 훈' 단일 토큰 결합도 허용)
  let zone1SyllableEnd = startIdx;
  let zone1SyllableSteps = 0;
  for (let i = startIdx; i <= zone1End; i++) {
    zone1SyllableEnd = i;
    if (i > startIdx && !isSkippableToken(tokens[i])) {
      zone1SyllableSteps++;
      if (zone1SyllableSteps >= 6) break;
    }
  }
  const zone1MultiTokSyllable = findSpacelessSyllableMatch(
    spokenWords.slice(-3),
    tokens,
    startIdx,
    zone1SyllableEnd,
    4,
    2,
    false
  );
  if (zone1MultiTokSyllable !== null) {
    return zone1MultiTokSyllable;
  }

  // 1-D) Zone 1 내 단일 단어 근거리 일치
  // 평소에는 전방 +4 발화 어절, 직전 어절 오인식으로 미매칭 발생 시(missedStreak >= 1) 현재 문장 내 +8 발화 어절까지 자동 확장하여 멈춤 방지!
  const localLookaheadBudget = missedStreak >= 1 ? 8 : 4;
  let localWindowEnd = startIdx;
  let localSpokenSteps = 0;
  for (let i = startIdx; i <= zone1End; i++) {
    localWindowEnd = i;
    if (i > startIdx && !isSkippableToken(tokens[i])) {
      localSpokenSteps++;
      if (localSpokenSteps >= localLookaheadBudget) break;
    }
  }

  // 1-C2) 근거리 단일 토큰 공백 무시 일치 ("mc훈" <-> "엠씨 훈", "함께하는" <-> "함께 하는")
  const zone1SingleTokSyllable = findSpacelessSyllableMatch(
    spokenWords.slice(-2),
    tokens,
    startIdx,
    localWindowEnd,
    3,
    1,
    false
  );
  if (zone1SingleTokSyllable !== null) {
    return zone1SingleTokSyllable;
  }

  // 1-C3) 다음 문장 2어절 문맥 우선 구제 (Zone 1 단일어 트랩 방지!):
  // 현재 문장(Zone 1)에서 2어절/3어절 연속 일치가 없는데, 방금 말한 최신 2어절이 바로 다음 문장(Zone 2)에서
  // 2어절 연속으로 정확히 일치한다면(예: s21 "전문가" 단일어 트랩 대신 s22 "전쟁사 전문가인" 2어절 문맥 일치),
  // 약한 단일어에 갇히지 않고 다음 문장의 정확한 2어절 위치로 즉시 전진합니다!
  if (nextSentenceStart !== -1 && nextSentenceEnd > nextSentenceStart && spokenWords.length >= 2) {
    const wPrev = spokenWords[spokenWords.length - 2];
    const wCurr = spokenWords[spokenWords.length - 1];
    if (
      wPrev.length >= 2 &&
      wCurr.length >= 2 &&
      !KOREAN_STOPWORDS.has(wPrev) &&
      !isWordInCurrentAlreadyRead(wPrev)
    ) {
      for (let i = nextSentenceStart; i <= nextSentenceEnd - 1; i++) {
        if (isSkippableToken(tokens[i])) continue;
        if (!isStrictTokenMatch(tokens[i], wPrev)) continue;
        const j = getNextSpokenIndex(tokens, i + 1);
        if (j <= nextSentenceEnd && isStrictTokenMatch(tokens[j], wCurr)) {
          globalAudioState.lastMatchZone = 'Z2-PHRASE';
          return j;
        }
      }
    }
  }

  const latestTwoSpoken = spokenWords.slice(-2);
  for (let s = latestTwoSpoken.length - 1; s >= 0; s--) {
    const spWord = latestTwoSpoken[s];
    if (spWord.length < 2) continue;
    const isStopword = KOREAN_STOPWORDS.has(spWord);
    if (s === 0 && latestTwoSpoken.length === 2 && isWordInCurrentAlreadyRead(spWord)) {
      continue;
    }

    for (let i = startIdx; i <= localWindowEnd; i++) {
      if (isSkippableToken(tokens[i])) continue;
      if (isStopword && i - startIdx > 1) break;
      if (isTokenMatch(tokens[i], spWord)) {
        return i;
      }
    }
  }

  // 1-E) Zone 1 근거리 띄어쓰기 양방향 결합:
  //   (1) 대본 2토큰 결합 <-> 발화 1어절 ("MC" + "훈" <-> "엠씨훈", "인공" + "지능" <-> "인공지능")
  //   (2) 발화 2어절 결합 <-> 대본 1토큰 ("엠씨" + "훈" <-> "mc훈", "함께" + "하는" <-> "함께하는")
  for (let s = latestTwoSpoken.length - 1; s >= 0; s--) {
    const spWord = latestTwoSpoken[s];
    if (spWord.length < 3) continue;

    for (let i = startIdx; i <= localWindowEnd - 1; i++) {
      if (isSkippableToken(tokens[i])) continue;
      const j = getNextSpokenIndex(tokens, i + 1);
      if (j <= localWindowEnd) {
        const p1 = tokens[i].phoneticWords?.[0] || tokens[i].cleanWord;
        const p2 = tokens[j].phoneticWords?.[0] || tokens[j].cleanWord;
        const combinedRaw = tokens[i].cleanWord + tokens[j].cleanWord;
        const combinedPhon = p1 + p2;
        if (
          combinedRaw === spWord ||
          isKoreanWordSimilar(combinedRaw, spWord) ||
          combinedPhon === spWord ||
          isKoreanWordSimilar(combinedPhon, spWord)
        ) {
          return j;
        }
      }
    }
  }

  if (spokenWords.length >= 2) {
    const joinedLastTwo = spokenWords[spokenWords.length - 2] + spokenWords[spokenWords.length - 1];
    if (joinedLastTwo.length >= 3) {
      for (let i = startIdx; i <= localWindowEnd; i++) {
        if (isSkippableToken(tokens[i])) continue;
        if (isSoftTokenMatch(tokens[i], joinedLastTwo)) {
          return i;
        }
      }
    }
  }

  // 1-F) Zone 1 근거리 유연 발음 매칭 (현재 문장 안에서 1음절 오인식·된소리·외래어·비슷한 발음도 멈추지 않고 전진)
  for (let s = latestTwoSpoken.length - 1; s >= 0; s--) {
    const spWord = latestTwoSpoken[s];
    if (spWord.length < 2 || KOREAN_STOPWORDS.has(spWord)) continue;
    if (s === 0 && latestTwoSpoken.length === 2 && isWordInCurrentAlreadyRead(spWord)) {
      continue;
    }

    for (let i = startIdx; i <= localWindowEnd; i++) {
      if (isSkippableToken(tokens[i])) continue;
      if (isSoftTokenMatch(tokens[i], spWord)) {
        return i;
      }
    }
  }

  // 1-G) Zone 1 비연속 문맥 앵커 매칭 (발표자가 중간에 추임새·의역·외래어 변형을 넣어 어절이 떨어져 있어도
  //      현재 문장 내 핵심 내용어 2개 이상이 순서대로 문맥 일치하면 자연스럽게 해당 위치까지 전진!)
  const recentContentForZone1 = spokenWords
    .slice(-8)
    .filter((w) => w.length >= 2 && !KOREAN_STOPWORDS.has(w));
  if (recentContentForZone1.length >= 2) {
    let matchedCount = 0;
    let searchCursor = startIdx;
    let lastMatchedTok = -1;
    for (let s = 0; s < recentContentForZone1.length; s++) {
      const w = recentContentForZone1[s];
      for (let i = searchCursor; i <= zone1End; i++) {
        if (isSkippableToken(tokens[i])) continue;
        if (isSoftTokenMatch(tokens[i], w)) {
          matchedCount++;
          lastMatchedTok = i;
          searchCursor = i + 1;
          break;
        }
      }
    }
    if (matchedCount >= 2 && lastMatchedTok > startIdx) {
      return lastMatchedTok;
    }
  }
  } // end if (remainingSpokenInCurrent > 0)

  // =========================================================================
  // [현재 문장 잔여 보호 쉴드 (Already-Read Hold Shield)]
  // 현재 문장이 아직 끝나지 않았고(remainingSpokenInCurrent > 0),
  // 방금 말한 최신 유효 단어가 현재 문장 이미 읽은 앞부분과 겹치면 절대 아래 문장으로 내려가지 않고 대기!
  // =========================================================================
  const newestSpokenWord = spokenWords[spokenWords.length - 1];
  let newestContentWord = newestSpokenWord;
  for (let s = spokenWords.length - 1; s >= Math.max(0, spokenWords.length - 2); s--) {
    if (spokenWords[s].length >= 2) {
      newestContentWord = spokenWords[s];
      break;
    }
  }
  const isStaleCurrentSentenceWord =
    remainingSpokenInCurrent > 0 && isWordInCurrentAlreadyRead(newestContentWord);

  if (isStaleCurrentSentenceWord && missedStreak < 3) {
    return null;
  }

  // =========================================================================
  // [2단계: Zone 2 - 바로 다음 실제 발화 문장(Next Spoken Sentence) 진입 게이트]
  // ★ 엄격 규칙:
  //   1) 문장 간 점프는 어미 유사 추측이 없는 isStrictTokenMatch만 사용합니다!
  //   2) 다음 문장 뒷부분으로 바로 착지해 다다음 문장까지 연쇄 스크롤되는 것을 막기 위해
  //      기본 진입 범위를 다음 문장의 '앞부분 5 발화 어절(nextSentenceHeadEnd)'로 제한합니다!
  //   3) 현재 문장에 아직 3어절 이상 남아 있을 때는(remainingSpokenInCurrent >= 3),
  //      최소 2회 이상 미매칭(missedStreak >= 2) + 다음 문장 엄격 3어절 연속 일치가 아니면 절대 넘어가지 않습니다!
  // =========================================================================
  if (nextSentenceStart !== -1 && nextSentenceEnd >= nextSentenceStart) {
    globalAudioState.lastMatchZone = 'Z2';
    let nextSentenceHeadEnd = nextSentenceStart;
    let nextSentenceHeadEnd6 = nextSentenceStart;
    let lastSpokenInNextSentence = nextSentenceStart;
    let totalSpokenInNext = 0;
    for (let i = nextSentenceStart; i <= nextSentenceEnd; i++) {
      if (!isSkippableToken(tokens[i])) {
        totalSpokenInNext++;
        lastSpokenInNextSentence = i;
        if (totalSpokenInNext <= 5) nextSentenceHeadEnd = i;
        if (totalSpokenInNext <= 6) nextSentenceHeadEnd6 = i;
      } else {
        if (totalSpokenInNext < 5) nextSentenceHeadEnd = i;
        if (totalSpokenInNext < 6) nextSentenceHeadEnd6 = i;
      }
    }

    // 2-A) 바로 아래 발화 문장에서 최신 3어절 엄격 연속 일치
    // - 현재 문장이 아직 끝나지 않았을 때(remainingSpokenInCurrent > 0)는 다음 문장 앞부분(첫 6어절, 마지막 어절 제외)만 허용하여
    //   다다음 문장이 연쇄 스크롤되는 현상을 원천 차단합니다.
    // - 현재 문장을 마지막 어절까지 이미 다 읽었을 때(remainingSpokenInCurrent === 0)는 다음 문장 전체 매칭을 허용합니다.
    const allowZone2ThreeWord = remainingSpokenInCurrent <= 2 || missedStreak >= 2;
    if (allowZone2ThreeWord && spokenWords.length >= 3) {
      const searchLimit =
        remainingSpokenInCurrent === 0
          ? nextSentenceEnd
          : totalSpokenInNext >= 5
          ? Math.min(nextSentenceHeadEnd6, Math.max(nextSentenceStart, lastSpokenInNextSentence - 1))
          : nextSentenceHeadEnd6;
      const windowFloor = remainingSpokenInCurrent === 0 ? Math.max(0, spokenWords.length - 7) : spokenWords.length - 3;

      for (let s = spokenWords.length - 3; s >= windowFloor; s--) {
        const w1 = spokenWords[s];
        const w2 = spokenWords[s + 1];
        const w3 = spokenWords[s + 2];
        const contentCount =
          (w1.length >= 2 && !KOREAN_STOPWORDS.has(w1) ? 1 : 0) +
          (w2.length >= 2 && !KOREAN_STOPWORDS.has(w2) ? 1 : 0) +
          (w3.length >= 2 && !KOREAN_STOPWORDS.has(w3) ? 1 : 0);
        const allAlreadyInCurrent =
          remainingSpokenInCurrent > 0 &&
          isWordInCurrentAlreadyRead(w1) &&
          isWordInCurrentAlreadyRead(w2) &&
          isWordInCurrentAlreadyRead(w3);

        if (contentCount >= 2 && !allAlreadyInCurrent) {
          for (let i = nextSentenceStart; i <= searchLimit - 2; i++) {
            if (isSkippableToken(tokens[i])) continue;
            if (isStrictTokenMatch(tokens[i], w1)) {
              const j = getNextSpokenIndex(tokens, i + 1);
              if (j <= searchLimit && isStrictTokenMatch(tokens[j], w2)) {
                const k = getNextSpokenIndex(tokens, j + 1);
                if (k <= searchLimit && isStrictTokenMatch(tokens[k], w3)) {
                  return k;
                }
              }
            }
          }
        }
      }
    }

    // 2-B, 2-C, 2-D: 현재 문장이 거의 끝났거나(남은 어절 2개 이하) 직전 문장 끝이 오인식되어 2회 이상 미매칭(missedStreak >= 2)일 때
    // 바로 다음 문장의 앞부분(첫 5 발화 어절)으로 안전하게 진입 허용 (2~3문장 원거리 점프는 여전히 완전 차단!)
    if (remainingSpokenInCurrent <= 2 || missedStreak >= 2) {
      // 2-B) 다음 문장 앞부분(첫 5 발화 어절 이내)에서 최신 2어절 엄격 연속 일치
      if (spokenWords.length >= 2) {
        const w1 = spokenWords[spokenWords.length - 2];
        const w2 = spokenWords[spokenWords.length - 1];
        const bothAlreadyInCurrent =
          remainingSpokenInCurrent > 0 &&
          isWordInCurrentAlreadyRead(w1) &&
          isWordInCurrentAlreadyRead(w2);

        if (
          !bothAlreadyInCurrent &&
          w1.length >= 2 &&
          w2.length >= 2 &&
          !(KOREAN_STOPWORDS.has(w1) && KOREAN_STOPWORDS.has(w2))
        ) {
          for (let i = nextSentenceStart; i <= nextSentenceHeadEnd - 1; i++) {
            if (isSkippableToken(tokens[i])) continue;
            const j = getNextSpokenIndex(tokens, i + 1);
            if (isStrictTokenMatch(tokens[i], w1) && j <= nextSentenceHeadEnd && isStrictTokenMatch(tokens[j], w2)) {
              return j;
            }
            if (j <= nextSentenceHeadEnd) {
              const p1 = tokens[i].phoneticWords?.[0] || tokens[i].cleanWord;
              const p2 = tokens[j].phoneticWords?.[0] || tokens[j].cleanWord;
              const combinedW1 = tokens[i].cleanWord + tokens[j].cleanWord;
              const combinedP1 = p1 + p2;
              if (
                isStrictCrossSentenceWordMatch(combinedW1, w1) ||
                isStrictCrossSentenceWordMatch(combinedP1, w1)
              ) {
                const k = getNextSpokenIndex(tokens, j + 1);
                if (k <= nextSentenceHeadEnd && isStrictTokenMatch(tokens[k], w2)) {
                  return k;
                }
              }
            }
          }
        }
      }

      // 2-C) 다음 문장 앞부분(첫 5 발화 어절 이내)에서 공백 무시 5음절+ & 2토큰+ 정확 일치 (mc훈/엠씨훈 포함)
      if (remainingSpokenInCurrent <= 1 || missedStreak >= 2) {
        const zone2SyllableHit = findSpacelessSyllableMatch(
          spokenWords.slice(-3),
          tokens,
          nextSentenceStart,
          nextSentenceHeadEnd,
          5,
          2,
          false
        );
        if (zone2SyllableHit !== null) {
          return zone2SyllableHit;
        }
      }

      // 2-D) 현재 문장이 끝났거나(remainingSpokenInCurrent === 0), 직전 1어절이 오인식되어 막혔을 때(remainingSpokenInCurrent <= 1 && 3글자+ 고유 내용어)
      //      다음 문장의 첫 번째 발화 어절 엄격 단일 일치 (또는 2어절 결합 '엠씨 훈' -> 'mc훈', 1글자 후속어 '소설 쓸' 포함) 허용
      const nextSentenceFirstSpoken = getNextSpokenIndex(tokens, nextSentenceStart);
      if (remainingSpokenInCurrent <= 1 && nextSentenceFirstSpoken <= nextSentenceEnd) {
        const leadCandidate =
          newestSpokenWord.length >= 2
            ? newestSpokenWord
            : spokenWords.length >= 2 && spokenWords[spokenWords.length - 2].length >= 2
            ? spokenWords[spokenWords.length - 2]
            : '';
        const meetsLengthGate =
          remainingSpokenInCurrent === 0 ? leadCandidate.length >= 2 : leadCandidate.length >= 3;
        if (
          leadCandidate &&
          meetsLengthGate &&
          !KOREAN_STOPWORDS.has(leadCandidate) &&
          !isWordInCurrentAlreadyRead(leadCandidate) &&
          isStrictTokenMatch(tokens[nextSentenceFirstSpoken], leadCandidate)
        ) {
          // "소설 쓸" 처럼 1글자 두 번째 어절까지 이미 말한 경우 두 번째 토큰까지 부드럽게 전진
          if (newestSpokenWord.length === 1) {
            const secondTok = getNextSpokenIndex(tokens, nextSentenceFirstSpoken + 1);
            if (secondTok <= nextSentenceEnd && tokens[secondTok].cleanWord === newestSpokenWord) {
              return secondTok;
            }
          }
          return nextSentenceFirstSpoken;
        }
        if (
          remainingSpokenInCurrent === 0 &&
          spokenWords.length >= 2 &&
          newestSpokenWord.length >= 1 &&
          !isWordInCurrentAlreadyRead(newestSpokenWord)
        ) {
          const joinedLastTwo = spokenWords[spokenWords.length - 2] + newestSpokenWord;
          if (joinedLastTwo.length >= 2 && isStrictTokenMatch(tokens[nextSentenceFirstSpoken], joinedLastTwo)) {
            return nextSentenceFirstSpoken;
          }
        }
      }
    }

    // 2-E) 다음 문장 비연속 문맥 앵커 매칭 (발표자가 의역/추임새/외래어 변형으로 직전 문장을 똑같이 안 읽고
    //      바로 다음 문장으로 넘어왔을 때, 다음 문장 앞부분에서 서로 다른 핵심 내용어 2개 이상이 순서대로
    //      문맥 일치하면(그중 최소 1개는 현재 문장 미등장) 멈추지 않고 다음 문장으로 자연스럽게 전환!)
    if (remainingSpokenInCurrent <= 2 || missedStreak >= 1) {
      const recentContentForZone2 = spokenWords
        .slice(-8)
        .filter((w) => w.length >= 2 && !KOREAN_STOPWORDS.has(w));
      if (recentContentForZone2.length >= 2) {
        const contextLimit =
          remainingSpokenInCurrent === 0
            ? nextSentenceEnd
            : totalSpokenInNext >= 5
            ? Math.min(nextSentenceHeadEnd6, Math.max(nextSentenceStart, lastSpokenInNextSentence - 1))
            : nextSentenceHeadEnd6;

        let matchedCount = 0;
        let freshAnchorCount = 0;
        let searchCursor = nextSentenceStart;
        let lastMatchedTok = -1;
        for (let s = 0; s < recentContentForZone2.length; s++) {
          const w = recentContentForZone2[s];
          for (let i = searchCursor; i <= contextLimit; i++) {
            if (isSkippableToken(tokens[i])) continue;
            if (isTokenMatch(tokens[i], w)) {
              matchedCount++;
              if (!isWordInCurrentAlreadyRead(w)) {
                freshAnchorCount++;
              }
              lastMatchedTok = i;
              searchCursor = i + 1;
              break;
            }
          }
        }
        if (matchedCount >= 2 && freshAnchorCount >= 1 && lastMatchedTok !== -1) {
          return lastMatchedTok;
        }
      }
    }
  }

  // =========================================================================
  // [2.5단계: 근거리 문맥 재동기화 (Paraphrase & Post-Freeze Context Resync, 전방 2~3문장)]
  // 발표자가 대본을 의역/축약해 읽거나, 브라우저 음성인식이 2~3초 끊겼다가 복구되어 1~2문장 아래를
  // 읽고 있을 때, 전방 2~3문장(최대 28 발화 어절) 범위에서 문맥 일치(2어절 엄격 내용어 구절 또는
  // 14어절 창 내 3개 이상 핵심 내용어 순차 일치)가 확인되면 멈추지 않고 자연스럽게 따라잡습니다!
  // =========================================================================
  if (missedStreak >= 2 && nextSentenceStart !== -1) {
    let nearCtxEnd = nextSentenceStart;
    let nearCtxSpoken = 0;
    for (let i = nextSentenceStart; i < tokens.length && nearCtxSpoken < 28; i++) {
      nearCtxEnd = i;
      if (!isSkippableToken(tokens[i])) nearCtxSpoken++;
    }

    // 2.5-A) 전방 2~3문장 내 최신 2어절 엄격 내용어 구절 일치 (불용어 제외, 현재 문장 미등장)
    if (spokenWords.length >= 2) {
      const tail3 = spokenWords.slice(-3);
      for (let s = tail3.length - 2; s >= 0; s--) {
        const w1 = tail3[s];
        const w2 = tail3[s + 1];
        if (
          w1.length >= 2 &&
          w2.length >= 2 &&
          !KOREAN_STOPWORDS.has(w1) &&
          !KOREAN_STOPWORDS.has(w2) &&
          (w1.length >= 3 || w2.length >= 3) &&
          !(isWordInCurrentAlreadyRead(w1) && isWordInCurrentAlreadyRead(w2))
        ) {
          for (let i = nextSentenceStart; i <= nearCtxEnd - 1; i++) {
            if (isSkippableToken(tokens[i])) continue;
            if (!isStrictTokenMatch(tokens[i], w1)) continue;
            const j = getNextSpokenIndex(tokens, i + 1);
            if (j <= nearCtxEnd && isStrictTokenMatch(tokens[j], w2)) {
              globalAudioState.lastMatchZone = 'Z2.5-PAIR';
              return j;
            }
          }
        }
      }
    }

    // 2.5-B) 의역/애드리브 문맥 앵커(Bag-of-Stems):
    // 최근 발화 핵심 내용어(최대 14어절) 중
    //  ① 3개 이상(최소 2개는 현재 문장 미등장)이 14토큰 창 안에서 순서대로 일치하거나,
    //  ② 서로 다른 3글자+ 고유 내용어 2개 이상(예: "2500년"+"손자병법", "동양고전"+"박재희")이
    //     10토큰 창 안에서 순서대로 일치하면 의역/애드리브 중에도 문맥 위치로 자연스럽게 이동!
    const ctxContentWords = spokenWords
      .slice(-14)
      .filter((w) => w.length >= 2 && !KOREAN_STOPWORDS.has(w));
    if (ctxContentWords.length >= 2) {
      for (let winStart = nextSentenceStart; winStart <= nearCtxEnd; winStart++) {
        if (isSkippableToken(tokens[winStart])) continue;
        // 첫 앵커가 매칭되는 시작점에서만 창 검사 (O(1) 가지치기)
        let firstSpIdx = -1;
        for (let s = 0; s <= ctxContentWords.length - 2; s++) {
          if (isSoftTokenMatch(tokens[winStart], ctxContentWords[s])) {
            firstSpIdx = s;
            break;
          }
        }
        if (firstSpIdx === -1) continue;

        const winLimit = Math.min(nearCtxEnd, winStart + 14);
        const firstW = ctxContentWords[firstSpIdx];
        const firstFresh = !isWordInCurrentAlreadyRead(firstW);
        let matchedCount = 1;
        let freshCount = firstFresh ? 1 : 0;
        let longFreshCount = firstFresh && firstW.length >= 3 ? 1 : 0;
        const matchedCleanSet = new Set<string>([tokens[winStart].cleanWord]);
        let cursor = winStart + 1;
        let lastHit = winStart;

        for (let s = firstSpIdx + 1; s < ctxContentWords.length && cursor <= winLimit; s++) {
          const w = ctxContentWords[s];
          for (let i = cursor; i <= winLimit; i++) {
            if (isSkippableToken(tokens[i])) continue;
            if (isSoftTokenMatch(tokens[i], w)) {
              const isNewTokWord = !matchedCleanSet.has(tokens[i].cleanWord);
              matchedCleanSet.add(tokens[i].cleanWord);
              matchedCount++;
              const isFresh = !isWordInCurrentAlreadyRead(w);
              if (isFresh) {
                freshCount++;
                if (isNewTokWord && w.length >= 3) {
                  longFreshCount++;
                }
              }
              lastHit = i;
              cursor = i + 1;
              break;
            }
          }
        }

        const strongThreeWordCtx = matchedCount >= 3 && freshCount >= 2;
        const strongTwoLongWordCtx =
          matchedCount >= 2 &&
          freshCount >= 2 &&
          longFreshCount >= 2 &&
          lastHit - winStart <= 10;

        if (strongThreeWordCtx || strongTwoLongWordCtx) {
          globalAudioState.lastMatchZone = 'Z2.5-CTX';
          return lastHit;
        }
      }
    }
  }

  // =========================================================================
  // [3단계 & 4단계: 원거리 재동기화 게이트]
  // 화자가 여러 문단을 건너뛰어 3회 이상 연속 미매칭(missedStreak >= 3)이 발생하면
  // 엄격한 3어절 연속 내용어 일치 또는 11음절 정확 일치로 재동기화합니다.
  // =========================================================================
  if (missedStreak < 3) {
    // 1어절 문장("안녕하세요!")을 클릭해 시작한 경우 첫 발화 시작 감지용 폴백
    if (remainingSpokenInCurrent === 0 && missedStreak === 0 && isTokenMatch(tokens[startIdx], newestSpokenWord)) {
      globalAudioState.lastMatchZone = 'Z0';
      return startIdx;
    }
    globalAudioState.lastMatchZone = 'NONE';
    return null;
  }

  globalAudioState.lastMatchZone = 'Z3/4';

  const farStart = nextSentenceEnd !== -1 ? nextSentenceEnd + 1 : currentSentenceEnd + 2;
  if (farStart >= tokens.length) return null;

  const farBudget = missedStreak >= 6 ? tokens.length : 250;
  let farEnd = farStart - 1;
  let farSpokenCount = 0;
  for (let i = farStart; i < tokens.length && farSpokenCount < farBudget; i++) {
    farEnd = i;
    if (!isSkippableToken(tokens[i])) farSpokenCount++;
  }

  if (farStart <= farEnd) {
    // A) 최신 3어절 엄격 연속 일치 (불용어 제외 최소 2개 이상이 2글자 이상 내용어)
    if (spokenWords.length >= 3) {
      const tail5 = spokenWords.slice(-5);
      for (let s = tail5.length - 3; s >= 0; s--) {
        const w1 = tail5[s];
        const w2 = tail5[s + 1];
        const w3 = tail5[s + 2];
        const contentCnt =
          (w1.length >= 2 && !KOREAN_STOPWORDS.has(w1) ? 1 : 0) +
          (w2.length >= 2 && !KOREAN_STOPWORDS.has(w2) ? 1 : 0) +
          (w3.length >= 2 && !KOREAN_STOPWORDS.has(w3) ? 1 : 0);
        if (contentCnt < 2) continue;

        for (let i = farStart; i <= farEnd - 2; i++) {
          if (isSkippableToken(tokens[i])) continue;
          if (!isStrictTokenMatch(tokens[i], w1)) continue;
          const j = getNextSpokenIndex(tokens, i + 1);
          if (j > farEnd || !isStrictTokenMatch(tokens[j], w2)) continue;
          const k = getNextSpokenIndex(tokens, j + 1);
          if (k <= farEnd && isStrictTokenMatch(tokens[k], w3)) {
            return k;
          }
        }
      }
    }

    // B) 공백 무시 11음절 이상 + 최소 3개 토큰 정확 일치 (오인식 퍼지 허용 없이 100% 정확 음절열만 인정)
    const farSyllableHit = findSpacelessSyllableMatch(
      spokenWords.slice(-8),
      tokens,
      farStart,
      farEnd,
      11,
      3,
      false
    );
    if (farSyllableHit !== null) {
      return farSyllableHit;
    }
  }

  return null;
}

export class SpeechTracker {
  private recognition: any = null;
  private SpeechRecCtor: any = null;
  private recognitionInstanceId: number = 0;
  private isListeningRequested: boolean = false;
  private isRecognitionRunning: boolean = false;
  private startSessionId: number = 0;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private microphoneStream: MediaStream | null = null;
  private audioMeterStartedForSession: number = -1;
  private disableAudioMeterForSession: boolean = false;
  private volumeIntervalId: ReturnType<typeof setInterval> | null = null;
  private watchdogIntervalId: ReturnType<typeof setInterval> | null = null;
  private restartTimerId: ReturnType<typeof setTimeout> | null = null;
  private restartBackoffMs: number = 260;
  private consecutiveWatchdogRestarts: number = 0;
  private lastStartAttemptTime: number = 0;
  private lastResultTime: number = 0;
  private lastInterimWasUnfinalized: boolean = false;
  private activeVoiceWindowMs: number = 0;
  private noiseFloor: number = 12;
  private hasNoiseFloorSample: boolean = false;
  private lastInterimTranscript: string = '';
  private lastInterimEmitTime: number = 0;
  private lastFinalTailWords: string[] = [];
  private lastFinalTime: number = 0;

  public language: string = 'ko-KR';
  private onResultCallback?: (transcript: string, isFinal: boolean) => void;
  private onErrorCallback?: (err: string) => void;
  private onStateChangeCallback?: (isListening: boolean) => void;
  private onVolumeChangeCallback?: (volume: number) => void;

  constructor() {
    const win = typeof window !== 'undefined' ? (window as IWindow) : null;
    this.SpeechRecCtor = win?.SpeechRecognition || win?.webkitSpeechRecognition || null;
  }

  private logSr(tag: string, detail: string = '') {
    const tsShort = typeof performance !== 'undefined' ? Math.round(performance.now() % 100000) : 0;
    pushVoiceDebugLog(`[${tsShort}][${tag}]${detail ? ' ' + detail : ''}`);
  }

  private disposeRecognitionInstance(): boolean {
    const hadInstance = this.recognition !== null;
    this.recognitionInstanceId++;
    this.isRecognitionRunning = false;
    globalAudioState.srRunning = false;
    if (this.recognition) {
      const old = this.recognition;
      this.recognition = null;
      try {
        old.onstart = null;
        old.onresult = null;
        old.onerror = null;
        old.onend = null;
        old.abort();
      } catch (e) {}
    }
    return hadInstance;
  }

  private scheduleRestart(delayMs?: number) {
    if (!this.isListeningRequested) return;
    if (this.restartTimerId) {
      clearTimeout(this.restartTimerId);
      this.restartTimerId = null;
    }
    const wait = delayMs ?? this.restartBackoffMs;
    this.restartTimerId = setTimeout(() => {
      this.restartTimerId = null;
      if (this.isListeningRequested) {
        this.launchFreshRecognition(false);
      }
    }, wait);
  }

  /**
   * 기존 인스턴스가 살아있다면 abort() 후 350ms 쿨다운을 거쳐 새 인스턴스를 기동합니다.
   * (Chromium SpeechRecognitionManagerImpl에 0ms 간격으로 abort()+start()를 쏘면 오디오 캡처가 겹쳐 영구 먹통되는 현상 차단)
   */
  private triggerSafeRecovery(releaseAudioMeter: boolean) {
    if (!this.isListeningRequested) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastStartAttemptTime = now;
    this.activeVoiceWindowMs = 0;
    this.lastInterimWasUnfinalized = false;

    if (releaseAudioMeter) {
      // Windows 마이크 장치 경합을 원천 차단하기 위해 기존 getUserMedia 스트림을 해제한 뒤 SpeechRecognition이 마이크를 최우선 재확보하도록 함
      this.cleanupAudioMeter();
      this.audioMeterStartedForSession = -1;
      if (this.consecutiveWatchdogRestarts >= 2) {
        // 2회 연속 복구에서도 무응답이면 이 세션 동안 보조 오디오 미터를 꺼서 음성인식에 마이크 단독 제어권 보장
        this.disableAudioMeterForSession = true;
        this.logSr('SR_METER_DISABLED', 'exclusive mic mode for SpeechRecognition');
      }
    }

    this.disposeRecognitionInstance();
    this.scheduleRestart(360);
  }

  private launchFreshRecognition(allowAsyncCooldown: boolean = true) {
    if (!this.isListeningRequested || !this.SpeechRecCtor) return;

    if (this.restartTimerId) {
      clearTimeout(this.restartTimerId);
      this.restartTimerId = null;
    }

    // 이전 인스턴스가 아직 열려 있는 상태에서 호출되면 0ms 충돌을 막기 위해 abort 후 350ms 뒤 기동
    const hadPrevious = this.disposeRecognitionInstance();
    if (hadPrevious && allowAsyncCooldown) {
      this.lastStartAttemptTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.scheduleRestart(350);
      return;
    }

    const recId = this.recognitionInstanceId;
    const activeSessionId = this.startSessionId;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastStartAttemptTime = now;
    this.lastInterimTranscript = '';
    this.lastInterimWasUnfinalized = false;
    this.activeVoiceWindowMs = 0;

    try {
      const rec = new this.SpeechRecCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = this.language;
      this.recognition = rec;

      rec.onstart = () => {
        if (recId !== this.recognitionInstanceId || !this.isListeningRequested) return;
        this.isRecognitionRunning = true;
        globalAudioState.srRunning = true;
        this.restartBackoffMs = 260;
        const startNow = performance.now();
        this.lastStartAttemptTime = startNow;
        this.logSr('SR_START', `lang=${this.language}`);
        if (this.onStateChangeCallback) {
          this.onStateChangeCallback(true);
        }
        // 음성인식이 마이크를 우선 확보한 직후 경량 오디오 미터를 병렬 가동 (Windows WASAPI 충돌 및 권한 경합 차단)
        if (!this.disableAudioMeterForSession && this.audioMeterStartedForSession !== activeSessionId) {
          this.audioMeterStartedForSession = activeSessionId;
          void this.startAudioMeter(this.onVolumeChangeCallback, activeSessionId);
        }
      };

      rec.onresult = (event: any) => {
        if (recId !== this.recognitionInstanceId || !this.isListeningRequested) return;
        if (!event?.results || event.results.length === 0) return;

        // Chrome은 event.results[resultIndex .. length-1] 구간에 여러 세그먼트를 나누어 보내거나
        // 마지막 슬롯을 빈 문자열("")로 채워 보내는 경우가 있으므로 전체 활성 구간을 안전하게 합칩니다.
        const startIdx = Math.max(0, typeof event.resultIndex === 'number' ? event.resultIndex : 0);
        let combinedFinal = '';
        let combinedInterim = '';
        let hasAnyFinal = false;
        let hasAnyInterim = false;

        for (let i = startIdx; i < event.results.length; i++) {
          const item = event.results[i];
          const seg = (item?.[0]?.transcript || '').trim();
          if (!seg) continue;
          if (item.isFinal) {
            combinedFinal += (combinedFinal ? ' ' : '') + seg;
            hasAnyFinal = true;
          } else {
            combinedInterim += (combinedInterim ? ' ' : '') + seg;
            hasAnyInterim = true;
          }
        }

        const rawTranscript = (
          combinedInterim
            ? combinedFinal
              ? `${combinedFinal} ${combinedInterim}`
              : combinedInterim
            : combinedFinal
        ).trim();

        if (!rawTranscript) return;

        const isFinal = hasAnyFinal && !hasAnyInterim;
        const nowResult = performance.now();
        this.lastResultTime = nowResult;
        this.lastInterimWasUnfinalized = !isFinal;
        this.activeVoiceWindowMs = 0;
        this.consecutiveWatchdogRestarts = 0;

        // 장시간 발화로 한 문장이 지나치게 길어져도 최근 14어절만 매칭에 사용해 O(1) 처리 유지
        const rawWords = rawTranscript.split(/\s+/).filter(Boolean);

        // Chrome isFinal 경계 직후 1~2어절짜리 짧은 새 구절이 들어오면 직전 문장 끝 2어절만 1.8초 이내로 보강
        let effectiveWords = rawWords;
        if (
          rawWords.length <= 2 &&
          this.lastFinalTailWords.length > 0 &&
          nowResult - this.lastFinalTime < 1800
        ) {
          effectiveWords = [...this.lastFinalTailWords, ...rawWords];
        }
        const transcript =
          effectiveWords.length > 14 ? effectiveWords.slice(-14).join(' ') : effectiveWords.join(' ');

        if (!isFinal) {
          // Chrome이 동일한 interim 결과를 중복/과다 발송할 때 필터링 및 50ms 쓰로틀링
          if (transcript === this.lastInterimTranscript) return;
          if (nowResult - this.lastInterimEmitTime < 50) return;
          this.lastInterimTranscript = transcript;
          this.lastInterimEmitTime = nowResult;
        } else {
          this.lastInterimTranscript = '';
          this.lastInterimEmitTime = nowResult;
          const finalWords = (combinedFinal || rawTranscript).split(/\s+/).filter(Boolean);
          this.lastFinalTailWords = finalWords.slice(-2);
          this.lastFinalTime = nowResult;
        }

        // 실시간 음성인식 미니바용 경량 전역 상태 갱신 (React 리렌더링 0회!)
        globalAudioState.lastTranscript =
          rawTranscript.length > 34 ? '…' + rawTranscript.slice(-33) : rawTranscript;
        globalAudioState.lastTranscriptTime = nowResult;
        globalAudioState.lastVoiceTime = nowResult;
        globalAudioState.lastLoudVoiceTime = nowResult;

        if (this.onResultCallback) {
          this.onResultCallback(transcript, isFinal);
        }

        // Chrome Web Speech API 메모리 누적 방지용 버퍼 리사이클 (45결과마다 문장 끝에서만 재시작)
        if (isFinal && event.results.length >= 45 && this.isListeningRequested) {
          this.logSr('SR_RECYCLE', `results=${event.results.length}`);
          try {
            rec.stop();
          } catch (e) {}
        }
      };

      rec.onerror = (event: any) => {
        if (recId !== this.recognitionInstanceId) return;
        const errCode = event?.error || 'unknown';
        this.logSr('SR_ERR', errCode);

        if (errCode === 'no-speech' || errCode === 'aborted') {
          return;
        }

        let userMsg = errCode;
        let isFatal = false;
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          userMsg = '마이크 권한이 차단되었습니다. 브라우저 주소창 좌측의 설정/자물쇠 아이콘에서 마이크를 허용해주세요.';
          isFatal = true;
        } else if (errCode === 'network') {
          userMsg = '음성 인식 서버(인터넷) 연결이 일시적으로 불안정합니다. 자동 복구를 시도합니다.';
        } else if (errCode === 'audio-capture') {
          userMsg = '마이크 하드웨어를 찾을 수 없습니다. 마이크 연결을 확인해주세요.';
          isFatal = true;
        }

        if (isFatal) {
          this.isListeningRequested = false;
          this.stopWatchdog();
          this.cleanupAudioMeter();
          this.disposeRecognitionInstance();
          if (this.onStateChangeCallback) {
            this.onStateChangeCallback(false);
          }
        } else if (errCode === 'network') {
          // 네트워크 일시 오류 시 잠시 여유를 두고 신선한 인스턴스로 자동 복구
          this.restartBackoffMs = Math.min(2500, Math.max(600, this.restartBackoffMs * 2));
        }

        if (this.onErrorCallback) {
          this.onErrorCallback(userMsg);
        }
      };

      rec.onend = () => {
        if (recId !== this.recognitionInstanceId) return;
        this.isRecognitionRunning = false;
        globalAudioState.srRunning = false;
        this.logSr('SR_END');

        if (this.isListeningRequested) {
          this.scheduleRestart(this.restartBackoffMs);
        } else {
          if (this.onStateChangeCallback) {
            this.onStateChangeCallback(false);
          }
        }
      };

      rec.start();
    } catch (e: any) {
      this.isRecognitionRunning = false;
      globalAudioState.srRunning = false;
      this.logSr('SR_START_ERR', e?.name || e?.message || 'unknown');
      // 절대 조용히 죽지 않고 지수 백오프로 새 인스턴스 재시도!
      this.restartBackoffMs = Math.min(2500, this.restartBackoffMs * 2);
      this.scheduleRestart(this.restartBackoffMs);
    }
  }

  private startWatchdog() {
    this.stopWatchdog();
    this.watchdogIntervalId = setInterval(() => {
      if (!this.isListeningRequested) {
        this.stopWatchdog();
        return;
      }

      const now = performance.now();
      const sinceStart = now - this.lastStartAttemptTime;
      const sinceResult = this.lastResultTime > 0 ? now - this.lastResultTime : sinceStart;

      // 연속 복구 횟수에 따라 쿨다운을 점진적으로 늘려 무한 재시작 루프를 차단하되,
      // 문장 중간 interim 멈춤(예: "그런데 그" 직후 정지)은 3.4초 만에 빠르게 복구!
      const baseFirstCooldown = this.lastInterimWasUnfinalized ? 3400 : 4200;
      const zombieCooldownMs =
        this.consecutiveWatchdogRestarts === 0
          ? baseFirstCooldown
          : this.consecutiveWatchdogRestarts === 1
          ? 7500
          : this.consecutiveWatchdogRestarts === 2
          ? 12500
          : 20000;

      // 1) 재시작 타이머도 없고 인식도 꺼져 있는 고아 상태 자동 복구
      if (!this.isRecognitionRunning && !this.restartTimerId && sinceStart >= 1800) {
        globalAudioState.srRecoveries++;
        this.consecutiveWatchdogRestarts++;
        this.logSr('SR_WATCHDOG_DEAD', `sinceStart=${Math.round(sinceStart)}ms`);
        this.triggerSafeRecovery(this.consecutiveWatchdogRestarts >= 2);
        return;
      }

      // 2) 주변 소음(noiseFloor)보다 뚜렷하게 큰 실제 발화가 2.2초 이상 누적되었는데도
      //    3.4~4.2초 이상 인식 결과가 전혀 없을 때 '좀비 멈춤'으로 판정하고 안전 쿨다운(360ms) + 마이크 해제 후 복구
      const requiredVoiceMs = this.lastInterimWasUnfinalized ? 2000 : 2400;
      if (
        this.isRecognitionRunning &&
        this.activeVoiceWindowMs >= requiredVoiceMs &&
        sinceResult >= zombieCooldownMs &&
        sinceStart >= zombieCooldownMs
      ) {
        globalAudioState.srRecoveries++;
        this.consecutiveWatchdogRestarts++;
        this.logSr(
          'SR_WATCHDOG_ZOMBIE',
          `vol=${globalAudioState.volume} floor=${Math.round(this.noiseFloor)} voiceMs=${Math.round(this.activeVoiceWindowMs)} sinceRes=${Math.round(sinceResult)}ms retry=${this.consecutiveWatchdogRestarts}`
        );
        this.triggerSafeRecovery(true);
        return;
      }

      // 3) interim만 내보내고 8초 이상 최종 확정(isFinal)도 갱신도 없이 멈춘 경우 자동 복구
      const staleInterimCooldownMs = Math.max(8000, zombieCooldownMs);
      if (
        this.isRecognitionRunning &&
        this.lastInterimWasUnfinalized &&
        sinceResult >= staleInterimCooldownMs &&
        sinceStart >= staleInterimCooldownMs
      ) {
        globalAudioState.srRecoveries++;
        this.consecutiveWatchdogRestarts++;
        this.logSr('SR_WATCHDOG_STALE_INTERIM', `sinceRes=${Math.round(sinceResult)}ms`);
        this.triggerSafeRecovery(true);
      }
    }, 500);
  }

  private stopWatchdog() {
    if (this.watchdogIntervalId) {
      clearInterval(this.watchdogIntervalId);
      this.watchdogIntervalId = null;
    }
  }

  public isSupported(): boolean {
    const win = typeof window !== 'undefined' ? (window as IWindow) : null;
    return !!(win?.SpeechRecognition || win?.webkitSpeechRecognition);
  }

  public setLanguage(lang: string) {
    if (this.language === lang) return;
    this.language = lang;
    if (this.isListeningRequested) {
      this.triggerSafeRecovery(false);
    }
  }

  private cleanupAudioMeter() {
    globalAudioState.volume = 0;

    if (this.volumeIntervalId) {
      clearInterval(this.volumeIntervalId);
      this.volumeIntervalId = null;
    }

    if (this.microphoneStream) {
      this.microphoneStream.getTracks().forEach((track) => track.stop());
      this.microphoneStream = null;
    }

    if (this.audioContext) {
      try {
        this.audioContext.close();
      } catch (e) {}
      this.audioContext = null;
    }

    this.analyser = null;
  }

  public async startAudioMeter(onVolume?: (vol: number) => void, sessionId?: number): Promise<boolean> {
    this.onVolumeChangeCallback = onVolume;
    this.cleanupAudioMeter();

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        // Windows WASAPI AEC 통신 모드 진입으로 인해 webkitSpeechRecognition 오디오 프레임이 끊기는 현상을 막기 위해
        // 순수 레벨 측정 전용으로 DSP(echoCancellation/noiseSuppression/autoGainControl)를 비활성화합니다.
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
            video: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }

        // getUserMedia 대기 중에 stop() 또는 새 start()가 호출되었다면 스트림 누수를 막기 위해 즉시 해제
        if (!this.isListeningRequested || (sessionId !== undefined && sessionId !== this.startSessionId)) {
          stream.getTracks().forEach((track) => track.stop());
          return false;
        }

        this.microphoneStream = stream;

        const win = window as IWindow;
        const AudioCtx = win.AudioContext || win.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          this.audioContext = ctx;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          this.analyser = analyser;
          source.connect(analyser);

          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          let lastReportedVol = 0;

          // 60~144Hz rAF 대신 10Hz(100ms) 경량 인터벌로 사람 음성 대역(약 350Hz~3.5kHz) 중심 FFT 측정
          // -> PC 팬 소음/저주파 험(0~300Hz)에 의한 워치독 오작동을 원천 차단!
          this.volumeIntervalId = setInterval(() => {
            if (!this.analyser || !this.isListeningRequested) {
              if (this.volumeIntervalId) {
                clearInterval(this.volumeIntervalId);
                this.volumeIntervalId = null;
              }
              return;
            }

            this.analyser.getByteFrequencyData(dataArray);
            const binStart = Math.min(2, dataArray.length - 1);
            const binEnd = Math.min(22, dataArray.length);
            let sum = 0;
            for (let i = binStart; i < binEnd; i++) {
              sum += dataArray[i];
            }
            const average = sum / Math.max(1, binEnd - binStart);
            const vol = Math.min(100, Math.round((average / 128) * 100));

            // 적응형 주변 소음 기준선(Adaptive Noise Floor) 추적
            if (!this.hasNoiseFloorSample) {
              this.noiseFloor = Math.min(45, vol);
              this.hasNoiseFloorSample = true;
            } else if (vol < this.noiseFloor) {
              this.noiseFloor = this.noiseFloor * 0.88 + vol * 0.12;
            } else if (vol <= this.noiseFloor + 10) {
              this.noiseFloor = Math.min(45, this.noiseFloor * 0.98 + vol * 0.02);
            }
            globalAudioState.noiseFloor = this.noiseFloor;
            globalAudioState.volume = vol;

            // 실제 화자 발화 판정: 주변 소음 기준선보다 뚜렷하게 큰 음성이 들어올 때만 누적
            const loudNow = performance.now();
            const speechThreshold = Math.max(18, this.noiseFloor + 12);
            const glideVoiceThreshold = Math.max(15, this.noiseFloor + 9);
            if (vol >= glideVoiceThreshold) {
              globalAudioState.lastVoiceTime = loudNow;
              globalAudioState.lastLoudVoiceTime = loudNow;
            }
            if (vol >= speechThreshold) {
              this.activeVoiceWindowMs = Math.min(10000, this.activeVoiceWindowMs + 100);
            } else {
              this.activeVoiceWindowMs = Math.max(0, this.activeVoiceWindowMs - 80);
            }

            if (this.onVolumeChangeCallback && vol !== lastReportedVol) {
              lastReportedVol = vol;
              this.onVolumeChangeCallback(vol);
            }
          }, 100);
        }
        return true;
      }
    } catch (err: any) {
      if (sessionId !== undefined && sessionId !== this.startSessionId) {
        return false;
      }
      console.warn('Microphone permission / AudioMeter error:', err);
      // getUserMedia 실패가 이미 실행 중인 SpeechRecognition을 죽이지 않도록 권한 거부일 때만 에러 안내
      if (this.onErrorCallback) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          this.onErrorCallback('브라우저 마이크 접근 권한이 필요합니다. 주소창 좌측 아이콘에서 [마이크 허용]을 선택해주세요.');
        } else if (err.name === 'NotFoundError') {
          this.onErrorCallback('연결된 마이크 장치를 찾을 수 없습니다.');
        }
      }
      return false;
    }
    return false;
  }

  public async start(
    onResult: (transcript: string, isFinal: boolean) => void,
    onError?: (err: string) => void,
    onStateChange?: (isListening: boolean) => void,
    onVolume?: (vol: number) => void
  ) {
    if (!this.isSupported()) {
      if (onError) {
        onError('이 브라우저는 음성 인식을 지원하지 않습니다. Chrome 또는 Edge 브라우저를 사용해주세요.');
      }
      return;
    }

    const win = typeof window !== 'undefined' ? (window as IWindow) : null;
    this.SpeechRecCtor = win?.SpeechRecognition || win?.webkitSpeechRecognition || this.SpeechRecCtor;

    this.startSessionId++;
    this.onResultCallback = onResult;
    this.onErrorCallback = onError;
    this.onStateChangeCallback = onStateChange;
    this.onVolumeChangeCallback = onVolume;
    this.isListeningRequested = true;
    this.disableAudioMeterForSession = false;
    this.audioMeterStartedForSession = -1;
    this.restartBackoffMs = 260;
    this.consecutiveWatchdogRestarts = 0;
    this.hasNoiseFloorSample = false;
    this.noiseFloor = 12;
    this.lastInterimTranscript = '';
    this.lastInterimEmitTime = 0;
    this.lastFinalTailWords = [];
    this.lastFinalTime = 0;
    this.lastResultTime = 0;
    this.lastInterimWasUnfinalized = false;
    this.activeVoiceWindowMs = 0;
    globalAudioState.lastTranscript = '';
    globalAudioState.matchStatus = 'idle';
    globalAudioState.srRecoveries = 0;
    globalAudioState.noiseFloor = 0;

    // 1. SpeechRecognition을 최우선으로 즉시 시작 (getUserMedia 대기 없이 마이크 우선 확보)
    this.launchFreshRecognition(true);
    // 2. 좀비 멈춤 / 무응답 자동 복구 워치독 가동
    this.startWatchdog();
  }

  public clearContextTail() {
    this.lastFinalTailWords = [];
    this.lastFinalTime = 0;
  }

  public stop() {
    this.startSessionId++;
    this.isListeningRequested = false;
    this.audioMeterStartedForSession = -1;
    this.disableAudioMeterForSession = false;
    this.consecutiveWatchdogRestarts = 0;
    this.lastInterimTranscript = '';
    this.lastFinalTailWords = [];
    this.lastInterimWasUnfinalized = false;
    this.activeVoiceWindowMs = 0;
    globalAudioState.lastTranscript = '';
    globalAudioState.matchStatus = 'idle';
    this.stopWatchdog();
    if (this.restartTimerId) {
      clearTimeout(this.restartTimerId);
      this.restartTimerId = null;
    }
    this.cleanupAudioMeter();
    this.disposeRecognitionInstance();

    if (this.onStateChangeCallback) {
      this.onStateChangeCallback(false);
    }
    if (this.onVolumeChangeCallback) {
      this.onVolumeChangeCallback(0);
    }
  }
}
