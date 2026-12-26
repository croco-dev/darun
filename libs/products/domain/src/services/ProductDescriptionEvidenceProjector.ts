import crypto from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { productInvalidArgs } from '../errors/productError';
import { PRODUCT_RESEARCH_EVIDENCE_SNIPPET_LIMIT } from '../research/ProductResearchLimits';
import type { ProductUsageConditionsSnapshot } from './ProductUsageConditions';
import { truncateText } from './truncateText';

export type ProductDescriptionEvidenceItem =
  | {
      id: 'product:summary';
      kind: 'product_summary';
      text: string;
    }
  | {
      id: `category:${string}`;
      kind: 'category';
      text: string;
    }
  | {
      id: `feature:${string}`;
      kind: 'feature';
      title: string;
      text?: string;
    }
  | {
      id: `tag:${string}`;
      kind: 'tag';
      text: string;
    }
  | {
      id: `link:${string}`;
      kind: 'link';
      title: string;
      url: string;
      displayText: string;
    }
  | {
      id: `screenshot:${string}`;
      kind: 'screenshot';
      title?: string;
      alt: string;
      platform?: string;
      screenType?: string;
    }
  | {
      id: `flow:${string}`;
      kind: 'flow';
      title: string;
      description: string;
      platform: string;
      stepCount: number;
      stepCaptions: string[];
    }
  | {
      id: `research:${string}`;
      kind: 'research';
      title: string;
      snippet: string;
      hostname: string;
      url: string;
    };

export type ProductDescriptionEvidence = {
  productId: string;
  productName: string;
  items: ProductDescriptionEvidenceItem[];
};

export type ProductDescriptionReviewSnapshot = {
  version: 1;
  baseDescriptionHtml: string;
  evidence: ProductDescriptionEvidence;
};

/**
 * 근거 해시 형식 버전.
 * - v2: links.displayText를 포함해 모델이 실제로 읽은 확장 근거 입력 전체를 반영한다.
 * - v1: displayText가 빠진 역사적 형식. 미적용 legacy 후보의 안전 읽기 비교에만 사용한다.
 */
export type ProductDescriptionEvidenceHashVersion = 'v2';

export type AssembledProductDescriptionEvidence = {
  usageConditions?: ProductUsageConditionsSnapshot | null;
  evidence: ProductDescriptionEvidence;
  evidenceHashVersion: ProductDescriptionEvidenceHashVersion;
  /** v2 canonical 입력의 sha256. */
  evidenceHash: string;
  /** v1 canonical 입력의 sha256. legacy 미적용 후보 비교 전용이며 v2 입력에서 displayText를 제외해 계산한다. */
  legacyEvidenceHash: string;
  baseDescriptionHash: string;
  baseDescriptionHtml: string;
};

export function normalizeString(text: string): string {
  return text.replace(/\r\n/g, '\n').trim();
}

export function computeSha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

/** 근거 수집·저장용 URL 정리. http(s)만 허용하며 원본 저장 URL과 같은 기준을 유지한다. */
export function safeEvidenceUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

const INTERNAL_HOSTNAME_SUFFIXES = ['.local', '.localhost', '.lan', '.internal', '.intranet', '.localdomain'];

const INTERNAL_IP_RANGES = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  INTERNAL_IP_RANGES.addSubnet(address, prefix, 'ipv4');
}
for (const [address, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['2001:db8::', 32],
] as const) {
  INTERNAL_IP_RANGES.addSubnet(address, prefix, 'ipv6');
}

/**
 * 독자가 클릭하게 되는 rich link URL 검증. 서버가 직접 접속하지 않는 클릭 링크
 * 위생 검사이며(SSRF DNS 조회가 아님) 근거 원본 저장 URL 기준(safeEvidenceUrl)과 분리된다.
 * http(s), credential 없음, 내부 hostname·사설/예약 IP·metadata literal 거절을 강제한다.
 */
export function safeReaderFacingUrl(rawUrl: string): string | null {
  const evidenceUrl = safeEvidenceUrl(rawUrl);
  if (!evidenceUrl) {
    return null;
  }
  const parsed = new URL(evidenceUrl);
  if (parsed.username || parsed.password) {
    return null;
  }
  const hostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (!hostname.includes('.') && !hostname.includes(':')) {
    return null;
  }
  if (hostname === 'localhost' || INTERNAL_HOSTNAME_SUFFIXES.some(suffix => hostname.endsWith(suffix))) {
    return null;
  }
  const ipVersion = isIP(hostname);
  if (ipVersion !== 0 && INTERNAL_IP_RANGES.check(hostname, ipVersion === 4 ? 'ipv4' : 'ipv6')) {
    return null;
  }
  return evidenceUrl;
}

