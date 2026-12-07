import { unzipSync, inflateSync, unzlibSync } from 'fflate';
import * as CFB from 'cfb';

/**
 * 지원되는 문서 확장자 목록 (텍스트 + 워드 + 한글)
 */
export const SUPPORTED_SCRIPT_EXTENSIONS = ['.txt', '.md', '.docx', '.hwp', '.hwpx', '.json'];

export function isSupportedDocumentExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  return (
    lower.endsWith('.docx') ||
    lower.endsWith('.hwp') ||
    lower.endsWith('.hwpx')
  );
}

/**
 * XML 엔티티 디코딩 (브라우저/Node 환경 모두 호환)
 */
function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

/**
 * 추출된 텍스트의 줄바꿈 및 공백을 프롬프터 대본 형식으로 정돈
 */
function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// =========================================================================
// 1. DOCX (Microsoft Word OpenXML) 파서
// =========================================================================

function extractParagraphsFromDocxXml(xmlText: string): string {
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const parseError = doc.getElementsByTagName('parsererror');
    if (parseError.length === 0) {
      const paragraphs: string[] = [];
      const allElements = doc.getElementsByTagName('*');

      const collectInlineFromContainer = (node: Element, parts: string[]) => {
        for (let i = 0; i < node.childNodes.length; i++) {
          const child = node.childNodes[i];
          if (child.nodeType !== 1) continue;
          const el = child as Element;
          const local = el.localName;

          // 변경 내용 추적 삭제본, 필드 명령, 중첩 문단(텍스트상자 등)은 중복 방지를 위해 건너뜀
          if (local === 'del' || local === 'instrText' || local === 'p' || local === 'pPr' || local === 'rPr') {
            continue;
          }
          if (local === 't') {
            parts.push(el.textContent || '');
          } else if (local === 'tab') {
            parts.push(' ');
          } else if (local === 'br' || local === 'cr') {
            parts.push('\n');
          } else if (local === 'r' || local === 'hyperlink' || local === 'ins' || local === 'smartTag' || local === 'sdtContent') {
            collectInlineFromContainer(el, parts);
          }
        }
      };

      for (let i = 0; i < allElements.length; i++) {
        const el = allElements[i];
        if (el.localName === 'p') {
          const parts: string[] = [];
          collectInlineFromContainer(el, parts);
          paragraphs.push(parts.join(''));
        }
      }

      return normalizeExtractedText(paragraphs.join('\n'));
    }
  }

  // Fallback XML parser (Node.js 단위 테스트 등 DOMParser 미지원 환경용)
  const cleaned = xmlText
    .replace(/<w:del\b[\s\S]*?<\/w:del>/gi, '')
    .replace(/<w:instrText\b[\s\S]*?<\/w:instrText>/gi, '');

  const paragraphs: string[] = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(cleaned)) !== null) {
    const inner = pMatch[1]
      .replace(/<w:tab\b[^>]*\/>/gi, '<w:t> </w:t>')
      .replace(/<w:(?:br|cr)\b[^>]*\/>/gi, '\n');
    const parts: string[] = [];
    const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|(\n)/gi;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      if (tMatch[2]) {
        parts.push('\n');
      } else {
        parts.push(decodeXmlEntities(tMatch[1]));
      }
    }
    paragraphs.push(parts.join(''));
  }

  return normalizeExtractedText(paragraphs.join('\n'));
}

export function parseDocxBytes(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('DOCX 파일 압축을 해제할 수 없습니다. 손상되었거나 암호화된 워드 파일인지 확인해 주세요.');
  }

  const docKey = Object.keys(files).find((k) => k.toLowerCase() === 'word/document.xml');
  if (!docKey) {
    throw new Error('올바른 DOCX 문서가 아닙니다 (word/document.xml을 찾을 수 없습니다).');
  }

  const xmlText = new TextDecoder('utf-8').decode(files[docKey]);
  const extracted = extractParagraphsFromDocxXml(xmlText);
  if (!extracted) {
    throw new Error('DOCX 문서에서 추출할 텍스트가 없습니다.');
  }
  return extracted;
}

// =========================================================================
// 2. HWPX (최신 한글 XML ZIP) 파서
// =========================================================================

