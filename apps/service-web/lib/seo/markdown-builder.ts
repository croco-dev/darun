import { productMentionHref } from '@darun/magazines-shell/mentions';
import { markUpPlainProductDescription } from '@darun/products-shell/description-text';
import { getLocalizedTag, getProductLinkLabel } from '@darun/products-shell/labels';
import type { ProductLinkRole } from '@darun/provider-graphql';
import { defaultTreeAdapter, DefaultTreeAdapterTypes, parseFragment } from 'parse5';
import {
  comparisonFeatureRows,
  registeredFeatureRows,
  type ComparisonLabelKey,
  type FeatureComparison,
} from '../compare/featureRows';
import type { ComparisonColumn } from '../compare/readComparisonColumn';
import type { DiscontinuationNotice } from '../productDiscontinuationNotice';
import { absolutePublicUrl, magazineArticlePath, magazineCanonicalUrl, PUBLIC_ORIGIN, PublicLocale } from './url';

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

export function htmlToMarkdown(html: string, locale: PublicLocale = 'en'): string {
  if (!html) return '';
  return trimMarkdownBlock(renderMarkdownChildren(parseFragment(html), { locale }));
}

function productDescriptionToMarkdown(description: string, locale: PublicLocale): string {
  return htmlToMarkdown(markUpPlainProductDescription(description), locale);
}

type HtmlNode = DefaultTreeAdapterTypes.ChildNode;
type HtmlParent = DefaultTreeAdapterTypes.ParentNode;
type HtmlElement = DefaultTreeAdapterTypes.Element;
type MarkdownPart = string | { inlineCode: string };
type MarkdownContext = {
  mentionUrls?: ReadonlyMap<string, string>;
  locale: PublicLocale;
  mode?: 'inline' | 'heading' | 'table';
};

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

// A line of equals signs under a paragraph turns the paragraph into a top-level heading.
const leadingEqualsSign = /^( ?)=/;