export function truncateEvidenceText(text: string, maxLength: number): string {
  return truncateText(normalizeString(text), maxLength).trimEnd();
}

export const MAX_EVIDENCE_TAGS = 8;
export const MAX_EVIDENCE_LINKS = 3;
export const MAX_EVIDENCE_SCREENSHOTS = 3;
export const MAX_EVIDENCE_FLOWS = 2;
export const MAX_EVIDENCE_RESEARCH_SOURCES = 3;
export const MAX_EVIDENCE_BULLETS = 4;
export const MAX_EVIDENCE_BULLET_LENGTH = 200;

const evidenceSelectionLimits = {
  link: MAX_EVIDENCE_LINKS,
  screenshot: MAX_EVIDENCE_SCREENSHOTS,
  flow: MAX_EVIDENCE_FLOWS,
  research: MAX_EVIDENCE_RESEARCH_SOURCES,
} as const;

type SelectableEvidenceKind = keyof typeof evidenceSelectionLimits;

export type ProductDescriptionEvidenceSelection = { version: 1; ids: string[] };

type EvidenceOption<Item> = {
  id: string;
  label: string;
  evidence: Item | null;
  requiresSelection?: true;
};

type SelectableEvidenceItem = Extract<ProductDescriptionEvidenceItem, { kind: SelectableEvidenceKind }>;

export type ProductDescriptionEvidenceGroup = {
  kind: SelectableEvidenceKind;
  limit: number;
  options: Array<EvidenceOption<SelectableEvidenceItem> & { includedByDefault: boolean }>;
};

export function normalizeProductDescriptionEvidenceSelection(
  selection: ProductDescriptionEvidenceSelection
): ProductDescriptionEvidenceSelection {
  if (selection.version !== 1 || !Array.isArray(selection.ids)) {
    throw productInvalidArgs('지원하지 않는 소개 근거 선택 형식입니다.');
  }

  const seen = new Set<string>();
  const counts = { link: 0, screenshot: 0, flow: 0, research: 0 };
  for (const id of selection.ids) {
    const kind = typeof id === 'string' && /^(link|screenshot|flow|research):.+$/u.exec(id)?.[1];
    if (!kind || seen.has(id)) {
      throw productInvalidArgs('선택한 소개 근거에 잘못되거나 중복된 항목이 있습니다.');
    }
    const key = kind as SelectableEvidenceKind;
    if (++counts[key] > evidenceSelectionLimits[key]) {
      throw productInvalidArgs('선택한 소개 근거가 종류별 한도를 초과했습니다.');
    }
    seen.add(id);
  }
  return { version: 1, ids: [...seen].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0)) };
}

function evidenceOptions(sources: ProductDescriptionEvidenceSources, explicit: boolean) {
  return {
    link: collectLinkItems(sources.links),
    screenshot: collectScreenshotItems(sources.screenshots),
    flow: collectFlowItems(sources.flows),
    research: collectResearchItems(sources.researchSources, explicit ? sources.product.id : undefined),
  };
}

/**
 * `usable-first` skips unusable rows before applying the limit. `cap-first` let them use up the limit; candidates
 * generated that way are still checked against it.
 */
export type ProductDescriptionEvidenceDefaults = 'usable-first' | 'cap-first';

function defaultEvidenceOptions<Option extends EvidenceOption<unknown>>(
  options: Option[],
  limit: number,
  defaults: ProductDescriptionEvidenceDefaults
): Option[] {
  const candidates = options.filter(option => !option.requiresSelection);
  const isUsable = (option: Option) => option.evidence != null;
  return defaults === 'usable-first'
    ? candidates.filter(isUsable).slice(0, limit)
    : candidates.slice(0, limit).filter(isUsable);
}