function extractParagraphsFromHwpxSectionXml(xmlText: string): string {
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const parseError = doc.getElementsByTagName('parsererror');
    if (parseError.length === 0) {
      const paragraphs: string[] = [];
      const allElements = doc.getElementsByTagName('*');

      const collectRunText = (node: Element, parts: string[]) => {
        for (let i = 0; i < node.childNodes.length; i++) {
          const child = node.childNodes[i];
          if (child.nodeType !== 1) continue;
          const el = child as Element;
          const local = el.localName;

          // 표(tbl)나 중첩 문단(p) 내부는 해당 내부 p 순회 시 별도로 추출하므로 중복 방지
          if (local === 'tbl' || local === 'p' || local === 'secPr' || local === 'ctrl') {
            continue;
          }
          if (local === 't') {
            // <hp:t> 내부에 <hp:tab/>, <hp:lineBreak/> 등이 섞여 있을 수 있음
            for (let j = 0; j < el.childNodes.length; j++) {
              const tChild = el.childNodes[j];
              if (tChild.nodeType === 3) {
                parts.push(tChild.textContent || '');
              } else if (tChild.nodeType === 1) {
                const tLocal = (tChild as Element).localName;
                if (tLocal === 'lineBreak') parts.push('\n');
                else if (tLocal === 'tab' || tLocal === 'fwSpace' || tLocal === 'nbSpace') parts.push(' ');
                else if (tLocal === 'hyphen') parts.push('-');
              }
            }
          } else if (local === 'run') {
            collectRunText(el, parts);
          } else if (local === 'lineBreak') {
            parts.push('\n');
          } else if (local === 'tab' || local === 'fwSpace' || local === 'nbSpace') {
            parts.push(' ');
          }
        }
      };

      for (let i = 0; i < allElements.length; i++) {
        const el = allElements[i];
        if (el.localName === 'p') {
          const parts: string[] = [];
          collectRunText(el, parts);
          paragraphs.push(parts.join(''));
        }
      }

      return paragraphs.join('\n');
    }
  }

  // Fallback XML parser (Node.js 단위 테스트 등 DOMParser 미지원 환경용)
  const paragraphs: string[] = [];
  const pRegex = /<(?:[a-zA-Z0-9_-]+:)?p\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?p>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(xmlText)) !== null) {
    // 표 안의 중첩 태그는 내부 p에서 별도 처리되므로 여기서는 단순 t 추출
    const inner = pMatch[1]
      .replace(/<(?:[a-zA-Z0-9_-]+:)?tbl\b[\s\S]*?<\/(?:[a-zA-Z0-9_-]+:)?tbl>/gi, '')
      .replace(/<(?:[a-zA-Z0-9_-]+:)?lineBreak\b[^>]*\/>/gi, '\n')
      .replace(/<(?:[a-zA-Z0-9_-]+:)?(?:tab|fwSpace|nbSpace)\b[^>]*\/>/gi, ' ');

    const parts: string[] = [];
    const tRegex = /<(?:[a-zA-Z0-9_-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?t>/gi;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      const stripped = tMatch[1].replace(/<[^>]+>/g, '');
      parts.push(decodeXmlEntities(stripped));
    }
    paragraphs.push(parts.join(''));
  }
  return paragraphs.join('\n');
}

export function parseHwpxBytes(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('HWPX 파일 압축을 해제할 수 없습니다. 암호화되거나 손상된 파일인지 확인해 주세요.');
  }

  const sectionKeys = Object.keys(files)
    .filter((k) => /^Contents\/section\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const numA = parseInt(a.match(/section(\d+)\.xml$/i)?.[1] || '0', 10);
      const numB = parseInt(b.match(/section(\d+)\.xml$/i)?.[1] || '0', 10);
      return numA - numB;
    });

  if (sectionKeys.length === 0) {
    throw new Error('올바른 HWPX 문서가 아닙니다 (Contents/section0.xml을 찾을 수 없습니다).');
  }

  const decoder = new TextDecoder('utf-8');
  const sectionTexts = sectionKeys.map((key) =>
    extractParagraphsFromHwpxSectionXml(decoder.decode(files[key]))
  );

  const combined = normalizeExtractedText(sectionTexts.join('\n'));
  if (!combined) {
    throw new Error('HWPX 문서에서 추출할 텍스트가 없습니다.');
  }
  return combined;
}