function markdownText(text: string, { keepNonBreakingSpaces = false } = {}): string {
  return text
    .replace(keepNonBreakingSpaces ? /[\t\n\f\r ]+/g : /[\t\n\f\r \u00a0]+/g, ' ')
    .replace(/[\\[\]()`*_#!{}|~+-]/g, '\\$&')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^(\s*\d+)\./g, '$1\\.')
    .replace(leadingEqualsSign, '$1\\=');
}

function attribute(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find(attr => attr.name === name)?.value;
}

function markdownDestination(raw: string | undefined, inTable = false): string | null {
  const delimiters = inTable ? /[()<>\\|]/g : /[()<>\\]/g;
  return (
    safeUrl(raw)
      ?.replace(delimiters, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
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

/** Markdown reads a marker next to a space as plain asterisks, so spaces and breaks stay outside the emphasis. */
function markdownEmphasis(marker: '*' | '**', content: string): string {
  const [, before = '', body = '', after = ''] = /^((?:\\\n|\s)*)([\s\S]*?)((?:\\\n|\s)*)$/.exec(content) ?? [];
  return body ? `${before}${marker}${body}${marker}${after}` : content;
}

const closesEmphasisAfterPunctuation = /(?:\\\*|(?!\*)[\p{P}\p{S}])\*+$/u;
const opensEmphasisBeforePunctuation = /^\*+(?!\*)[\p{P}\p{S}]/u;
const firstLetter = /^(?![\s!-/:-@[-`{-~]|\p{P})./u;
const lastLetter = /(?![\s!-/:-@[-`{-~]|\p{P}).$/u;
const characterReference = (character: string) => `&#${character.codePointAt(0)};`;

/**
 * CommonMark reads a marker between punctuation and a letter as plain asterisks (“**앱\(iOS\)**과”). A character
 * reference starts and ends with punctuation, so writing that letter as one keeps the emphasis and the text.
 */
function joinMarkdownInline(before: string, after: string): string {
  if (before.endsWith('*') && closesEmphasisAfterPunctuation.test(before)) {
    return before + after.replace(firstLetter, characterReference);
  }
  if (after.startsWith('*') && opensEmphasisBeforePunctuation.test(after)) {
    return before.replace(lastLetter, characterReference) + after;
  }
  return before + after;
}

function renderMarkdownChildren(parent: HtmlParent, context: MarkdownContext): string {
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
      result += renderInlineCode(inlineCode, context);
      inlineCode = undefined;
    }
    if (part === ' ' && result.endsWith('\n')) continue;
    if (part.startsWith('\n\n')) result = result.trimEnd();
    if (result.endsWith('\n\n')) part = part.trimStart();
    result = joinMarkdownInline(result, part);
  }
  return result + (inlineCode === undefined ? '' : renderInlineCode(inlineCode, context));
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

function renderInlineCode(value: string, context: MarkdownContext): string {
  if (!value) return '';
  const text = value.replace(/\s/g, ' ');
  const delimiter = codeDelimiter(text, 1);
  const pad = text.startsWith('`') || text.endsWith('`') || (/^ .* $/.test(text) && text.trim()) ? ' ' : '';
  const content = context.mode === 'table' ? text.replaceAll('|', '\\|') : text;
  return `${delimiter}${pad}${content}${pad}${delimiter}`;
}

function renderMarkdownList(element: HtmlElement, context: MarkdownContext): string {
  const ordered = element.tagName === 'ol';
  const rawStart = attribute(element, 'start') ?? '1';
  let number = /^-?\d+$/.test(rawStart) && Number.isSafeInteger(Number(rawStart)) ? Number(rawStart) : 1;
  const items: string[] = [];
  for (const child of element.childNodes) {
    if (!defaultTreeAdapter.isElementNode(child) || child.tagName !== 'li') continue;
    const marker = ordered ? `${number++}. ` : '* ';
    const body = trimMarkdownBlock(renderMarkdownChildren(child, context));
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

type TableCell = {
  element: HtmlElement;
  columns: number;
  rows: number;
  rowGroupEnd: number;
  inline: HtmlElement | null;
};
type PositionedTableCell = TableCell & { row: number; column: number };
type ColumnRange = { start: number; end: number };

const tableInlineTags = new Set([
  'a',
  'b',
  'code',
  'del',
  'em',
  'i',
  'img',
  'mark',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
]);

function isTableInline(node: HtmlNode): boolean {
  return (
    !defaultTreeAdapter.isElementNode(node) ||
    (tableInlineTags.has(node.tagName) && node.childNodes.every(isTableInline))
  );
}

function tableInlineContent(cell: HtmlElement): HtmlElement | null {
  const content = cell.childNodes.filter(
    node => defaultTreeAdapter.isElementNode(node) || (defaultTreeAdapter.isTextNode(node) && node.value.trim())
  );
  const first = content[0];
  const inline =
    content.length === 1 && defaultTreeAdapter.isElementNode(first) && first.tagName === 'p' ? first : cell;
  return inline.childNodes.every(isTableInline) ? inline : null;
}

function tableSpan(cell: HtmlElement, key: 'colspan' | 'rowspan' | 'span'): number {
  const digits = attribute(cell, key)?.match(/^[\t\n\f\r ]*([+-]?\d+)/)?.[1];
  const span = Number(digits);
  return span >= 0 ? Math.min(span, key === 'rowspan' ? 65534 : 1000) : 1;
}

function childElements(parent: HtmlParent): HtmlElement[] {
  return parent.childNodes.filter(node => defaultTreeAdapter.isElementNode(node));
}

function renderMarkdownTable(element: HtmlElement, context: MarkdownContext): string {
  const children = childElements(element);
  const caption = children.find(child => child.tagName === 'caption');
  let rowGroupEnd = 0;
  const rows = ['thead', 'tbody', 'tfoot']
    .flatMap(tag => children.filter(child => child.tagName === tag))
    .flatMap(section => {
      const group = childElements(section).filter(row => row.tagName === 'tr');
      rowGroupEnd += group.length;
      return group.map((row, index): TableCell[] =>
        childElements(row)
          .filter(cell => ['th', 'td'].includes(cell.tagName))
          .map(cell => ({
            element: cell,
            columns: tableSpan(cell, 'colspan') || 1,
            rows: Math.min(tableSpan(cell, 'rowspan') || group.length - index, group.length - index),
            rowGroupEnd,
            inline: tableInlineContent(cell),
          }))
      );
    });
  const captionText = caption ? trimMarkdownBlock(renderMarkdownChildren(caption, context)) : '';
  const width = rows[0]?.length ?? 0;
  const simple =
    width > 0 &&
    rows.every(
      (row, index) =>
        row.length === width &&
        row.every(({ element: cell, columns, rows, inline }) => {
          const scope = attribute(cell, 'scope')?.trim().toLowerCase();
          return (
            columns === 1 &&
            rows === 1 &&
            inline !== null &&
            cell.tagName === (index === 0 ? 'th' : 'td') &&
            (scope === undefined || scope === 'col') &&
            attribute(cell, 'headers') === undefined
          );
        })
    );
  let body: string;
  if (simple) {
    const tableContext = { ...context, mode: 'table' } as const;
    const lines = rows.map(
      row => `| ${row.map(cell => renderMarkdownChildren(cell.inline!, tableContext).trim()).join(' | ')} |`
    );
    lines.splice(1, 0, `| ${rows[0].map(() => '---').join(' | ')} |`);
    body = lines.join('\n');
  } else {
    const columnGroups: ColumnRange[] = [];
    let end = 0;
    for (const group of children.filter(child => child.tagName === 'colgroup')) {
      const columns = childElements(group).filter(child => child.tagName === 'col');
      const span = columns.length
        ? columns.reduce((sum, column) => sum + (tableSpan(column, 'span') || 1), 0)
        : tableSpan(group, 'span') || 1;
      columnGroups.push({ start: end + 1, end: end + span });
      end += span;
    }
    body = renderTableRowsAsList(rows, columnGroups, context);
  }
  const content = [captionText, body].filter(Boolean).join('\n\n');
  return content ? `\n\n${content}\n\n` : '';
}

type RowSpan = { lastColumn: number; lastRow: number };

function firstUnoccupiedColumn(
  start: number,
  row: number,
  spans: Map<number, RowSpan & { adjacent?: RowSpan }>
): number {
  const first = spans.get(start);
  if (!first || first.lastRow < row) return start;
  let column = start;
  let lastRow = first.lastRow;
  let span: (RowSpan & { adjacent?: RowSpan }) | undefined = first;
  while (span && span.lastRow >= row) {
    const range = span.adjacent && span.adjacent.lastRow >= row ? span.adjacent : span;
    column = range.lastColumn + 1;
    lastRow = Math.min(lastRow, range.lastRow);
    span = spans.get(column);
  }
  if (column > first.lastColumn + 1) first.adjacent = { lastColumn: column - 1, lastRow };
  return column;
}

function positionTableCells(rows: TableCell[][]): PositionedTableCell[][] {
  const spans = new Map<number, RowSpan & { adjacent?: RowSpan }>();
  return rows.map((cells, index) => {
    const row = index + 1;
    let column = 1;
    return cells.map(cell => {
      column = firstUnoccupiedColumn(column, row, spans);
      const position = { ...cell, row, column };
      const lastColumn = column + cell.columns - 1;
      if (cell.rows > 1) spans.set(column, { lastColumn, lastRow: row + cell.rows - 1 });
      column = lastColumn + 1;
      return position;
    });
  });
}

function renderTableRowsAsList(rows: TableCell[][], columnGroups: ColumnRange[], context: MarkdownContext): string {
  const isKo = context.locale === 'ko';
  const rowLabel = isKo ? '행' : 'Row';
  const columnLabel = isKo ? '열' : 'Column';
  const headers = isKo
    ? { row: '행 머리글', col: '열 머리글', rowgroup: '행 그룹 머리글', colgroup: '열 그룹 머리글', auto: '머리글' }
    : {
        row: 'Row header',
        col: 'Column header',
        rowgroup: 'Row group header',
        colgroup: 'Column group header',
        auto: 'Header',
      };
  const linkedHeaderLabel = isKo ? '연결된 머리글' : 'Associated headers';
  const positionedRows = positionTableCells(rows);
  const headerPositions = new Map<string, string>();
  for (const cells of positionedRows) {
    for (const { element, row, column } of cells) {
      const id = element.tagName === 'th' ? attribute(element, 'id') : undefined;
      if (id && !headerPositions.has(id)) headerPositions.set(id, `${rowLabel} ${row} ${columnLabel} ${column}`);
    }
  }
  const lines: string[] = [];
  for (const [index, cells] of positionedRows.entries()) {
    const row = index + 1;
    if (cells.length === 0) continue;
    lines.push(`* **${rowLabel} ${row}**`);
    for (const cell of cells) {
      const { column } = cell;
      const lastColumn = column + cell.columns - 1;
      const lastRow = row + cell.rows - 1;
      const location = [`${columnLabel} ${column}${column < lastColumn ? `–${lastColumn}` : ''}`];
      if (row < lastRow) {
        location.push(`${rowLabel} ${row}–${lastRow}`);
      }
      if (cell.element.tagName === 'th') {
        const scope = attribute(cell.element, 'scope')?.trim().toLowerCase();
        if (scope === 'rowgroup') {
          const range = row < cell.rowGroupEnd ? `${row}–${cell.rowGroupEnd}` : row;
          location.push(`${headers.rowgroup} ${rowLabel} ${range}`);
        } else if (scope === 'colgroup') {
          const group = columnGroups.find(range => range.start <= column && column <= range.end);
          const range = group && column < group.end ? `${column}–${group.end}` : column;
          location.push(`${headers.colgroup} ${columnLabel} ${range}`);
        } else {
          location.push(scope === 'row' || scope === 'col' ? headers[scope] : headers.auto);
        }
      }
      const relatedHeaders = attribute(cell.element, 'headers')
        ?.split(/[\t\n\f\r ]+/)
        .map(id => headerPositions.get(id))
        .filter(Boolean);
      if (relatedHeaders?.length) location.push(`${linkedHeaderLabel} ${relatedHeaders.join(', ')}`);
      const label = `  * **${location.join(' · ')}**`;
      const content = trimMarkdownBlock(renderMarkdownChildren(cell.inline ?? cell.element, context));
      if (cell.inline || !content) {
        lines.push(content ? `${label} ${content}` : label);
      } else {
        lines.push(label, '', ...content.split('\n').map(line => (line ? `    ${line}` : '')));
      }
    }
  }
  return lines.join('\n');
}

function containsTable(element: HtmlElement): boolean {
  return element.childNodes.some(
    child => defaultTreeAdapter.isElementNode(child) && (child.tagName === 'table' || containsTable(child))
  );
}

// Supported authoring formats: headings (normalized to h3), paragraphs, breaks,
// emphasis, links/images, nested lists, tables, blockquotes and inline/fenced code.
// Unknown elements keep their text; no source element or attribute is serialized.
function renderMarkdownNode(node: HtmlNode, context: MarkdownContext): MarkdownPart | MarkdownPart[] {
  if (defaultTreeAdapter.isTextNode(node)) return markdownText(node.value);
  if (!defaultTreeAdapter.isElementNode(node)) return '';
  const tag = node.tagName;
  // Markdown headings, emphasis and link labels cannot contain fenced blocks.
  // Keep code protected as an inline span even when stored HTML is misnested.
  if (context.mode) {
    if (tag === 'pre') return { inlineCode: codeText(node) };
    if (htmlBlockTags.has(tag) || /^h[1-6]$/.test(tag) || ['ol', 'ul', 'li', 'blockquote'].includes(tag)) {
      return [' ', ...node.childNodes.flatMap<MarkdownPart>(child => renderMarkdownNode(child, context)), ' '];
    }
  }
  const inlineContext = context.mode ? context : ({ ...context, mode: 'inline' } as const);
  switch (tag) {
    case 'script':
    case 'style':
    case 'template':
      return '';
    case 'ol':
    case 'ul':
      return renderMarkdownList(node, context);
    case 'table':
      return context.mode
        ? node.childNodes.flatMap<MarkdownPart>(child => renderMarkdownNode(child, context))
        : renderMarkdownTable(node, context);
    case 'pre': {
      const text = codeText(node).replace(/\n$/, '');
      const fence = codeDelimiter(text, 3);
      return `\n\n${fence}\n${text}\n${fence}\n\n`;
    }
    case 'code':
      return { inlineCode: codeText(node) };
    case 'a': {
      const raw = attribute(node, 'href');
      const href = raw && (context.mentionUrls?.get(raw) ?? raw);
      if (!context.mode && containsTable(node)) {
        const body = trimMarkdownBlock(renderMarkdownChildren(node, context));
        const content = [externalMarkdownLink(href), body].filter(Boolean).join('\n\n');
        return `\n\n${content}\n\n`;
      }
      const destination = markdownDestination(href, context.mode === 'table');
      return destination
        ? `[${renderMarkdownChildren(node, inlineContext)}](${destination})`
        : node.childNodes.flatMap<MarkdownPart>(child => renderMarkdownNode(child, context));
    }
    case 'img': {
      const alt = markdownText(attribute(node, 'alt') ?? '');
      const destination = markdownDestination(attribute(node, 'src'), context.mode === 'table');
      return destination ? `![${alt}](${destination})` : alt;
    }
    case 'br':
      // A heading is one line; a break inside it would push the rest out as a paragraph.
      return context.mode === 'heading' ? ' ' : '\\\n';
    case 'blockquote':
      return `\n\n${trimMarkdownBlock(renderMarkdownChildren(node, context))
        .split('\n')
        .map(line => (line ? `> ${line}` : '>'))
        .join('\n')}\n\n`;
    case 'strong':
    case 'b':
      return markdownEmphasis('**', renderMarkdownChildren(node, inlineContext));
    case 'em':
    case 'i':
      return markdownEmphasis('*', renderMarkdownChildren(node, inlineContext));
    case 'td':
    case 'th':
      return `${renderMarkdownChildren(node, context)} `;
    default:
      if (/^h[1-6]$/.test(tag))
        return `\n\n### ${trimMarkdownBlock(renderMarkdownChildren(node, { ...context, mode: 'heading' }))}\n\n`;
      if (htmlBlockTags.has(tag)) {
        return `\n\n${trimMarkdownBlock(renderMarkdownChildren(node, context))}\n\n`;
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

type AboutSection = { title: string; description: string };

export function buildAboutMarkdown({
  locale,
  title,
  subtitle,
  sections,
  contact,
}: {
  locale: PublicLocale;
  title: string;
  subtitle: string;
  sections: readonly AboutSection[];
  contact: AboutSection & { link: { title: string; url: string } };
}): string {
  const lines = [
    `# ${markdownText(title)}`,
    '',
    `Canonical URL: ${absolutePublicUrl(locale, '/about')}`,
    '',
    markdownText(subtitle),
  ];
  for (const section of [...sections, contact]) {
    lines.push('', `## ${markdownText(section.title)}`, '', markdownText(section.description));
  }
  lines.push(
    '',
    externalMarkdownLink(contact.link.url, contact.link.title) ?? '',
    '',
    `- [${locale === 'ko' ? '홈으로 가기' : 'Home'}](${absolutePublicUrl(locale, '')})`
  );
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
    [locale === 'ko' ? '고른 이유' : 'Why we picked it', alternative.reason],
    [locale === 'ko' ? '차이점' : 'How it differs', alternative.difference],
  ];
  for (const [label, value] of fields) {
    if (value) lines.push(`  - **${label}:** ${markdownText(value, { keepNonBreakingSpaces: true })}`);
  }
  return lines;
}

export function buildDiscontinuationNoticeMarkdown({
  locale,
  notice,
  title,
  endedOn,
  officialNotice,
  successor,
  unconfirmed,
  alternatives,
}: {
  locale: PublicLocale;
  notice: DiscontinuationNotice;
  title: string;
  endedOn: string;
  officialNotice: string;
  successor: string;
  unconfirmed: string;
  alternatives: string;
}) {
  const productLink = (product: { slug: string; name: string }) =>
    `[${markdownText(product.name)}](<${absolutePublicUrl(locale, `/products/${encodeURIComponent(product.slug)}`)}>)`;
  const lines = [
    `# ${markdownText(title)}`,
    '',
    `${endedOn}: ${notice.endedOn}`,
    '',
    externalMarkdownLink(notice.officialUrl, officialNotice) ?? '',
    '',
    `## ${successor}`,
    '',
    notice.successor ? productLink(notice.successor) : unconfirmed,
  ];
  if (notice.alternatives.length) {
    lines.push('', `## ${alternatives}`, '', ...notice.alternatives.map(product => `- ${productLink(product)}`));
  }
  return lines.join('\n');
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
    links?: Array<{ title?: string | null; url: string; role?: ProductLinkRole | null; isPrimary?: boolean }>;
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
    lines.push('', `Tags: ${product.tags.map(t => markdownText(getLocalizedTag(t.name, locale))).join(', ')}`);
  }

  if (product.description) {
    lines.push(
      '',
      isKo ? '## 서비스 소개' : '## Overview',
      '',
      productDescriptionToMarkdown(product.description, locale)
    );
  }

  if (product.features && product.features.length > 0) {
    lines.push('', isKo ? '## 주요 기능' : '## Features', '');
    for (const feat of product.features) {
      const emojiPrefix = feat.emoji ? `${feat.emoji} ` : '';
      const summaryText = feat.summary ? `: ${markdownText(feat.summary)}` : '';
      lines.push(`- ${emojiPrefix}**${markdownText(feat.name)}**${summaryText}`);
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
    ?.map(({ url, title, role }) => {
      const address = safeUrl(url) ?? url;
      const label = getProductLinkLabel({ title: title ?? '', role, displayLink: address, link: address }, locale);
      return externalMarkdownLink(url, label);
    })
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
    `[${isKo ? '최근 7일 추천 순위 보기' : 'View the last 7 days'}](${absolutePublicUrl(locale, '/ranking/recent')})`,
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

export function buildRecentRankingMarkdown({
  locale,
  title,
  period,
  entries,
  empty,
  back,
  formatVotes,
}: {
  locale: PublicLocale;
  title: string;
  period: string;
  entries: { product: { name: string; slug: string; summary?: string | null }; voteCount: number }[];
  empty: string;
  back: string;
  formatVotes: (count: number) => string;
}): string {
  const lines = [
    `# ${markdownText(title)}`,
    '',
    `Canonical URL: ${absolutePublicUrl(locale, '/ranking/recent')}`,
    '',
    escapeMarkdown(period),
    '',
    `[${markdownText(back)}](${absolutePublicUrl(locale, '/ranking')})`,
    '',
  ];
  if (entries.length === 0) lines.push(markdownText(empty));
  entries.forEach(({ product, voteCount }, index) => {
    const destination = markdownDestination(absolutePublicUrl(locale, `/products/${encodeURIComponent(product.slug)}`));
    const name = markdownText(product.name);
    const link = destination ? `[${name}](${destination})` : name;
    const summary = product.summary ? ` — ${markdownText(product.summary)}` : '';
    lines.push(`${index + 1}. ${link} — ${markdownText(formatVotes(voteCount))}${summary}`);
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
  columns: readonly [ComparisonColumn | null, ComparisonColumn | null];
  formatLabel: (key: ComparisonLabelKey) => string;
  formatShared: (name: string) => string;
}): string {
  const { locale, product1, product2, columns, formatLabel, formatShared } = params;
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
    product1.description ? productDescriptionToMarkdown(product1.description, locale) : '',
    '',
    `## 2. [${markdownText(product2.name)}](${absolutePublicUrl(locale, `/products/${product2.slug}`)})`,
    '',
    product2.summary ? markdownText(product2.summary) : '',
    '',
    product2.description ? productDescriptionToMarkdown(product2.description, locale) : '',
  ];

  const isKo = locale === 'ko';
  const names = `${markdownText(product1.name)} | ${markdownText(product2.name)}`;
  const joinCell = (values: readonly string[], empty: string) => (values.length ? values.join('<br>') : empty);
  const formatFeature = ({ name, summary }: { name: string; summary?: string | null }) =>
    summary ? `**${markdownText(name)}** — ${markdownText(summary)}` : `**${markdownText(name)}**`;
  const [first, second] = columns;

  // With one side unread, an empty cell would read as a service without drawbacks or features.
  if (first && second) {
    const unconfirmed = markdownText(formatLabel('unconfirmed'));
    for (const kind of ['recommend', 'regret'] as const) {
      if (!first.fit[kind].length && !second.fit[kind].length) continue;
      const [left, right] = [first, second].map(column =>
        joinCell(
          column.fit[kind].map(point => markdownText(point)),
          unconfirmed
        )
      );
      lines.push(
        '',
        `## ${markdownText(formatLabel(kind))}`,
        '',
        `| ${names} |`,
        '| --- | --- |',
        `| ${left} | ${right} |`
      );
    }
  } else {
    lines.push(
      '',
      isKo
        ? '어울리는 경우, 아쉬운 점, 등록된 기능을 불러오지 못했습니다.'
        : 'Could not load who each service suits, drawbacks, and listed features.'
    );
  }

  const criterionRows = comparisonFeatureRows(product1.featureComparison, product2.featureComparison);
  const registered = first && second && registeredFeatureRows(first.features, second.features, criterionRows);
  const hasTable = Boolean(registered && (registered.oneSided || registered.different.length));

  if (criterionRows === null) {
    lines.push('', isKo ? '기능 비교를 불러오지 못했습니다.' : 'Feature comparison is unavailable.');
  }
  if (criterionRows?.length || hasTable || registered?.same) {
    lines.push('', isKo ? '## 기능 비교' : '## Feature comparison');
  }
  if (criterionRows?.length) {
    const unconfirmed = isKo ? '미확인' : 'Unconfirmed';
    lines.push(
      '',
      `| ${isKo ? '비교 기준' : 'Criterion'} | ${names} |`,
      '| --- | --- | --- |',
      ...criterionRows.map(
        row =>
          `| **${markdownText(row.label)}**<br>${markdownText(row.definition)} | ${joinCell(row.left.map(formatFeature), unconfirmed)} | ${joinCell(row.right.map(formatFeature), unconfirmed)} |`
      )
    );
  }
  if (registered && hasTable) {
    const { oneSided, different } = registered;
    const describe = ({ summary }: { summary?: string | null }) => markdownText(summary || formatLabel('available'));
    lines.push('', `| ${markdownText(formatLabel('features'))} | ${names} |`, '| --- | --- | --- |');
    if (oneSided) {
      const label = `**${markdownText(formatLabel(oneSided.label))}**<br>${markdownText(formatLabel('onlyOneSideNote'))}`;
      const empty = markdownText(formatLabel(oneSided.emptyLabel));
      lines.push(
        `| ${label} | ${joinCell(oneSided.left.map(formatFeature), empty)} | ${joinCell(oneSided.right.map(formatFeature), empty)} |`
      );
    }
    lines.push(
      ...different.map(
        pair => `| **${markdownText(formatShared(pair.name))}** | ${describe(pair.left)} | ${describe(pair.right)} |`
      )
    );
  }
  if (registered?.same) {
    const { label, features } = registered.same;
    lines.push(
      '',
      `### ${markdownText(formatLabel(label))}`,
      '',
      ...features.map(feature => `- ${formatFeature(feature)}`)
    );
  }

  return lines.join('\n');
}

export function buildSameServiceCompareMarkdown({
  locale,
  canonicalUrl,
  product,
  title,
  description,
  alternatives,
}: {
  locale: PublicLocale;
  canonicalUrl: string;
  product: { slug: string };
  title: string;
  description: string;
  alternatives: string;
}): string {
  const alternativesUrl = absolutePublicUrl(locale, `/products/${encodeURIComponent(product.slug)}/alternatives`);
  return [
    `# ${markdownText(title)}`,
    '',
    `Canonical URL: ${canonicalUrl}`,
    '',
    markdownText(description),
    '',
    `[${markdownText(alternatives)}](${alternativesUrl})`,
  ].join('\n');
}

export function buildMissingPartnerCompareMarkdown({
  locale,
  product,
  title,
  description,
  alternatives,
}: {
  locale: PublicLocale;
  product: { name: string; slug: string };
  title: string;
  description: string;
  alternatives: string;
}): string {
  const productUrl = absolutePublicUrl(locale, `/products/${encodeURIComponent(product.slug)}`);
  return [
    `# ${markdownText(title)}`,
    '',
    markdownText(description),
    '',
    `- [${markdownText(product.name)}](${productUrl})`,
    `- [${markdownText(alternatives)}](${productUrl}/alternatives)`,
  ].join('\n');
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
  locale: PublicLocale;
  magazine: {
    id?: string;
    title: string;
    slug: string;
    body?: string | null;
    publishedAt?: Date | string | null;
    authorName?: string | null;
  };
  featuredProducts?: {
    title: string;
    products: readonly { id?: string; name: string; slug: string }[];
  };
}): string {
  const { locale, magazine, featuredProducts } = params;
  const canonicalUrl = magazineCanonicalUrl(magazine.slug);

  const lines: string[] = [`# ${markdownText(magazine.title)}`, '', `Canonical URL: ${canonicalUrl}`];

  if (magazine.authorName) {
    lines.push(`Author: ${markdownText(magazine.authorName)}`);
  }

  if (magazine.publishedAt) {
    const dateStr =
      typeof magazine.publishedAt === 'string' ? magazine.publishedAt : magazine.publishedAt.toISOString();
    lines.push(`Date: ${dateStr}`);
  }

  if (magazine.body) {
    const mentionUrls = new Map<string, string>();
    for (const product of featuredProducts?.products ?? []) {
      if (magazine.id && product.id)
        mentionUrls.set(
          productMentionHref(magazine.id, product.id),
          absolutePublicUrl(locale, `/products/${encodeURIComponent(product.slug)}`)
        );
    }
    lines.push('', trimMarkdownBlock(renderMarkdownChildren(parseFragment(magazine.body), { locale, mentionUrls })));
  }

  if (featuredProducts?.products.length) {
    lines.push('', `## ${markdownText(featuredProducts.title)}`, '');
    for (const { name, slug } of featuredProducts.products) {
      const url = absolutePublicUrl(locale, `/products/${encodeURIComponent(slug)}`);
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
    `- [Sitemap](${PUBLIC_ORIGIN}/sitemap.xml)`,
    `- [llms.txt](${PUBLIC_ORIGIN}/llms.txt)`,
  ];

  return lines.join('\n');
}
