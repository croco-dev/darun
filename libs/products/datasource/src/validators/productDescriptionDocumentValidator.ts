import {
  MAX_EVIDENCE_BULLETS,
  MAX_EVIDENCE_BULLET_LENGTH,
  safeReaderFacingUrl,
  MAX_INTRO_LENGTH,
  MAX_CLOSING_LENGTH,
  MAX_PARAGRAPH_LENGTH,
  MAX_SECTION_TITLE_LENGTH,
  MAX_RECOMMENDED_LENGTH,
  MAX_SECTIONS,
  MAX_PARAGRAPHS_PER_SECTION,
  MAX_RECOMMENDED_ITEMS,
  type EvidenceBackedText,
  type EvidenceRichLink,
  type ProductDescriptionDocument,
  type ProductDescriptionEvidence,
  type ProductDescriptionEvidenceItem,
  type ProductDescriptionOmissions,
} from '@darun/products-domain';

const HTML_TAG_PATTERN = /<[a-zA-Z][^<>]*>/;
const FOREIGN_SCRIPT_PATTERN =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}][\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]*/gu;
const ATTACHED_LATIN_WORD_PATTERN = /\p{Script=Hangul}\p{Script=Latin}{2,}/gu;

export function isSubstantiveEvidenceId(id: string): boolean {
  return id === 'product:summary' || id.startsWith('feature:') || id.startsWith('flow:') || id.startsWith('research:');
}

function containsMarkdownFormat(text: string): boolean {
  if (text.includes('**') || text.includes('__') || text.includes('`')) {
    return true;
  }
  const linkStart = text.indexOf('[');
  if (linkStart === -1) {
    return false;
  }
  const linkMiddle = text.indexOf('](', linkStart + 1);
  if (linkMiddle === -1) {
    return false;
  }
  return text.indexOf(')', linkMiddle + 2) !== -1;
}

export function validateProductDescriptionDocument(
  raw: unknown,
  evidence: ProductDescriptionEvidence
): { document: ProductDescriptionDocument; omissions: ProductDescriptionOmissions } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('문서가 올바른 JSON 객체 형식이 아닙니다.');
  }

  const candidate = raw as Record<string, unknown>;
  const allowedTopLevelKeys = new Set(['intro', 'sections', 'recommendedIf', 'limitations', 'closing']);
  for (const key of Object.keys(candidate)) {
    if (!allowedTopLevelKeys.has(key)) {
      throw new Error(`허용되지 않은 최상위 필드가 포함되어 있습니다: ${key}`);
    }
  }

  const evidenceById = new Map<string, ProductDescriptionEvidenceItem>(evidence.items.map(item => [item.id, item]));
  const assertSupportedLanguage = createLanguageFragmentCheck(evidence);
  const omitted = { paragraphs: 0, recommendations: 0, links: 0 };
  let firstParagraphError: unknown;
  const validateBlock = (block: unknown, fieldName: string, maxLength: number, requireSubstantiveRef: boolean) => {
    const { text, droppedLink } = validateEvidenceBackedText(
      block,
      fieldName,
      maxLength,
      evidenceById,
      requireSubstantiveRef
    );
    assertSupportedLanguage([text.text, ...(text.bullets ?? []), ...(text.link ? [text.link.label] : [])]);
    if (droppedLink) omitted.links++;
    return text;
  };

  // 1. limitations check
  if (!Array.isArray(candidate.limitations) || candidate.limitations.length > 0) {
    throw new Error('자동 생성에서 limitations는 반드시 빈 배열이어야 합니다.');
  }

  // 2. intro check
  const intro = validateBlock(candidate.intro, 'intro', MAX_INTRO_LENGTH, false);

  // 3. closing check
  const closing = validateBlock(candidate.closing, 'closing', MAX_CLOSING_LENGTH, false);

  // 4. sections check
  if (!Array.isArray(candidate.sections)) {
    throw new Error('sections 필드는 배열이어야 합니다.');
  }
  if (candidate.sections.length > MAX_SECTIONS) {
    throw new Error(`sections 개수는 최대 ${MAX_SECTIONS}개까지 허용됩니다.`);
  }

  const validatedSections = candidate.sections.map((sectionRaw, sectionIdx) => {
    if (typeof sectionRaw !== 'object' || sectionRaw === null || Array.isArray(sectionRaw)) {
      throw new Error(`sections[${sectionIdx}]는 객체여야 합니다.`);
    }
    const section = sectionRaw as Record<string, unknown>;
    for (const key of Object.keys(section)) {
      if (key !== 'title' && key !== 'paragraphs') {
        throw new Error(`sections[${sectionIdx}]에 허용되지 않은 필드가 포함되어 있습니다: ${key}`);
      }
    }
    if (typeof section.title !== 'string' || !section.title.trim()) {
      throw new Error(`sections[${sectionIdx}].title은 비어있지 않은 문자열이어야 합니다.`);
    }
    assertPlainRichText(section.title, `sections[${sectionIdx}].title`);
    assertSupportedLanguage([section.title]);
    const title = section.title.trim();
    if (title.length > MAX_SECTION_TITLE_LENGTH) {
      throw new Error(`sections[${sectionIdx}].title 길이가 제한(${MAX_SECTION_TITLE_LENGTH}자)을 초과했습니다.`);
    }

    if (!Array.isArray(section.paragraphs) || section.paragraphs.length === 0) {
      throw new Error(`sections[${sectionIdx}].paragraphs는 최소 1개 이상의 문단이 필요합니다.`);
    }
    if (section.paragraphs.length > MAX_PARAGRAPHS_PER_SECTION) {
      throw new Error(
        `sections[${sectionIdx}].paragraphs 문단 수는 최대 ${MAX_PARAGRAPHS_PER_SECTION}개까지 허용됩니다.`
      );
    }

    const paragraphs = section.paragraphs.flatMap((pRaw, pIdx) => {
      try {
        return [validateBlock(pRaw, `sections[${sectionIdx}].paragraphs[${pIdx}]`, MAX_PARAGRAPH_LENGTH, true)];
      } catch (error) {
        firstParagraphError ??= error;
        omitted.paragraphs++;
        return [];
      }
    });

    return {
      title,
      paragraphs,
    };
  });
  const sections = validatedSections.filter(section => section.paragraphs.length > 0);
  if (sections.length === 0 && firstParagraphError) throw firstParagraphError;

  // 5. recommendedIf check
  if (!Array.isArray(candidate.recommendedIf)) {
    throw new Error('recommendedIf 필드는 배열이어야 합니다.');
  }
  if (candidate.recommendedIf.length > MAX_RECOMMENDED_ITEMS) {
    throw new Error(`recommendedIf 항목은 최대 ${MAX_RECOMMENDED_ITEMS}개까지 허용됩니다.`);
  }

  const recommendedIf = candidate.recommendedIf.flatMap((itemRaw, idx) => {
    try {
      return [validateBlock(itemRaw, `recommendedIf[${idx}]`, MAX_RECOMMENDED_LENGTH, true)];
    } catch {
      omitted.recommendations++;
      return [];
    }
  });

  return { document: { intro, sections, recommendedIf, limitations: [], closing }, omissions: omitted };
}