// =========================================================================
// 3. HWP v5 바이너리 (OLE2/CFB) 및 HWPML XML 파서
// =========================================================================

// 한글 5.0 명세서: 16바이트(UTF-16 8단위)를 차지하는 확장/인라인 컨트롤 문자 코드
const HWP_EXTENDED_OR_INLINE_CONTROLS = new Set([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
]);

function decodeHwpParaTextRecord(data: Uint8Array, start: number, size: number): string {
  const end = Math.min(data.length, start + size);
  const chars: string[] = [];
  let offset = start;

  while (offset + 1 < end) {
    const code = data[offset] | (data[offset + 1] << 8);
    offset += 2;

    if (HWP_EXTENDED_OR_INLINE_CONTROLS.has(code)) {
      if (code === 9) {
        chars.push(' '); // TAB
      }
      // 남은 7개 UTF-16 코드 단위 (14바이트) 건너뛰기
      offset += 14;
      continue;
    }

    if (code === 0) {
      continue; // UNUSABLE
    } else if (code === 10) {
      chars.push('\n'); // LINE_BREAK
    } else if (code === 13) {
      // PARA_BREAK (문단 종료)
      continue;
    } else if (code === 24) {
      chars.push('-'); // HYPHEN
    } else if (code === 30 || code === 31) {
      chars.push(' '); // NBSP / FIXED_WIDTH_SPACE
    } else if (code >= 32) {
      chars.push(String.fromCharCode(code));
    }
  }

  return chars.join('');
}

function parseHwpSectionStream(sectionBytes: Uint8Array, isCompressed: boolean): string[] {
  let raw = sectionBytes;
  if (isCompressed) {
    try {
      raw = inflateSync(sectionBytes);
    } catch {
      try {
        raw = unzlibSync(sectionBytes);
      } catch {
        // 압축 해제 실패 시 원본 스트림 파싱 시도
        raw = sectionBytes;
      }
    }
  }

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const paragraphs: string[] = [];
  let offset = 0;

  while (offset + 4 <= raw.byteLength) {
    const header = view.getUint32(offset, true);
    offset += 4;

    const tagId = header & 0x3ff;
    let size = (header >>> 20) & 0xfff;
    if (size === 0xfff) {
      if (offset + 4 > raw.byteLength) break;
      size = view.getUint32(offset, true);
      offset += 4;
    }

    if (offset + size > raw.byteLength) {
      break;
    }

    // HWPTAG_PARA_TEXT = HWPTAG_BEGIN(16) + 51 = 67
    if (tagId === 67) {
      const text = decodeHwpParaTextRecord(raw, offset, size);
      paragraphs.push(text);
    }

    offset += size;
  }

  return paragraphs;
}

function decodeUtf16Le(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-16le').decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
    }
    return out;
  }
}

function parseHwpmlXml(xmlText: string): string {
  const paragraphs: string[] = [];
  const pRegex = /<P\b[^>]*>([\s\S]*?)<\/P>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(xmlText)) !== null) {
    const parts: string[] = [];
    const charRegex = /<CHAR\b[^>]*>([\s\S]*?)<\/CHAR>/gi;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = charRegex.exec(pMatch[1])) !== null) {
      parts.push(decodeXmlEntities(cMatch[1].replace(/<[^>]+>/g, '')));
    }
    paragraphs.push(parts.join(''));
  }
  const result = normalizeExtractedText(paragraphs.join('\n'));
  if (!result) {
    throw new Error('HWPML 문서에서 추출할 텍스트가 없습니다.');
  }
  return result;
}

