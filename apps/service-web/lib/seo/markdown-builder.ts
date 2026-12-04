import { defaultTreeAdapter, DefaultTreeAdapterTypes, parseFragment } from 'parse5';
import { comparisonFeatureRows, type FeatureComparison } from '../compare/featureRows';
import { absolutePublicUrl, magazineArticlePath, magazineCanonicalUrl, PublicLocale } from './url';

export function escapeMarkdown(text: string): string {
  return text
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/`/g, '\\`')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/#/g, '\\#');
}

function escapeCategoryLabel(label: string): string {
  return label
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\\[\]()`*_#~.+!-]/g, '\\$&')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function safeUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  return trimMarkdownBlock(renderMarkdownChildren(parseFragment(html)));
}

type HtmlNode = DefaultTreeAdapterTypes.ChildNode;
type HtmlParent = DefaultTreeAdapterTypes.ParentNode;
type HtmlElement = DefaultTreeAdapterTypes.Element;
type MarkdownPart = string | { inlineCode: string };
type MarkdownContext = 'block' | 'inline';

const htmlBlockTags = new Set([
  'p',
  'div',
  'section',
  'article',
  'header',
  'footer',
  'figure',
  'figcaption',
  'dl',
  'dt',
  'dd',
  'tr',
]);

function markdownText(text: string, { keepNonBreakingSpaces = false } = {}): string {
  return text
    .replace(keepNonBreakingSpaces ? /[\t\n\f\r ]+/g : /[\t\n\f\r \u00a0]+/g, ' ')
    .replace(/[\\[\]()`*_#!{}|~+-]/g, '\\$&')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^(\s*\d+)\./g, '$1\\.');
}

function attribute(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find(attr => attr.name === name)?.value;
}