function createLanguageFragmentCheck(evidence: ProductDescriptionEvidence): (texts: string[]) => void {
  const evidenceText = JSON.stringify([evidence.productName, evidence.items]).normalize('NFC');
  return texts => {
    for (const text of texts.map(value => value.normalize('NFC'))) {
      const foreign = text.match(FOREIGN_SCRIPT_PATTERN) ?? [];
      // Acronyms such as 생성형AI are ordinary Korean spelling, so only words with lowercase letters count.
      const attached = (text.match(ATTACHED_LATIN_WORD_PATTERN) ?? []).filter(word => word !== word.toUpperCase());
      const unsupported = [...foreign, ...attached].find(fragment => !evidenceText.includes(fragment));
      if (unsupported) {
        throw new Error(
          `근거에 없는 한자·가나 또는 한국어에 바로 붙은 영어 낱말은 쓸 수 없습니다: "${unsupported}". 한국어로 다시 쓰십시오.`
        );
      }
    }
  };
}

function validateEvidenceBackedText(
  raw: unknown,
  fieldName: string,
  maxLength: number,
  evidenceById: Map<string, ProductDescriptionEvidenceItem>,
  requireSubstantiveRef: boolean
): { text: EvidenceBackedText; droppedLink: boolean } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${fieldName}은(는) 객체 형태여야 합니다.`);
  }

  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!['text', 'evidenceRefs', 'bullets', 'quote', 'link'].includes(key)) {
      throw new Error(`${fieldName}에 허용되지 않은 필드가 포함되어 있습니다: ${key}`);
    }
  }
  if (typeof obj.text !== 'string' || !obj.text.trim()) {
    throw new Error(`${fieldName}.text는 비어있지 않은 문자열이어야 합니다.`);
  }

  const text = obj.text.trim();
  if (text.length > maxLength) {
    throw new Error(`${fieldName}.text 길이가 제한(${maxLength}자)을 초과했습니다.`);
  }
  assertPlainRichText(text, fieldName);

  if (!Array.isArray(obj.evidenceRefs) || obj.evidenceRefs.length === 0) {
    throw new Error(`${fieldName}.evidenceRefs는 최소 1개 이상의 근거 ID가 필요합니다.`);
  }

  const evidenceRefs = obj.evidenceRefs.map(ref => {
    if (typeof ref !== 'string' || !ref.trim()) {
      throw new Error(`${fieldName}.evidenceRefs에 유효하지 않은 항목이 있습니다.`);
    }
    const cleanRef = ref.trim();
    if (!evidenceById.has(cleanRef)) {
      throw new Error(`${fieldName}.evidenceRefs에 존재하지 않는 근거 ID가 포함되어 있습니다: "${cleanRef}"`);
    }
    return cleanRef;
  });

  if (requireSubstantiveRef && !evidenceRefs.some(isSubstantiveEvidenceId)) {
    throw new Error(
      `${fieldName}은(는) category, tag, link, screenshot만으로 작성될 수 없으며 product:summary, feature:*, flow:*, research:* 근거 중 하나가 포함되어야 합니다.`
    );
  }

  const bullets = validateBullets(obj.bullets, fieldName);
  const quote = validateQuote(obj.quote, fieldName);
  const requestedLink = validateRichLink(obj.link, fieldName);
  const link = requestedLink && citesLink(requestedLink, evidenceById, evidenceRefs) ? requestedLink : null;

  return {
    text: { text, evidenceRefs, bullets, quote, link },
    droppedLink: requestedLink !== null && link === null,
  };
}

function assertPlainRichText(text: string, fieldName: string): void {
  if (HTML_TAG_PATTERN.test(text)) {
    throw new Error(`${fieldName}.text에는 HTML 태그를 직접 쓸 수 없습니다. bullets/quote/link 필드를 사용하십시오.`);
  }
  if (containsMarkdownFormat(text)) {
    throw new Error(
      `${fieldName}.text에는 Markdown 서식을 쓸 수 없습니다. 일반 텍스트로 작성하고 구조는 전용 필드를 사용하십시오.`
    );
  }
}

function validateBullets(raw: unknown, fieldName: string): string[] {
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new Error(`${fieldName}.bullets는 문자열 배열이어야 합니다.`);
  }
  if (raw.length > MAX_EVIDENCE_BULLETS) {
    throw new Error(`${fieldName}.bullets 항목은 최대 ${MAX_EVIDENCE_BULLETS}개까지 허용됩니다.`);
  }
  return raw.map((item, idx) => {
    if (typeof item !== 'string' || !item.trim()) {
      throw new Error(`${fieldName}.bullets[${idx}]는 비어있지 않은 문자열이어야 합니다.`);
    }
    const bullet = item.trim();
    if (bullet.length > MAX_EVIDENCE_BULLET_LENGTH) {
      throw new Error(`${fieldName}.bullets[${idx}] 길이가 제한(${MAX_EVIDENCE_BULLET_LENGTH}자)을 초과했습니다.`);
    }
    assertPlainRichText(bullet, `${fieldName}.bullets[${idx}]`);
    return bullet;
  });
}

function validateQuote(raw: unknown, fieldName: string): boolean {
  if (raw === undefined) {
    return false;
  }
  if (typeof raw !== 'boolean') {
    throw new Error(`${fieldName}.quote는 boolean이어야 합니다.`);
  }
  if (raw) {
    throw new Error(`${fieldName}.quote: 새 생성에서는 직접 인용을 입증할 수 없어 true를 허용하지 않습니다.`);
  }
  return false;
}

function validateRichLink(raw: unknown, fieldName: string): EvidenceRichLink | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${fieldName}.link는 { label, url } 객체여야 합니다.`);
  }
  const link = raw as Record<string, unknown>;
  for (const key of Object.keys(link)) {
    if (key !== 'label' && key !== 'url') {
      throw new Error(`${fieldName}.link에 허용되지 않은 필드가 포함되어 있습니다: ${key}`);
    }
  }
  if (typeof link.label !== 'string' || !link.label.trim()) {
    throw new Error(`${fieldName}.link.label은 비어있지 않은 문자열이어야 합니다.`);
  }
  if (typeof link.url !== 'string' || !link.url.trim()) {
    throw new Error(`${fieldName}.link.url은 비어있지 않은 문자열이어야 합니다.`);
  }
  const label = link.label.trim();
  assertPlainRichText(label, `${fieldName}.link.label`);
  const safeUrl = safeReaderFacingUrl(link.url.trim());
  if (!safeUrl) {
    throw new Error(`${fieldName}.link.url은 credential 없는 공개 http(s) URL이어야 합니다.`);
  }
  return { label, url: safeUrl };
}

function citesLink(
  link: EvidenceRichLink,
  evidenceById: Map<string, ProductDescriptionEvidenceItem>,
  evidenceRefs: string[]
): boolean {
  return evidenceRefs.some(ref => {
    const item = evidenceById.get(ref);
    return (item?.kind === 'link' || item?.kind === 'research') && item.url === link.url;
  });
}