export function parseHwpBytes(bytes: Uint8Array): string {
  // 1) ZIP 매직바이트(PK\x03\x04)인 경우: .hwpx 또는 .docx 파일이 .hwp 이름으로 저장된 케이스 자동 대응
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    const files = unzipSync(bytes);
    if (Object.keys(files).some((k) => /^Contents\/section\d+\.xml$/i.test(k))) {
      return parseHwpxBytes(bytes);
    }
    if (Object.keys(files).some((k) => k.toLowerCase() === 'word/document.xml')) {
      return parseDocxBytes(bytes);
    }
  }

  // 2) HWPML(XML) 텍스트 형식인 경우
  const headAscii = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 128)).trimStart();
  if (headAscii.startsWith('<?xml') || headAscii.startsWith('<HWPML')) {
    return parseHwpmlXml(new TextDecoder('utf-8').decode(bytes));
  }

  // 3) OLE2 / CFB (표준 한글 5.0 바이너리 .hwp)
  let container: CFB.CFB$Container;
  try {
    container = CFB.read(bytes, { type: 'array' });
  } catch {
    throw new Error(
      '지원하지 않는 구버전 HWP(3.0 이하)이거나 손상된 파일입니다. 한글에서 최신 .hwp 또는 .hwpx/.docx로 저장한 뒤 불러와 주세요.'
    );
  }

  const fileHeaderEntry = CFB.find(container, '/FileHeader') || CFB.find(container, 'FileHeader');
  if (!fileHeaderEntry || !fileHeaderEntry.content) {
    throw new Error('올바른 한글(.hwp) 문서 형식이 아닙니다 (FileHeader를 찾을 수 없습니다).');
  }

  const headerBytes = new Uint8Array(fileHeaderEntry.content);
  const sig = new TextDecoder('ascii').decode(headerBytes.subarray(0, 17));
  if (!sig.startsWith('HWP Document File')) {
    throw new Error('표준 한글 5.0(.hwp) 문서가 아닙니다.');
  }

  const headerView = new DataView(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength);
  const flags = headerBytes.length >= 40 ? headerView.getUint32(36, true) : 0;
  const isCompressed = (flags & 0x01) !== 0;
  const isEncrypted = (flags & 0x02) !== 0;
  const isDistributed = (flags & 0x04) !== 0;

  if (isEncrypted) {
    throw new Error(
      '암호(비밀번호)가 설정된 HWP 파일은 불러올 수 없습니다. 한글에서 암호를 해제한 뒤 다시 불러와 주세요.'
    );
  }

  // BodyText/Section0, Section1, ... 추출
  const sectionPaths = container.FullPaths
    .filter((p) => /BodyText\/Section\d+$/i.test(p))
    .sort((a, b) => {
      const numA = parseInt(a.match(/Section(\d+)$/i)?.[1] || '0', 10);
      const numB = parseInt(b.match(/Section(\d+)$/i)?.[1] || '0', 10);
      return numA - numB;
    });

  const allParagraphs: string[] = [];
  for (const path of sectionPaths) {
    const entry = CFB.find(container, path);
    if (entry && entry.content) {
      const sectionBytes = new Uint8Array(entry.content);
      const paras = parseHwpSectionStream(sectionBytes, isCompressed);
      allParagraphs.push(...paras);
    }
  }

  const bodyText = normalizeExtractedText(allParagraphs.join('\n'));
  if (bodyText) {
    return bodyText;
  }

  // Fallback: PrvText 미리보기 스트림 확인
  const prvEntry = CFB.find(container, '/PrvText') || CFB.find(container, 'PrvText');
  if (prvEntry && prvEntry.content) {
    const prvText = normalizeExtractedText(decodeUtf16Le(new Uint8Array(prvEntry.content)));
    if (prvText) {
      return prvText;
    }
  }

  if (isDistributed) {
    throw new Error(
      '배포용(읽기 전용) HWP 문서는 보안 암호화되어 있습니다. 한글에서 일반 .hwp 또는 .hwpx/.docx로 저장한 뒤 불러와 주세요.'
    );
  }

  throw new Error('HWP 문서에서 추출할 텍스트가 없습니다.');
}

// =========================================================================
// 4. 통합 파일 텍스트 추출기 (.docx / .hwp / .hwpx / .txt / .md)
// =========================================================================

export async function extractTextFromDocumentFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const buf = await file.arrayBuffer();
    return parseDocxBytes(new Uint8Array(buf));
  }

  if (lower.endsWith('.hwpx')) {
    const buf = await file.arrayBuffer();
    return parseHwpxBytes(new Uint8Array(buf));
  }

  if (lower.endsWith('.hwp')) {
    const buf = await file.arrayBuffer();
    return parseHwpBytes(new Uint8Array(buf));
  }

  // 기본 텍스트(.txt, .md 등)
  return await file.text();
}