function markdownDestination(raw: string | undefined): string | null {
  return (
    safeUrl(raw)
      ?.replace(/[()<>\\]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
      .replace(/&/g, '&amp;') ?? null
  );
}

function externalMarkdownLink(rawUrl: string | null | undefined, title?: string | null): string | null {
  const url = safeUrl(rawUrl);
  if (!url) return null;

  const destination = url.replace(/[\\()<>]/g, '\\$&').replace(/&/g, '&amp;');
  const label = markdownText(title || url, { keepNonBreakingSpaces: true });
  return `[${label}](${destination})`;
}

function trimMarkdownBlock(content: string): string {
  // A hard break at the end of a Markdown block cannot form a line break.
  return content.replace(/(?:\\\n[ \t]*)+$/, '').trim();
}

function renderMarkdownChildren(parent: HtmlParent, context: MarkdownContext = 'block'): string {
  const parts = parent.childNodes.flatMap<MarkdownPart>(child => renderMarkdownNode(child, context));
  let result = '';
  let inlineCode: string | undefined;
  for (let part of parts) {
    if (typeof part !== 'string') {
      // Adjacent code, including through transparent elements, is one visible run.
      // Choose its delimiters once so closing/opening backticks cannot coalesce.
      inlineCode = (inlineCode ?? '') + part.inlineCode;
      continue;
    }
    if (!part) continue;
    if (inlineCode !== undefined) {
      result += renderInlineCode(inlineCode);
      inlineCode = undefined;
    }
    if (part === ' ' && result.endsWith('\n')) continue;
    if (part.startsWith('\n\n')) result = result.trimEnd();
    if (result.endsWith('\n\n')) part = part.trimStart();
    result += part;
  }
  return result + (inlineCode === undefined ? '' : renderInlineCode(inlineCode));
}

function codeText(node: HtmlNode): string {
  if (defaultTreeAdapter.isTextNode(node)) return node.value;
  if (!defaultTreeAdapter.isElementNode(node) || ['script', 'style'].includes(node.tagName)) return '';
  return node.childNodes.map(codeText).join('');
}

function codeDelimiter(text: string, minimum: number): string {
  const runs = text.match(/`+/g) ?? [];
  return '`'.repeat(runs.reduce((length, run) => Math.max(length, run.length + 1), minimum));
}

function renderInlineCode(value: string): string {
  if (!value) return '';
  const text = value.replace(/\s/g, ' ');
  const delimiter = codeDelimiter(text, 1);
  const pad = text.startsWith('`') || text.endsWith('`') || (/^ .* $/.test(text) && text.trim()) ? ' ' : '';
  return `${delimiter}${pad}${text}${pad}${delimiter}`;
}

function renderMarkdownList(element: HtmlElement): string {
  const ordered = element.tagName === 'ol';
  const rawStart = attribute(element, 'start') ?? '1';
  let number = /^-?\d+$/.test(rawStart) && Number.isSafeInteger(Number(rawStart)) ? Number(rawStart) : 1;
  const items: string[] = [];
  for (const child of element.childNodes) {
    if (!defaultTreeAdapter.isElementNode(child) || child.tagName !== 'li') continue;
    const marker = ordered ? `${number++}. ` : '* ';
    const body = trimMarkdownBlock(renderMarkdownChildren(child));
    const continuation = ' '.repeat(marker.length);
    items.push(
      marker +
        body
          .split('\n')
          .map((line, index) => (index && line ? continuation + line : line))
          .join('\n')
    );
  }
  return `\n\n${items.join('\n')}\n\n`;
}

// Supported authoring formats: headings (normalized to h3), paragraphs, breaks,
// emphasis, links/images, nested lists, blockquotes and inline/fenced code.
// Unknown elements keep their text; no source element or attribute is serialized.
function renderMarkdownNode(node: HtmlNode, context: MarkdownContext): MarkdownPart | MarkdownPart[] {
  if (defaultTreeAdapter.isTextNode(node)) return markdownText(node.value);
  if (!defaultTreeAdapter.isElementNode(node)) return '';
  const tag = node.tagName;
  // Markdown headings, emphasis and link labels cannot contain fenced blocks.
  // Keep code protected as an inline span even when stored HTML is misnested.
  if (context === 'inline') {
    if (tag === 'pre') return { inlineCode: codeText(node) };
    if (htmlBlockTags.has(tag) || /^h[1-6]$/.test(tag) || ['ol', 'ul', 'li', 'blockquote'].includes(tag)) {
      return [' ', ...node.childNodes.flatMap<MarkdownPart>(child => renderMarkdownNode(child, context)), ' '];
    }
  }
  switch (tag) {
    case 'script':
    case 'style':
    case 'template':
      return '';
    case 'ol':
    case 'ul':
      return renderMarkdownList(node);
    case 'pre': {
      const text = codeText(node).replace(/\n$/, '');
      const fence = codeDelimiter(text, 3);
      return `\n\n${fence}\n${text}\n${fence}\n\n`;
    }
    case 'code':
      return { inlineCode: codeText(node) };
    case 'a': {
      const destination = markdownDestination(attribute(node, 'href'));
      return destination
        ? `[${renderMarkdownChildren(node, 'inline')}](${destination})`
        : node.childNodes.flatMap<MarkdownPart>(child => renderMarkdownNode(child, context));
    }
    case 'img': {
      const alt = markdownText(attribute(node, 'alt') ?? '');
      const destination = markdownDestination(attribute(node, 'src'));
      return destination ? `![${alt}](${destination})` : alt;
    }
    case 'br':
      return '\\\n';
    case 'blockquote':
      return `\n\n${trimMarkdownBlock(renderMarkdownChildren(node))
        .split('\n')
        .map(line => (line ? `> ${line}` : '>'))
        .join('\n')}\n\n`;
    case 'strong':
    case 'b':
      return `**${renderMarkdownChildren(node, 'inline')}**`;
    case 'em':
    case 'i':
      return `*${renderMarkdownChildren(node, 'inline')}*`;
    case 'td':
    case 'th':
      return `${renderMarkdownChildren(node, context)} `;
    default:
      if (/^h[1-6]$/.test(tag)) return `\n\n### ${trimMarkdownBlock(renderMarkdownChildren(node, 'inline'))}\n\n`;
      if (htmlBlockTags.has(tag)) {
        return `\n\n${trimMarkdownBlock(renderMarkdownChildren(node))}\n\n`;
      }
      return node.childNodes.flatMap<MarkdownPart>(child => renderMarkdownNode(child, context));
  }
}

export function buildHomeMarkdown(params: {
  locale: PublicLocale;
  categories: Array<{ slug: string; label: string }>;
  featuredProducts: Array<{ slug: string; name: string; summary?: string | null }>;
}): string {
  const { locale, categories, featuredProducts } = params;
  const isKo = locale === 'ko';

  const siteTitle = isKo ? '다른(darun)' : 'Darun';
  const siteDesc = isKo
    ? '다른 팀이 손수 비교하고 검증한 서비스들을 찾고, 쓰고, 비교하는 플랫폼입니다.'
    : 'A platform to discover, compare, and evaluate software tools and services curated by the Darun team.';

  const lines: string[] = [
    `# ${siteTitle}`,
    '',
    siteDesc,
    '',
    `Canonical URL: ${absolutePublicUrl(locale, '')}`,
    '',
    isKo ? '## 카테고리' : '## Categories',
    '',
  ];

  for (const cat of categories) {
    const url = absolutePublicUrl(locale, `/categories/${cat.slug}`);
    lines.push(`- [${escapeCategoryLabel(cat.label)}](${url})`);
  }

  if (featuredProducts.length > 0) {
    lines.push('');
    lines.push(isKo ? '## 주요 서비스' : '## Featured Services');
    lines.push('');
    for (const prod of featuredProducts) {
      const url = absolutePublicUrl(locale, `/products/${prod.slug}`);
      const summaryText = prod.summary ? ` — ${markdownText(prod.summary)}` : '';
      lines.push(`- [${markdownText(prod.name)}](${url})${summaryText}`);
    }
  }

  lines.push('');
  lines.push(isKo ? '## 사이트 안내' : '## About');
  lines.push('');
  lines.push(
    `- [${isKo ? '소개 및 편집 방침' : 'About and Editorial Policy'}](${absolutePublicUrl(locale, '/about')})`
  );
  lines.push(`- [${isKo ? '인기 순위' : 'Rankings'}](${absolutePublicUrl(locale, '/ranking')})`);

  return lines.join('\n');
}

type MarkdownAlternative = {
  name: string;
  slug: string;
  summary?: string | null;
  reason?: string | null;
  difference?: string | null;
};

function markdownAlternative(locale: PublicLocale, alternative: MarkdownAlternative): string[] {
  const url = absolutePublicUrl(locale, `/products/${alternative.slug}`);
  const summary = alternative.summary ? ` — ${markdownText(alternative.summary)}` : '';
  const lines = [`- [${markdownText(alternative.name)}](${url})${summary}`];
  const fields = [
    [locale === 'ko' ? '추천 이유' : 'Why we recommend it', alternative.reason],
    [locale === 'ko' ? '차이점' : 'How it differs', alternative.difference],
  ];
  for (const [label, value] of fields) {
    if (value) lines.push(`  - **${label}:** ${markdownText(value, { keepNonBreakingSpaces: true })}`);
  }
  return lines;
}

export function buildProductMarkdown(params: {
  locale: PublicLocale;
  product: {
    name: string;
    slug: string;
    summary?: string | null;
    description?: string | null;
    updatedAt?: Date | string | null;
    publishedAt?: Date | string | null;
    features?: Array<{ name: string; emoji?: string | null; summary?: string | null }>;
    tags?: Array<{ name: string }>;
    company?: { name: string; websiteUrl?: string | null } | null;
    links?: Array<{ title?: string | null; url: string; isPrimary?: boolean }>;
  };
  alternatives?: MarkdownAlternative[];
}): string {
  const { locale, product, alternatives = [] } = params;
  const isKo = locale === 'ko';
  const canonicalUrl = absolutePublicUrl(locale, `/products/${product.slug}`);

  const lines: string[] = [`# ${markdownText(product.name)}`, '', `Canonical URL: ${canonicalUrl}`];

  if (product.summary) {
    lines.push('', markdownText(product.summary));
  }

  if (product.tags && product.tags.length > 0) {
    lines.push('', `Tags: ${product.tags.map(t => escapeMarkdown(t.name)).join(', ')}`);
  }

  if (product.description) {
    lines.push('', isKo ? '## 서비스 소개' : '## Overview', '', htmlToMarkdown(product.description));
  }

  if (product.features && product.features.length > 0) {
    lines.push('', isKo ? '## 주요 기능' : '## Features', '');
    for (const feat of product.features) {
      const emojiPrefix = feat.emoji ? `${feat.emoji} ` : '';
      const summaryText = feat.summary ? `: ${escapeMarkdown(feat.summary)}` : '';
      lines.push(`- ${emojiPrefix}**${escapeMarkdown(feat.name)}**${summaryText}`);
    }
  }

  if (alternatives.length > 0) {
    lines.push('', isKo ? '## 대안 서비스' : '## Alternatives', '');
    for (const alt of alternatives) {
      lines.push(...markdownAlternative(locale, alt));
    }
    const allAltsUrl = absolutePublicUrl(locale, `/products/${product.slug}/alternatives`);
    lines.push('', `[${isKo ? '대안 서비스 전체보기' : 'View all alternatives'}](${allAltsUrl})`);
  }

  if (product.company) {
    lines.push('', isKo ? '## 회사 정보' : '## Company', '');
    lines.push(`- ${isKo ? '회사명' : 'Company'}: ${markdownText(product.company.name)}`);
    const website = externalMarkdownLink(product.company.websiteUrl);
    if (website) {
      lines.push(`- ${isKo ? '웹사이트' : 'Website'}: ${website}`);
    }
  }

  const externalLinks = product.links
    ?.map(({ url, title }) => externalMarkdownLink(url, title))
    .filter(link => link !== null);
  if (externalLinks?.length) {
    lines.push('', isKo ? '## 외부 서비스 링크' : '## External Links', '');
    for (const link of externalLinks) lines.push(`- ${link}`);
  }

  const timestamp = product.updatedAt ?? product.publishedAt;
  if (timestamp) {
    const dateStr = typeof timestamp === 'string' ? timestamp : timestamp.toISOString();
    lines.push('', `---`, `${isKo ? '최종 수정' : 'Last modified'}: ${dateStr}`);
  }

  return lines.join('\n');
}

export function buildProductAlternativesMarkdown(params: {
  locale: PublicLocale;
  product: { name: string; slug: string };
  alternatives: MarkdownAlternative[];
}): string {
  const { locale, product, alternatives } = params;
  const isKo = locale === 'ko';
  const canonicalUrl = absolutePublicUrl(locale, `/products/${product.slug}/alternatives`);

  const title = isKo ? `${product.name}의 대안 서비스` : `Alternatives to ${product.name}`;
  const lines: string[] = [
    `# ${markdownText(title)}`,
    '',
    `Canonical URL: ${canonicalUrl}`,
    '',
    isKo
      ? `[${markdownText(product.name)}](${absolutePublicUrl(locale, `/products/${product.slug}`)}) 서비스와 유사한 기능을 제공하는 대안 소프트웨어 목록입니다.`
      : `Alternative tools and software offering similar functionality to [${markdownText(product.name)}](${absolutePublicUrl(locale, `/products/${product.slug}`)}).`,
    '',
  ];

  if (alternatives.length === 0) {
    lines.push(isKo ? '등록된 대안 서비스가 없습니다.' : 'No alternatives available.');
  } else {
    for (const alt of alternatives) {
      lines.push(...markdownAlternative(locale, alt));
    }
  }

  return lines.join('\n');
}

export function buildCategoryMarkdown(params: {
  locale: PublicLocale;
  category: { slug: string; label: string };
  products: Array<{ name: string; slug: string; summary?: string | null }>;
}): string {
  const { locale, category, products } = params;
  const isKo = locale === 'ko';
  const canonicalUrl = absolutePublicUrl(locale, `/categories/${category.slug}`);
  const label = escapeCategoryLabel(category.label);

  const lines: string[] = [
    `# ${label}`,
    '',
    `Canonical URL: ${canonicalUrl}`,
    '',
    isKo ? `${label} 카테고리에 속한 서비스 목록입니다.` : `Software, tools, and services in the ${label} category.`,
    '',
    isKo ? '## 서비스 목록' : '## Services',
    '',
  ];

  if (products.length === 0) {
    lines.push(isKo ? '등록된 서비스가 없습니다.' : 'No services in this category.');
  } else {
    for (const prod of products) {
      const url = absolutePublicUrl(locale, `/products/${prod.slug}`);
      const summaryText = prod.summary ? ` — ${markdownText(prod.summary)}` : '';
      lines.push(`- [${markdownText(prod.name)}](${url})${summaryText}`);
    }
  }

  return lines.join('\n');
}

export function buildRankingMarkdown(params: {
  locale: PublicLocale;
  products: Array<{ name: string; slug: string; summary?: string | null; voteCount?: number | null }>;
}): string {
  const { locale, products } = params;
  const isKo = locale === 'ko';
  const canonicalUrl = absolutePublicUrl(locale, '/ranking');

  const lines: string[] = [
    `# ${isKo ? '인기 서비스 순위' : 'Service Rankings'}`,
    '',
    `Canonical URL: ${canonicalUrl}`,
    '',
    isKo ? '다른(darun)에서 집계한 인기 서비스 순위입니다.' : 'Rankings of popular software services on Darun.',
    '',
  ];

  products.forEach((prod, index) => {
    const rank = index + 1;
    const url = absolutePublicUrl(locale, `/products/${prod.slug}`);
    const summaryText = prod.summary ? ` — ${markdownText(prod.summary)}` : '';
    lines.push(`${rank}. [${markdownText(prod.name)}](${url})${summaryText}`);
  });

  return lines.join('\n');
}

type MarkdownComparisonProduct = {
  name: string;
  slug: string;
  summary?: string | null;
  description?: string | null;
  featureComparison?: readonly FeatureComparison[] | null;
};

export function buildCompareMarkdown(params: {
  locale: PublicLocale;
  product1: MarkdownComparisonProduct;
  product2: MarkdownComparisonProduct;
}): string {
  const { locale, product1, product2 } = params;
  const canonicalUrl = absolutePublicUrl(locale, `/compare/${product1.slug}/${product2.slug}`);

  const lines: string[] = [
    `# ${markdownText(product1.name)} vs ${markdownText(product2.name)}`,
    '',
    `Canonical URL: ${canonicalUrl}`,
    '',
    `## 1. [${markdownText(product1.name)}](${absolutePublicUrl(locale, `/products/${product1.slug}`)})`,
    '',
    product1.summary ? markdownText(product1.summary) : '',
    '',
    product1.description ? htmlToMarkdown(product1.description) : '',
    '',
    `## 2. [${markdownText(product2.name)}](${absolutePublicUrl(locale, `/products/${product2.slug}`)})`,
    '',
    product2.summary ? markdownText(product2.summary) : '',
    '',
    product2.description ? htmlToMarkdown(product2.description) : '',
  ];

  const featureRows = comparisonFeatureRows(product1.featureComparison, product2.featureComparison);
  const isKo = locale === 'ko';
  if (featureRows === null) {
    lines.push('', isKo ? '기능 비교를 불러오지 못했습니다.' : 'Feature comparison is unavailable.');
  } else if (featureRows.length) {
    const formatFeatures = (features: FeatureComparison['features']) =>
      features.length
        ? features
            .map(({ name, summary }) =>
              summary ? `**${markdownText(name)}** — ${markdownText(summary)}` : `**${markdownText(name)}**`
            )
            .join('<br>')
        : isKo
          ? '미확인'
          : 'Unconfirmed';

    lines.push(
      '',
      isKo ? '## 기능 비교' : '## Feature comparison',
      '',
      `| ${isKo ? '비교 기준' : 'Criterion'} | ${markdownText(product1.name)} | ${markdownText(product2.name)} |`,
      '| --- | --- | --- |',
      ...featureRows.map(
        row =>
          `| **${markdownText(row.label)}**<br>${markdownText(row.definition)} | ${formatFeatures(row.left)} | ${formatFeatures(row.right)} |`
      )
    );
  }

  return lines.join('\n');
}

export function buildMagazineIndexMarkdown({
  locale,
  title,
  empty,
  home,
  search,
  articles,
}: {
  locale: PublicLocale;
  title: string;
  empty: string;
  home: string;
  search: string;
  articles: ReadonlyArray<{
    slug: string;
    title: string;
    summary: string | null;
  }>;
}): string {
  const lines = [`# ${markdownText(title)}`, '', `Canonical URL: ${absolutePublicUrl('ko', '/magazines')}`, ''];
  if (articles.length === 0) {
    lines.push(
      markdownText(empty),
      '',
      `- [${markdownText(home)}](${absolutePublicUrl(locale, '/')})`,
      `- [${markdownText(search)}](${absolutePublicUrl(locale, '/search/product')})`
    );
  }
  for (const article of articles) {
    const url = markdownDestination(absolutePublicUrl(locale, magazineArticlePath(article.slug)));
    const summary = article.summary ? ` — ${markdownText(article.summary)}` : '';
    lines.push(`- [${markdownText(article.title)}](${url})${summary}`);
  }
  return lines.join('\n');
}

export function buildMagazineMarkdown(params: {
  magazine: {
    title: string;
    slug: string;
    body?: string | null;
    publishedAt?: Date | string | null;
    authorName?: string | null;
  };
  featuredProducts?: {
    title: string;
    locale: PublicLocale;
    products: readonly { name: string; slug: string }[];
  };
}): string {
  const { magazine, featuredProducts } = params;
  const canonicalUrl = magazineCanonicalUrl(magazine.slug);

  const lines: string[] = [`# ${escapeMarkdown(magazine.title)}`, '', `Canonical URL: ${canonicalUrl}`];

  if (magazine.authorName) {
    lines.push(`Author: ${escapeMarkdown(magazine.authorName)}`);
  }

  if (magazine.publishedAt) {
    const dateStr =
      typeof magazine.publishedAt === 'string' ? magazine.publishedAt : magazine.publishedAt.toISOString();
    lines.push(`Date: ${dateStr}`);
  }

  if (magazine.body) {
    lines.push('', htmlToMarkdown(magazine.body));
  }

  if (featuredProducts?.products.length) {
    lines.push('', `## ${escapeMarkdown(featuredProducts.title)}`, '');
    for (const { name, slug } of featuredProducts.products) {
      const url = absolutePublicUrl(featuredProducts.locale, `/products/${encodeURIComponent(slug)}`);
      lines.push(`- [${markdownText(name, { keepNonBreakingSpaces: true })}](${markdownDestination(url)})`);
    }
  }

  return lines.join('\n');
}

export function buildNotFoundMarkdown(params: { locale: PublicLocale }): string {
  const { locale } = params;
  const isKo = locale === 'ko';

  const lines: string[] = [
    `# ${isKo ? '페이지를 찾을 수 없습니다' : 'Page Not Found'}`,
    '',
    isKo ? '요청하신 페이지가 존재하지 않거나 이동되었습니다.' : 'The requested page does not exist or has been moved.',
    '',
    isKo ? '## 바로가기' : '## Helpful Links',
    '',
    `- [${isKo ? '홈' : 'Home'}](${absolutePublicUrl(locale, '')})`,
    `- [${isKo ? '검색' : 'Search'}](${absolutePublicUrl(locale, '/search/product')})`,
    `- [${isKo ? '순위' : 'Rankings'}](${absolutePublicUrl(locale, '/ranking')})`,
    `- [Sitemap](${absolutePublicUrl(locale, '/sitemap.xml')})`,
    `- [llms.txt](${absolutePublicUrl(locale, '/llms.txt')})`,
  ];

  return lines.join('\n');
}