export function prepareProductDescriptionEvidence(
  sources: ProductDescriptionEvidenceSources
): ProductDescriptionEvidenceGroup[] {
  const options = evidenceOptions(sources, true);
  return (Object.keys(options) as SelectableEvidenceKind[]).map(kind => {
    const limit = evidenceSelectionLimits[kind];
    const counts = new Map<string, number>();
    for (const option of options[kind]) counts.set(option.id, (counts.get(option.id) ?? 0) + 1);
    const selectable: EvidenceOption<SelectableEvidenceItem>[] = options[kind].map(option => ({
      ...option,
      evidence: counts.get(option.id) === 1 ? option.evidence : null,
    }));
    const included = new Set(defaultEvidenceOptions(selectable, limit, 'usable-first'));
    return {
      kind,
      limit,
      options: selectable.map(option => {
        const { requiresSelection: _requiresSelection, ...display } = option;
        return { ...display, includedByDefault: included.has(option) };
      }),
    };
  });
}

function selectEvidenceItems<Item extends SelectableEvidenceItem>(
  options: EvidenceOption<Item>[],
  selectedIds: readonly string[] | undefined,
  kind: Item['kind'],
  defaults: ProductDescriptionEvidenceDefaults
): Item[] {
  if (!selectedIds) {
    return defaultEvidenceOptions(options, evidenceSelectionLimits[kind], defaults).flatMap(option =>
      option.evidence ? [option.evidence] : []
    );
  }

  const byId = new Map<string, Item | null>();
  for (const option of options) {
    byId.set(option.id, byId.has(option.id) ? null : option.evidence);
  }
  return selectedIds
    .filter(id => id.startsWith(`${kind}:`))
    .map(id => {
      const evidence = byId.get(id);
      if (!evidence) {
        throw productInvalidArgs('선택한 소개 근거를 사용할 수 없습니다. 최신 근거를 확인해 주세요.');
      }
      return evidence;
    });
}

export type ProductDescriptionEvidenceSources = {
  product: {
    id: string;
    name: string;
    summary: string;
    description: string | null;
    usageConditions?: ProductUsageConditionsSnapshot | null;
    categoryIds: string[];
  };
  /** product.categoryIds 순서와 1:1로 정렬된 category 조회 결과. 행 부재는 null. */
  categories: Array<{ id: string; labelKo: string; labelEn: string } | null>;
  features: Array<{ id: string; name: string; summary?: string | null }>;
  /** 정렬 전 태그 이름 원본. */
  tags: string[];
  links: Array<{
    id: string;
    title: string;
    link: string;
    displayLink: string;
  }>;
  screenshots: Array<{
    id: string;
    title?: string | null;
    imageAlt: string;
    priority?: number;
    platform?: string | null;
    screenType?: string | null;
  }>;
  flows: Array<{
    id: string;
    title: string;
    description: string;
    platform: string;
    steps: Array<{ caption: string }>;
  }>;
  researchSources: Array<{
    id?: string | null;
    supplementId?: string;
    supplementQuestion?: string;
    title: string;
    snippet: string;
    extraSnippets?: string[] | null;
    hostname: string;
    url: string;
  }>;
};

type CanonicalEvidenceData = {
  productId: string;
  productName: string;
  summary: string;
  categories: Array<{ id: string; label: string }>;
  features: Array<{ id: string; name: string; summary: string }>;
  tags: Array<{ id: string; text: string }>;
  links: Array<{ id: string; title: string; url: string; displayText: string }>;
  screenshots: Array<{
    id: string;
    title: string;
    alt: string;
    platform: string;
    screenType: string;
  }>;
  flows: Array<{
    id: string;
    title: string;
    description: string;
    platform: string;
    stepCount: number;
    stepCaptions: string[];
  }>;
  research: Array<{
    id: string;
    title: string;
    snippet: string;
    hostname: string;
    url: string;
  }>;
};

/**
 * 순수 근거 projector. DB 읽기와 분리되며 정규화·정렬·기존 quota와 근거 해시를 만든다.
 * 해시 입력은 모델이 실제로 읽은 선택 근거 전체이며(v2, links.displayText 포함),
 * legacyEvidenceHash는 같은 입력에서 displayText만 제외한 v1 형식이다.
 */
