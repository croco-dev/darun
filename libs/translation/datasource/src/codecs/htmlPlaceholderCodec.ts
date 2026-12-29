import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { randomBytes } from 'node:crypto';

/** Text between two fixed tokens. Words may cross fixed tokens only inside the same element and sentence. */
interface TextRegion {
  container: number;
  firstSentence: number;
  lastSentence: number;
}

export interface HtmlCodecResult {
  encodedText: string;
  placeholders: Map<string, string>;
  tokenOrder: string[];
  /** Names and numbers that may follow English word order, with the place they came from. */
  movableTokens: Map<string, { container: number; sentence: number }>;
  /** Indexed by the number of fixed tokens that precede the region. */
  regions: TextRegion[];
  months: Array<{ container: number; sentence: number; month: number }>;
  altSlots: Array<{ start: string; end: string; format: 'html' | 'markdown' }>;
}
interface DocumentOptions {
  /** Product descriptions emphasize service names with `<code>`, so Korean text inside it is translatable. */
  koreanCode?: boolean;
}
interface MarkdownNode {
  type: string;
  children?: MarkdownNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  [key: string]: unknown;
}
type Span = { start: number; end: number };
type EditableSpan = Span & { container: number; format?: 'html' | 'markdown'; unquoted?: boolean; text?: string };
const markdown = unified().use(remarkParse);