export function projectProductDescriptionEvidence(
  sources: ProductDescriptionEvidenceSources,
  selection?: ProductDescriptionEvidenceSelection | null,
  defaults: ProductDescriptionEvidenceDefaults = 'usable-first'
): AssembledProductDescriptionEvidence {
  const normalizedProductName = normalizeString(sources.product.name);
  const normalizedProductSummary = normalizeString(sources.product.summary);

  const resolvedCategories = sources.product.categoryIds.map((categoryId, index) => {
    const category = sources.categories[index];
    if (!category) {
      throw new Error(`Category not found for id: ${categoryId}`);
    }
    const label = normalizeString(category.labelKo || category.labelEn || '');
    if (!label) {
      throw new Error(`Category label is empty for category: ${categoryId}`);
    }
    return { id: category.id, label };
  });
  const sortedCategories = [...resolvedCategories].sort((a, b) => a.id.localeCompare(b.id));

  const sortedFeatures = [...sources.features].sort((a, b) => a.id.localeCompare(b.id));

  const items: ProductDescriptionEvidenceItem[] = [
    {
      id: 'product:summary',
      kind: 'product_summary',
      text: normalizedProductSummary,
    },
  ];

  for (const cat of sortedCategories) {
    items.push({
      id: `category:${cat.id}`,
      kind: 'category',
      text: cat.label,
    });
  }

  for (const feat of sortedFeatures) {
    const normalizedSummary = feat.summary ? normalizeString(feat.summary) : undefined;
    items.push({
      id: `feature:${feat.id}`,
      kind: 'feature',
      title: normalizeString(feat.name),
      ...(normalizedSummary ? { text: normalizedSummary } : {}),
    });
  }

  const tagItems = collectTagItems(sources.tags);
  const selectedIds = selection == null ? undefined : normalizeProductDescriptionEvidenceSelection(selection).ids;
  const options = evidenceOptions(sources, selectedIds !== undefined);
  const linkItems = selectEvidenceItems(options.link, selectedIds, 'link', defaults);
  const screenshotItems = selectEvidenceItems(options.screenshot, selectedIds, 'screenshot', defaults);
  const flowItems = selectEvidenceItems(options.flow, selectedIds, 'flow', defaults);
  const researchItems = selectEvidenceItems(options.research, selectedIds, 'research', defaults);
  items.push(...tagItems, ...linkItems, ...screenshotItems, ...flowItems, ...researchItems);

  const canonicalEvidenceData: CanonicalEvidenceData = {
    productId: sources.product.id,
    productName: normalizedProductName,
    summary: normalizedProductSummary,
    categories: sortedCategories.map(c => ({ id: c.id, label: c.label })),
    features: sortedFeatures.map(f => ({
      id: f.id,
      name: normalizeString(f.name),
      summary: f.summary ? normalizeString(f.summary) : '',
    })),
    tags: tagItems.map(item => ({ id: item.id, text: item.text })),
    links: linkItems.map(item => ({
      id: item.id,
      title: item.title,
      url: item.url,
      displayText: item.displayText,
    })),
    screenshots: screenshotItems.map(item => ({
      id: item.id,
      title: item.title ?? '',
      alt: item.alt,
      platform: item.platform ?? '',
      screenType: item.screenType ?? '',
    })),
    flows: flowItems.map(item => ({
      id: item.id,
      title: item.title,
      description: item.description,
      platform: item.platform,
      stepCount: item.stepCount,
      stepCaptions: item.stepCaptions,
    })),
    research: researchItems.map(item => ({
      id: item.id,
      title: item.title,
      snippet: item.snippet,
      hostname: item.hostname,
      url: item.url,
    })),
  };

  const legacyCanonicalEvidenceData: Omit<CanonicalEvidenceData, 'links'> & {
    links: Array<{ id: string; title: string; url: string }>;
  } = {
    ...canonicalEvidenceData,
    links: canonicalEvidenceData.links.map(({ displayText: _displayText, ...link }) => link),
  };

  const baseDescriptionHtml = sources.product.description || '';
  return {
    evidence: {
      productId: sources.product.id,
      productName: normalizedProductName,
      items,
    },
    evidenceHashVersion: 'v2',
    usageConditions: sources.product.usageConditions,
    evidenceHash: computeSha256(JSON.stringify(canonicalEvidenceData)),
    legacyEvidenceHash: computeSha256(JSON.stringify(legacyCanonicalEvidenceData)),
    baseDescriptionHash: `document:v1:${computeSha256(baseDescriptionHtml.replace(/\r\n/g, '\n'))}`,
    baseDescriptionHtml,
  };
}

function collectTagItems(tagNames: string[]): Extract<ProductDescriptionEvidenceItem, { kind: 'tag' }>[] {
  return tagNames
    .map(tag => normalizeString(tag))
    .filter(tag => tag.length > 0)
    .sort((a, b) => a.localeCompare(b, 'ko'))
    .slice(0, MAX_EVIDENCE_TAGS)
    .map(tag => ({
      id: `tag:${tag}` as const,
      kind: 'tag' as const,
      text: tag,
    }));
}