const FIXED_TEXT = /⟦[^⟧]*⟧|&(?:#[xX][\da-fA-F]+|#\d+|[a-zA-Z][\da-zA-Z]+);|https?:\/\/[^\s<>]+|\r?\n[ \t]*|\\[\s\S]/;
// A range or list can name `월` only once, as in `8~9월`.
const MONTH =
  /(?<!\d)(?<!\d[.,:/%~～∼-])((?:(?:1[0-2]|0?[1-9])(?: ?[~～∼] ?|[·ㆍ・–-])){0,11}(?:1[0-2]|0?[1-9])월(?!요일|드|간))/;
const AMOUNT = /[$€£¥₩]?\d+(?:[.,:/%-]\d+)*%?/;
const LATIN_WORD = /[A-Za-z][A-Za-z\d]*(?:(?:[._/+:-]|&amp;|&(?![#\da-zA-Z]+;))[A-Za-z\d]+)*/;
// A multi-word name or a number with its unit is one token, so reordering cannot split it.
const MOVABLE_TEXT = new RegExp(
  `(?:${AMOUNT.source})?${LATIN_WORD.source}(?: (?!https?://)${LATIN_WORD.source})*|${AMOUNT.source}`
);
const SENTENCE_STOP = /[.!?。…]+/;
const TEXT_PARTS = new RegExp(
  `(${FIXED_TEXT.source})|${MONTH.source}|(${MOVABLE_TEXT.source})|${SENTENCE_STOP.source}`,
  'g'
);
const ENTITY = /&(?:#[xX][\da-fA-F]+|#\d+|[a-zA-Z][\da-zA-Z]+);/g;
// Straight quotes open and close alike; an apostrophe between letters is neither.
const STRAIGHT_QUOTE = /"|(?<![A-Za-z])'|'(?![A-Za-z])/g;
const CLOSING_MARK = /["'”’)\]」』》〉】]/;
const OPENING_MARK = /[“‘([「『《〈【]/;
const ABBREVIATION = /\b(?:Inc|Co|Corp|Ltd|vs|No)$/;
// Zero-width, so an entity or escape can be replaced without moving any offset.
const FILLER = '\u2060';
const LINE_BREAK = /[\r\n]|<br/i;
const MONTH_NAMES = [
  'Jan(?:uary)?',
  'Feb(?:ruary)?',
  'Mar(?:ch)?',
  'Apr(?:il)?',
  'May',
  'June?',
  'July?',
  'Aug(?:ust)?',
  'Sept?(?:ember)?',
  'Oct(?:ober)?',
  'Nov(?:ember)?',
  'Dec(?:ember)?',
];
const TRANSLATED_MONTH = new RegExp(`\\b(?:${MONTH_NAMES.map(name => `(${name})`).join('|')})\\b|${MONTH.source}`, 'g');

function monthNumbers(text: string): number[] {
  return Array.from(text.matchAll(/\d+/g), ([digits]) => Number(digits));
}

function markdownHtmlFragment(source: string, document: MarkdownNode) {
  const fragments: string[] = [];
  let cursor = 0;
  // Only Markdown HTML nodes can open/close HTML regions; escaped tags and code literals cannot.
  const collectHtml = (node: MarkdownNode) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (node.type === 'html' && start !== undefined && end !== undefined) {
      fragments.push(' '.repeat(start - cursor), source.slice(start, end));
      cursor = end;
    } else if (node.children) for (const child of node.children) collectHtml(child);
  };
  collectHtml(document);
  fragments.push(' '.repeat(source.length - cursor));
  return parseFragment(fragments.join(''), { sourceCodeLocationInfo: true });
}

function protectedHtmlRanges(source: string, document: MarkdownNode): Span[] {
  const ranges: Span[] = [];
  const walk = (node: DefaultTreeAdapterMap['node']) => {
    if ('tagName' in node && ['script', 'style', 'pre', 'code'].includes(node.tagName) && node.sourceCodeLocation) {
      ranges.push({
        start: node.sourceCodeLocation.startOffset,
        end: node.sourceCodeLocation.endOffset,
      });
    } else if ('childNodes' in node) for (const child of node.childNodes) walk(child);
  };
  walk(markdownHtmlFragment(source, document));
  return ranges;
}

function referenceRanges(document: MarkdownNode): Span[] {
  const start = document.position?.start.offset;
  const end = document.position?.end.offset;
  if (
    (document.type === 'linkReference' || document.type === 'imageReference') &&
    start !== undefined &&
    end !== undefined
  )
    return [{ start, end }];
  return (document.children ?? []).flatMap(referenceRanges);
}

function closedCodeElements(source: string) {
  const document = markdown.parse(source) as MarkdownNode;
  const references = referenceRanges(document);
  const elements: Array<{ tags: number[]; korean: boolean }> = [];
  const walk = (node: DefaultTreeAdapterMap['node']) => {
    if (!('tagName' in node)) {
      if ('childNodes' in node) for (const child of node.childNodes) walk(child);
      return;
    }
    if (['script', 'style', 'pre'].includes(node.tagName)) return;
    const { startTag, endTag } = node.sourceCodeLocation ?? {};
    if (node.tagName !== 'code' || !startTag || !endTag) {
      for (const child of node.childNodes) walk(child);
      return;
    }
    const content = source.slice(startTag.endOffset, endTag.startOffset).replace(/<[^>]*>/g, '');
    elements.push({
      tags: [startTag.startOffset + 1, endTag.startOffset + 2],
      // A Markdown reference label must stay equal to its definition.
      korean:
        /\p{Script=Hangul}/u.test(content) &&
        !references.some(({ start, end }) => start >= startTag.endOffset && end <= endTag.startOffset),
    });
  };
  walk(markdownHtmlFragment(source, document));
  return elements;
}

/**
 * Renames `<code>` around Korean text to an ordinary tag of the same length, so parsing no longer protects it
 * while every offset still matches. The source alone decides which elements qualify: English names have no Korean.
 */
function exposeKoreanCode(source: string, document = source): string {
  const exposed = closedCodeElements(source);
  const elements = closedCodeElements(document);
  if (elements.length !== exposed.length) throw new Error('Translation changed code element structure');
  return elements
    .filter((_element, index) => exposed[index]?.korean)
    .flatMap(({ tags }) => tags)
    .reduce((renamed, start) => `${renamed.slice(0, start)}name${renamed.slice(start + 'code'.length)}`, document);
}

/** Implicit link/image labels also name their definition. Freeze that name before translating the label. */
function explicitLinkReferences(source: string): string {
  const edits: Array<Span & { text: string }> = [];
  const document = markdown.parse(source) as MarkdownNode;
  const protectedRanges = protectedHtmlRanges(source, document);
  const walk = (node: MarkdownNode) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (
      (node.type === 'linkReference' || node.type === 'imageReference') &&
      (node.referenceType === 'collapsed' || node.referenceType === 'shortcut') &&
      start !== undefined &&
      end !== undefined
    ) {
      if (protectedRanges.some(range => start >= range.start && end <= range.end)) return;
      const collapsed = node.referenceType === 'collapsed';
      const label = source.slice(start + (node.type === 'imageReference' ? 2 : 1), end - (collapsed ? 3 : 1));
      edits.push({ start: end - (collapsed ? 2 : 0), end, text: `[${label}]` });
    } else if (node.children) for (const child of node.children) walk(child);
  };
  walk(document);
  let cursor = 0;
  let explicit = '';
  for (const edit of edits) {
    explicit += source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return explicit + source.slice(cursor);
}

function editableSpans(source: string): EditableSpan[] {
  const spans: EditableSpan[] = [];
  let containers = 0;
  const document = markdown.parse(source) as MarkdownNode;
  const protectedRanges = protectedHtmlRanges(source, document);
  const htmlText = (fragment: string, offset: number) => {
    const walk = (node: DefaultTreeAdapterMap['node'], container: number, protectedParent = false) => {
      const location = node.sourceCodeLocation;
      const tag = 'tagName' in node ? node.tagName : '';
      const protectedNode = protectedParent || ['script', 'style', 'pre', 'code'].includes(tag);
      if (node.nodeName === '#text' && location && !protectedNode) {
        spans.push({
          start: offset + location.startOffset,
          end: offset + location.endOffset,
          container,
        });
      }
      const attribute =
        'tagName' in node && node.tagName === 'img' ? node.sourceCodeLocation?.attrs?.['alt'] : undefined;
      if (attribute && !protectedNode) {
        const raw = fragment.slice(attribute.startOffset, attribute.endOffset);
        const equals = raw.indexOf('=');
        if (equals !== -1) {
          const valueStart = equals + 1 + (raw.slice(equals + 1).match(/^[\t\n\f\r ]*/)?.[0].length ?? 0);
          const quoted = raw[valueStart] === '"' || raw[valueStart] === "'";
          const start = offset + attribute.startOffset + valueStart + (quoted ? 1 : 0);
          const end = offset + attribute.endOffset - (quoted ? 1 : 0);
          const text = 'attrs' in node ? node.attrs.find(attr => attr.name === 'alt')?.value : undefined;
          if (text?.trim())
            spans.push({ start, end, container: ++containers, format: 'html', unquoted: !quoted, text });
        }
      }
      if ('childNodes' in node) {
        const children = ++containers;
        for (const child of node.childNodes) walk(child, children, protectedNode);
      }
    };
    walk(parseFragment(fragment, { sourceCodeLocationInfo: true }), containers);
  };
  const walk = (node: MarkdownNode, container: number) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    // Inline HTML tags and their text are separate Markdown nodes; the whole HTML range owns both.
    if (
      start !== undefined &&
      end !== undefined &&
      protectedRanges.some(range => start >= range.start && end <= range.end)
    )
      return;
    if (node.type === 'text' && start !== undefined && end !== undefined) spans.push({ start, end, container });
    else if ((node.type === 'image' || node.type === 'imageReference') && start !== undefined && end !== undefined) {
      // Parser-selected image nodes own the label; escaped/nested brackets stay inside that label.
      let depth = 1;
      for (let index = start + 2; index < end; index++) {
        if (source[index] === '\\') index++;
        else if (source[index] === '[') depth++;
        else if (source[index] === ']' && --depth === 0) {
          if (typeof node['alt'] === 'string' && node['alt'].trim())
            spans.push({
              start: start + 2,
              end: index,
              container: ++containers,
              format: 'markdown',
              text: node['alt'],
            });
          break;
        }
      }
    } else if (node.type === 'html' && start !== undefined && end !== undefined)
      htmlText(source.slice(start, end), start);
    else if (node.children) {
      let children = ++containers;
      for (const child of node.children) {
        // Markdown keeps `<b>`, its text and `</b>` as siblings, so each tag starts another container.
        if (child.type === 'html') children = ++containers;
        walk(child, children);
      }
    }
  };
  walk(document, containers);
  return spans.sort((a, b) => a.start - b.start);
}

/** Offsets of the punctuation that ends a sentence, including punctuation followed by an encoded space or quote. */
function sentenceStops(text: string): Set<number> {
  const readable = text
    .replace(ENTITY, entity => {
      const node = parseFragment(entity).childNodes[0];
      const character = node && 'value' in node ? node.value.charAt(0) : '&';
      return character.padEnd(entity.length, FILLER);
    })
    .replace(/\\(?=[!-/:-@[-`{-~])/g, FILLER);
  const openingQuotes = new Set<number>();
  const quoteCounts = new Map<string, number>();
  for (const { 0: quote, index } of readable.matchAll(STRAIGHT_QUOTE)) {
    const count = quoteCounts.get(quote) ?? 0;
    if (count % 2 === 0) openingQuotes.add(index!);
    quoteCounts.set(quote, count + 1);
  }

  const stops = new Set<number>();
  for (const { 0: mark, index } of readable.matchAll(new RegExp(SENTENCE_STOP.source, 'g'))) {
    const start = index!;
    const before = readable.slice(Math.max(0, start - 5), start).replace(/\u2060+$/, '');
    let next = start + mark.length;
    let opened = false;
    while (next < text.length && (readable[next] === FILLER || CLOSING_MARK.test(readable[next]!))) {
      opened ||= openingQuotes.has(next);
      next++;
    }
    const attached = next === start + mark.length;
    const following = readable[next] ?? ' ';
    if (mark === '.' && ABBREVIATION.test(before)) continue;
    if (
      opened ||
      /\s/.test(following) ||
      OPENING_MARK.test(following) ||
      // Korean predicates end with these syllables, so a missing space still separates two sentences.
      (attached && /[다요까죠]$/.test(before) && /[가-힣A-Za-z\d]/.test(following))
    )
      stops.add(start);
  }
  return stops;
}

export function encodeHtml(source: string, { koreanCode = false }: DocumentOptions = {}): HtmlCodecResult {
  source = explicitLinkReferences(source);
  const syntax = koreanCode ? exposeKoreanCode(source) : source;
  let nonce: string;
  do {
    nonce = randomBytes(8).toString('hex');
  } while (source.includes(`⟦HTML_${nonce}_`));
  const placeholders = new Map<string, string>();
  const tokenOrder: string[] = [];
  const altSlots: HtmlCodecResult['altSlots'] = [];
  const movableTokens: HtmlCodecResult['movableTokens'] = new Map();
  const regions: TextRegion[] = [];
  const months: HtmlCodecResult['months'] = [];
  let sentence = 0;
  const addToken = (value: string, suffix = '') => {
    const token = `⟦HTML_${nonce}_${tokenOrder.length}${suffix}⟧`;
    placeholders.set(token, value);
    tokenOrder.push(token);
    return token;
  };
  const protect = (value: string, boundary = false) => {
    if (LINE_BREAK.test(value)) sentence++;
    return value || boundary ? addToken(value) : '';
  };
  const openRegion = (container: number) => {
    const region = { container, firstSentence: sentence, lastSentence: sentence };
    regions[tokenOrder.length - movableTokens.size] = region;
    return region;
  };
  // Syntax comes from parser offsets, not a tag regex (which fails on quoted '>').
  // Entities, literal token-shaped text, URLs, existing Latin names/codes and numbers are immutable.
  const protectText = (text: string, container: number) => {
    const stops = sentenceStops(text);
    let region = openRegion(container);
    return text.replace(TEXT_PARTS, (part, fixed?: string, month?: string, movable?: string, offset = 0) => {
      if (fixed !== undefined) {
        const token = protect(fixed);
        if (stops.has(fixed.startsWith('\\') ? offset + 1 : offset)) sentence++;
        region = openRegion(container);
        return token;
      }
      if (movable !== undefined) {
        const token = addToken(movable, '_TEXT');
        movableTokens.set(token, { container, sentence });
        return token;
      }
      if (month !== undefined)
        months.push(...monthNumbers(month).map(number => ({ container, sentence, month: number })));
      else if (stops.has(offset)) region.lastSentence = ++sentence;
      return part;
    });
  };
  let cursor = 0;
  let encodedText = '';
  for (const span of editableSpans(syntax)) {
    if (span.start < cursor) continue;
    encodedText += protect(source.slice(cursor, span.start));
    const start = span.format ? protect(span.unquoted ? '"' : '', true) : '';
    encodedText += start;
    encodedText += protectText(span.text ?? source.slice(span.start, span.end), span.container);
    if (span.format) {
      const end = protect(span.unquoted ? '"' : '', true);
      encodedText += end;
      altSlots.push({ start, end, format: span.format });
    }
    cursor = span.end;
  }
  encodedText += protect(source.slice(cursor));
  return { encodedText, placeholders, tokenOrder, movableTokens, regions, months, altSlots };
}

function escapeAlternativeText(text: string, format: 'html' | 'markdown'): string {
  // Both document forms ultimately reach an HTML renderer. Markdown backslashes alone do not protect tags there.
  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (format === 'html')
    return text.replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\r/g, '&#13;').replace(/\n/g, '&#10;');
  return text
    .replace(/[\\`*_[\]{}()#+.!-]/g, '\\$&')
    .replace(/\r/g, '&#13;')
    .replace(/\n/g, '&#10;');
}

function assertTokenPlacement(encodedText: string, encoded: HtmlCodecResult): void {
  const { tokenOrder, movableTokens, regions } = encoded;
  const tokens: string[] = encodedText.match(/⟦HTML_[^⟧]*⟧/g) ?? [];
  const received = new Set(tokens);
  if (tokens.length !== tokenOrder.length || tokenOrder.some(token => !received.has(token)))
    throw new Error('HTML placeholder count mismatch');
  const fixedOrder = tokenOrder.filter(token => !movableTokens.has(token));
  const lastSentences = new Map<number, number>();
  let fixedCount = 0;
  for (const token of tokens) {
    const origin = movableTokens.get(token);
    if (!origin) {
      if (token !== fixedOrder[fixedCount++]) throw new Error('HTML placeholder order mismatch');
      continue;
    }
    const region = regions[fixedCount];
    if (
      region?.container !== origin.container ||
      origin.sentence < Math.max(region.firstSentence, lastSentences.get(origin.container) ?? 0) ||
      origin.sentence > region.lastSentence
    )
      throw new Error('HTML placeholder order mismatch');
    lastSentences.set(origin.container, origin.sentence);
  }
}

/** Each source sentence needs its own months, in sentence order and where that sentence can be. */
function assertMonths(encodedText: string, { movableTokens, regions, months }: HtmlCodecResult): void {
  if (!months.length) return;
  type Mention = { month: number; firstSentence: number; lastSentence: number };
  const mentions = new Map<number, Mention[]>();
  const reached = new Map<number, number>();
  let fixedCount = 0;
  for (const part of encodedText.split(/(⟦HTML_[^⟧]*⟧)/)) {
    const moved = movableTokens.get(part);
    if (moved) {
      reached.set(moved.container, moved.sentence);
      for (const mention of mentions.get(moved.container) ?? [])
        mention.lastSentence = Math.min(mention.lastSentence, moved.sentence);
      continue;
    }
    if (part.startsWith('⟦HTML_')) {
      fixedCount++;
      continue;
    }
    const region = regions[fixedCount];
    if (!region) continue;
    for (const match of part.matchAll(TRANSLATED_MONTH)) {
      const name = match.slice(1, 1 + MONTH_NAMES.length).findIndex(value => value !== undefined);
      const numbers = name === -1 ? monthNumbers(match[0]) : [name + 1];
      const added = numbers.map(month => ({
        month,
        firstSentence: Math.max(region.firstSentence, reached.get(region.container) ?? 0),
        lastSentence: region.lastSentence,
      }));
      mentions.set(region.container, [...(mentions.get(region.container) ?? []), ...added]);
    }
  }

  const progress = new Map<number, { sentence: number; from: number; used: number }>();
  const checked = new Set<string>();
  for (const { container, sentence, month } of months) {
    const key = `${container}:${sentence}:${month}`;
    if (checked.has(key)) continue;
    checked.add(key);
    const last = progress.get(container) ?? { sentence, from: 0, used: 0 };
    const from = last.sentence === sentence ? last.from : last.used;
    const found = (mentions.get(container) ?? []).findIndex(
      (mention, index) =>
        index >= from &&
        mention.month === month &&
        mention.firstSentence <= sentence &&
        sentence <= mention.lastSentence
    );
    if (found === -1) throw new Error('Translation changed or omitted a month');
    progress.set(container, { sentence, from, used: Math.max(last.used, found + 1) });
  }
}

export function decodeHtml(encodedText: string, encoded: HtmlCodecResult): string {
  const { placeholders, altSlots } = encoded;
  const rejectHtml = (text: string) => {
    if (/<\/?[A-Za-z!][^>]*>/.test(text)) throw new Error('Translation introduced HTML structure');
  };
  if (!placeholders.size) {
    rejectHtml(encodedText);
    if (/⟦HTML_[^⟧]*⟧/.test(encodedText)) throw new Error('Translation introduced document placeholder');
    assertTokenPlacement(encodedText, encoded);
    assertMonths(encodedText, encoded);
    return encodedText;
  }
  const nonce = [...placeholders.keys()][0]!.match(/^⟦HTML_([a-f\d]+)_/)?.[1];
  if (!nonce) throw new Error('Invalid document placeholder namespace');
  assertTokenPlacement(encodedText, encoded);
  assertMonths(encodedText, encoded);
  const boundaries = new Map<string, 'html' | 'markdown' | null>();
  for (const slot of altSlots) {
    boundaries.set(slot.start, slot.format);
    boundaries.set(slot.end, null);
  }
  let format: 'html' | 'markdown' | null = null;
  let alternativeText = '';
  let cursor = 0;
  let decoded = '';
  let outsideAlternativeText = '';
  for (const match of encodedText.matchAll(new RegExp(`⟦HTML_${nonce}_[^⟧]*⟧`, 'g'))) {
    const text = encodedText.slice(cursor, match.index);
    if (format) alternativeText += text;
    else {
      decoded += text;
      outsideAlternativeText += text;
    }
    const token = match[0];
    outsideAlternativeText += token;
    if (boundaries.has(token)) {
      if (format) {
        if (!alternativeText.trim()) throw new Error('Translation omitted image alternative text');
        decoded += escapeAlternativeText(alternativeText, format);
        alternativeText = '';
      }
      format = boundaries.get(token)!;
      decoded += placeholders.get(token)!;
    } else if (format) alternativeText += placeholders.get(token)!;
    else decoded += placeholders.get(token)!;
    cursor = match.index! + token.length;
  }
  const tail = encodedText.slice(cursor);
  rejectHtml(outsideAlternativeText + tail);
  return decoded + tail;
}

function hasText(value: unknown): boolean {
  return typeof value === 'string' && /[^\p{White_Space}\p{Default_Ignorable_Code_Point}]/u.test(value);
}

const htmlStructure = (
  node: DefaultTreeAdapterMap['node'],
  preserveText: boolean,
  protectedParent = false
): unknown => {
  const tag = 'tagName' in node ? node.tagName : '';
  const protectedNode = protectedParent || ['script', 'style', 'pre', 'code'].includes(tag);
  return {
    node: node.nodeName,
    ...('attrs' in node
      ? {
          attrs: node.attrs.map(attr =>
            tag === 'img' && attr.name === 'alt'
              ? { ...attr, value: preserveText && hasText(attr.value) ? 'label' : '' }
              : attr
          ),
        }
      : {}),
    ...('value' in node && (protectedNode || preserveText)
      ? { value: protectedNode ? node.value : hasText(node.value) }
      : {}),
    ...('data' in node ? { data: node.data } : {}),
    ...('content' in node ? { content: htmlStructure(node.content, preserveText, protectedNode) } : {}),
    ...('childNodes' in node
      ? {
          children: node.childNodes.map(child => htmlStructure(child, preserveText, protectedNode)),
        }
      : {}),
  };
};

function htmlDocumentStructure(source: string, preserveText: boolean) {
  return htmlStructure(parseFragment(source, { scriptingEnabled: false }), preserveText);
}

/** Compare parser structure, not translated words, so newly introduced Markdown cannot alter lists/quotes/links. */
export function assertDocumentStructure(
  source: string,
  translated: string,
  { preserveText = false, koreanCode = false }: DocumentOptions & { preserveText?: boolean } = {}
): void {
  const structure = (node: MarkdownNode): unknown => {
    const { position: _position, value, children, ...properties } = node;
    if (node.type === 'image' || node.type === 'imageReference') {
      if (preserveText) properties['alt'] = hasText(properties['alt']);
      else delete properties['alt'];
    }
    if (node.type === 'html') properties['html'] = htmlDocumentStructure(value as string, preserveText);
    if (node.type === 'text' && preserveText) properties['hasText'] = hasText(value);
    return {
      ...properties,
      ...(children ? { children: children.map(structure) } : {}),
    };
  };
  const explicitSource = explicitLinkReferences(source);
  const documentStructure = (input: string) => {
    const explicit = explicitLinkReferences(input);
    const document = koreanCode ? exposeKoreanCode(explicitSource, explicit) : explicit;
    // Physical newlines in an HTML attribute can change CommonMark block classification.
    // Compare both documents with only editable alt values masked, preserving all other syntax.
    let cursor = 0;
    let masked = '';
    for (const span of editableSpans(document)) {
      if (span.format !== 'html') continue;
      masked += document.slice(cursor, span.start) + (span.unquoted ? '"alt"' : 'alt');
      cursor = span.end;
    }
    return structure(markdown.parse(masked + document.slice(cursor)) as MarkdownNode);
  };
  if (JSON.stringify(documentStructure(source)) !== JSON.stringify(documentStructure(translated))) {
    throw new Error('Translation changed Markdown structure');
  }
}

export function assertProductTranslationDocument(source: string, translated: string): void {
  // The public product page also interprets the stored description as HTML.
  const structure = (document: string) =>
    JSON.stringify(htmlDocumentStructure(exposeKoreanCode(source, document), true));
  if (structure(source) !== structure(translated)) throw new Error('Translation changed product HTML structure');
  assertDocumentStructure(source, translated, { preserveText: true, koreanCode: true });
}