function collectLinkItems(
  links: ProductDescriptionEvidenceSources['links']
): EvidenceOption<Extract<ProductDescriptionEvidenceItem, { kind: 'link' }>>[] {
  const ordered = [...links].sort((a, b) => a.id.localeCompare(b.id));
  return ordered.map(link => {
    const id = `link:${link.id}` as const;
    const safeUrl = safeEvidenceUrl(link.link);
    const title = normalizeString(link.title || link.displayLink || safeUrl || '');
    return {
      id,
      label: title,
      evidence:
        safeUrl && title
          ? { id, kind: 'link', title, url: safeUrl, displayText: normalizeString(link.displayLink || safeUrl) }
          : null,
    };
  });
}

function collectScreenshotItems(
  screenshots: ProductDescriptionEvidenceSources['screenshots']
): EvidenceOption<Extract<ProductDescriptionEvidenceItem, { kind: 'screenshot' }>>[] {
  const ordered = [...screenshots].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.id.localeCompare(b.id));
  return ordered.map(screenshot => {
    const id = `screenshot:${screenshot.id}` as const;
    const alt = normalizeString(screenshot.imageAlt || screenshot.title || '');
    const title = screenshot.title ? normalizeString(screenshot.title) : undefined;
    return {
      id,
      label: title || alt,
      evidence: alt
        ? {
            id,
            kind: 'screenshot',
            ...(title === undefined ? {} : { title }),
            alt,
            ...(screenshot.platform ? { platform: screenshot.platform } : {}),
            ...(screenshot.screenType ? { screenType: screenshot.screenType } : {}),
          }
        : null,
    };
  });
}

function collectFlowItems(
  flows: ProductDescriptionEvidenceSources['flows']
): EvidenceOption<Extract<ProductDescriptionEvidenceItem, { kind: 'flow' }>>[] {
  const ordered = [...flows].sort((a, b) => a.id.localeCompare(b.id));
  return ordered.map(flow => {
    const id = `flow:${flow.id}` as const;
    const title = normalizeString(flow.title);
    const description = normalizeString(flow.description);
    const stepCaptions = flow.steps
      .map(step => normalizeString(step.caption))
      .filter(caption => caption.length > 0)
      .slice(0, 5);
    return {
      id,
      label: title,
      evidence:
        title && description
          ? {
              id,
              kind: 'flow',
              title,
              description,
              platform: normalizeString(flow.platform),
              stepCount: flow.steps.length,
              stepCaptions,
            }
          : null,
    };
  });
}

function collectResearchItems(
  researchSources: ProductDescriptionEvidenceSources['researchSources'],
  selectionProductId: string | undefined
): EvidenceOption<Extract<ProductDescriptionEvidenceItem, { kind: 'research' }>>[] {
  const ordered =
    selectionProductId === undefined ? researchSources.filter(source => !source.supplementId) : researchSources;
  return ordered.map((source, index) => {
    const title = normalizeString(source.title);
    const snippet = normalizeString([source.snippet, ...(source.extraSnippets ?? [])].filter(Boolean).join(' '));
    const hostname = normalizeString(source.hostname);
    const safeUrl = safeEvidenceUrl(source.url);
    // Research's s1, s2, ... IDs are local to a draft. Bind explicit selections to the Product and source URL.
    const sourceId =
      selectionProductId !== undefined && safeUrl
        ? computeSha256(
            JSON.stringify(
              source.supplementId ? [selectionProductId, source.supplementId, safeUrl] : [selectionProductId, safeUrl]
            )
          )
        : source.id || `source-${index}`;
    const id = `research:${sourceId}` as const;
    return {
      id,
      ...(source.supplementId ? { requiresSelection: true as const } : {}),
      label: source.supplementQuestion
        ? `보충 조사 · ${truncateEvidenceText(normalizeString(source.supplementQuestion), 80)} · ${truncateEvidenceText(title, 120)}`
        : truncateEvidenceText(title, 120),
      evidence:
        title && snippet && hostname && safeUrl
          ? {
              id,
              kind: 'research',
              title: truncateEvidenceText(title, 120),
              snippet: truncateEvidenceText(snippet, PRODUCT_RESEARCH_EVIDENCE_SNIPPET_LIMIT),
              hostname,
              url: safeUrl,
            }
          : null,
    };
  });
}
