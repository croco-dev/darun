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

/** A number that is neither a day nor a year. `listed` ones stand next to a month, as the 8 in `8, 9월`. */
type Count = 'listed' | 'separate';

export interface HtmlCodecResult {
  encodedText: string;
  placeholders: Map<string, string>;
  tokenOrder: string[];
  /** Names and numbers that may follow English word order, with the place they came from. */
  movableTokens: Map<string, { container: number; sentence: number; count?: Count }>;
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

// `<이름>` is text because no tag starts with Hangul, but its translation `<name>` would be a tag.
const FIXED_TEXT =
  /⟦[^⟧]*⟧|<(?=[가-힣][^<>]*>)|&(?:#[xX][\da-fA-F]+|#\d+|[a-zA-Z][\da-zA-Z]+);|https?:\/\/[^\s<>]+|\r?\n[ \t]*|\\[\s\S]/;
// A range or list can name `월` only once, as in `8~9월`.
const MONTH =
  /(?<!\d)(?<!\d[.,:/%~～∼〜-])((?:(?:1[0-2]|0?[1-9])(?: ?[~～∼〜·ㆍ・‧] ?|[–-])){0,11}(?:1[0-2]|0?[1-9])월(?!요일|드|간))/;
const AMOUNT = /[$€£¥₩]?\d+(?:[.,:/%-]\d+)*%?/;
const NUMBER = String.raw`\d+(?:[.,]\d+)*(?!\d)`;
const NUMERAL = '[일이삼사오육칠팔구]';
const SPELLED_NUMBER = `${NUMERAL}*[십백천](?:${NUMERAL}|[십백천])*`;
// `만` also means "only", as in `Windows 11만 지원`. `회의`, `개선` and `원대한` are other words.
const WORD_END = '[^가-힣]|$|[이은는을를의에과와도]|까지|부터|으로|정도|입니다';
// Apart from the number, `원인` is "cause" and `개인` is "individual".
const KOREAN_COUNTER = String.raw`(?:여? ?(?:명|원|건|곳|(?:개|회(?!의)|달러)(?:[가로](?![가-힣]))?)(?=${WORD_END}|짜리|씩|대(?![한하회])|만(?![가-힣])|보다|가량|쯤|밖에)|(?:여?(?:명|원|건|곳|개|회|달러)| 명)인(?![가-힣]))`;
const MORE_DIGITS = `(?:[십백천만억조]|${NUMERAL}+(?=[십백천])| ?${NUMBER}(?=[십백천만억조]|${KOREAN_COUNTER})| ${SPELLED_NUMBER}(?=[\\d만억조]|${KOREAN_COUNTER}))`;
/** Everything that reads as one number, so a part that cannot be read keeps the rest from being converted. */
const KOREAN_AMOUNT = new RegExp(`${NUMBER}${MORE_DIGITS}*?[만억조]${MORE_DIGITS}*`);
const RANGE_MARK = '[~～∼〜–-]';
const NUMBER_GAP = String.raw`[^\S\n]*\n?[^\S\n]*`;
const NUMBER_BEFORE = new RegExp(
  // In `3~5만` the first number has no unit of its own, so neither value is certain. `제1조` is an article.
  String.raw`\d ?[~～∼〜–,·ㆍ/-] ?$|[\d.,:/%십백천만억조제]$|(?:(?:\d|${NUMERAL}|[십백천]) ?|(?<![가-힣]))[십백천만억조]${NUMBER_GAP}$`
);
const NUMBER_AFTER = new RegExp(
  String.raw`^(?:[^\S\n]*(?:\d|${SPELLED_NUMBER}(?:\d|여|${WORD_END}|${KOREAN_COUNTER}))|${NUMBER_GAP}(?:[\d.,십백천]|${NUMERAL})+[만억조])`
);
const RANGE_START = new RegExp(String.raw`(\d+)([십백천]) ?${RANGE_MARK} ?$`);
const COUNTER_AFTER = new RegExp(`^${KOREAN_COUNTER}`);
// `만족` and `만큼` are other words.
const UNIT_END = new RegExp(`^(?:여|${WORD_END})`);
const UNIT_RANGE_BEFORE = new RegExp(`[만억조] ?${RANGE_MARK} ?$`);
const UNIT_RANGE_AFTER = new RegExp(`^ ?${RANGE_MARK} ?${KOREAN_AMOUNT.source}`);
const KOREAN_SCALES: Record<string, number> = { 십: 10, 백: 100, 천: 1000, 만: 1e4, 억: 1e8, 조: 1e12 };
const ENGLISH_SCALES = [
  { name: 'trillion', size: 1e12 },
  { name: 'billion', size: 1e9 },
  { name: 'million', size: 1e6 },
];
const LATIN_WORD = /[A-Za-z][A-Za-z\d]*(?:(?:[._/+:-]|&amp;|&(?![#\da-zA-Z]+;))[A-Za-z\d]+)*/;
// A multi-word name or a number with its unit is one token, so reordering cannot split it.
const MOVABLE_TEXT = new RegExp(
  `(?:${AMOUNT.source})?${LATIN_WORD.source}(?: (?!https?://)${LATIN_WORD.source})*|${AMOUNT.source}`
);
const SENTENCE_STOP = /[.!?。…]+/;
const TEXT_PARTS = new RegExp(
  `(${FIXED_TEXT.source})|(${KOREAN_AMOUNT.source})|${MONTH.source}|(${MOVABLE_TEXT.source})|${SENTENCE_STOP.source}`,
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

// Only an abbreviation keeps its period; after a full name the period ends the sentence.
const MONTH_NAME = `\\b(?:(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.|(?:${MONTH_NAMES.join('|')})\\b)`;
const MONTH_BEFORE = new RegExp(`${MONTH_NAME}\\s*$`);
const MONTH_AFTER = new RegExp(`^(st|nd|rd|th)?\\s*(of\\s+)?${MONTH_NAME}(\\s+[A-Za-z])?`);
const DAY_SIZED = /^\d{1,2}(?:[.,/-]\d{1,2})*$/;
// An inline mark becomes one FILLER (U+2060), which can stand between any two characters here.
const INLINE_MARK =
  /<\/?(?:a|b|code|del|em|font|i|ins|mark|s|small|span|strong|u)\b(?:"[^"]*"|'[^']*'|[^'">])*>|\*+|__|~~/gi;
const LINK_MARK = /\](?:\([\s\S]*\)|\[[^\]]*\])|\[/g;
const LIST_ITEM = /\n[ \t]*\*[ \t]/;
const LISTED_NUMBERS =
  /(?:(?:\u2060*(?:[^\dA-Za-z가-힣\n\u2060]|부터|에서|과|와|및)){1,5}\u2060*\d(?:\u2060*\d)?){0,12}[\s\u2060]*/;
const DAY = new RegExp(`^${LISTED_NUMBERS.source}일`);
const SHORT_YEAR = /^\d\u2060*\d[\s\u2060]*년/;
const LISTED_MONTH = new RegExp(`^${LISTED_NUMBERS.source}월`);
const LOOKAHEAD = 120;

/** `2천5백`, `1천500` and `2,500` count up to the next unit of ten thousand. */
function readKoreanGroup(group: string): number | undefined {
  const plain = /^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?([십백천]?)$/.exec(group);
  if (plain) return Number(plain[1]!.replace(/,/g, '') + (plain[2] ?? '')) * (KOREAN_SCALES[plain[3]!] ?? 1);
  const mixed = /^(?:([1-9]?)(천) ?)?(?:([1-9]?)(백) ?)?(?:([1-9]?)(십) ?)?([1-9]\d{0,2})?(?<! )$/.exec(group);
  if (!mixed) return undefined;
  let amount = 0;
  let smallest = Infinity;
  for (const index of [1, 3, 5]) {
    const scale = KOREAN_SCALES[mixed[index + 1] ?? ''];
    if (!scale) continue;
    amount += Number(mixed[index] || 1) * scale;
    smallest = scale;
  }
  const rest = Number(mixed[7] ?? 0);
  return rest < smallest ? amount + rest : undefined;
}

/** Undefined unless every part of the number has one certain value. */
function readKoreanAmount(korean: string): number | undefined {
  const groups = /^(?:([^만억조]+)조 ?)?(?:([^만억조]+)억 ?)?(?:([^만억조]+)만 ?)?([^만억조]+)?$/
    .exec(korean)
    ?.slice(1);
  // `1억 5천 원` is said for both 100,005,000 and 150 million.
  if (!groups || (!groups[2] && /[십백천]$/.test(groups[3] ?? ''))) return undefined;
  let amount: number | undefined;
  for (const [index, scale] of [1e12, 1e8, 1e4, 1].entries()) {
    const group = groups[index];
    if (group === undefined) continue;
    const value = readKoreanGroup(group);
    if (value === undefined || (amount !== undefined && value >= 1e4)) return undefined;
    // A fraction may only stand alone, as in `1.5만`, and has to end in a whole number.
    const scaled = Math.round(value * scale);
    if (Math.abs(value * scale - scaled) > 0.001 || (group.includes('.') && korean.replace(/[만억조]$/, '') !== group))
      return undefined;
    amount = (amount ?? 0) + scaled;
  }
  return Number.isSafeInteger(amount) ? amount : undefined;
}

/** For looking at the words around a number. The result is never written back to the document. */
function withoutInlineMarks(source: string, filler = ''): string {
  return source.split(INLINE_MARK).join(filler);
}

/** Text beside a span, read across emphasis, links and inline tags but not into another block. */
function adjacentText(source: string, spans: EditableSpan[], index: number, step: 1 | -1): string {
  let text = '';
  for (let current = index; text.length < LOOKAHEAD; current += step) {
    const span = spans[current]!;
    const next = spans[current + step];
    const markup = step === 1 ? source.slice(span.end, next?.start) : source.slice(next?.end ?? 0, span.start);
    const gap = LIST_ITEM.test(markup) ? markup : withoutInlineMarks(markup).replace(LINK_MARK, '');
    const joined = next && !next.format && !gap.trim();
    const neighbor = joined ? source.slice(next.start, next.end) : '';
    text = step === 1 ? text + gap + neighbor : neighbor + gap + text;
    if (!joined) break;
  }
  return text;
}

/** `500만 다운로드` stays ambiguous: `만` may be a unit or "only". In a range with units it can only be a unit. */
function hasClearUnit(korean: string, before: string, after: string): boolean {
  return (
    korean.includes('억') ||
    COUNTER_AFTER.test(after) ||
    UNIT_RANGE_BEFORE.test(before) ||
    UNIT_RANGE_AFTER.test(after) ||
    (/[,십백천]/.test(korean) && UNIT_END.test(after))
  );
}

/** `2만 3명까지` may be "only plan 2, up to 3 people". Money is said in full, as in `1만 50원`. */
function mayBeTwoNumbers(korean: string, after: string): boolean {
  return /[만억조] \d{1,3}$/.test(korean) && !/^여? ?(?:원|달러)/.test(after);
}

/** `1억 2,000만` is "120 million": Korean groups digits by ten thousand, so the digits alone mislead. */
function englishAmount(korean: string, preceding: string, following: string): string | undefined {
  const before = preceding.slice(-LOOKAHEAD).replace(ENTITY, ' ');
  const after = following.slice(0, LOOKAHEAD).replace(ENTITY, ' ');
  if (NUMBER_BEFORE.test(before) || NUMBER_AFTER.test(after)) return undefined;
  if (!hasClearUnit(korean, before, after) || mayBeTwoNumbers(korean, after)) return undefined;
  const amount = readKoreanAmount(korean);
  if (amount === undefined) return undefined;
  const [, digits, multiplier] = RANGE_START.exec(before) ?? [];
  // `1천~2천만` may share its unit, but `5천~1만` cannot.
  const first = readKoreanGroup(/^[^만억조]+/.exec(korean)![0]) ?? 0;
  if (digits && Number(digits) * KOREAN_SCALES[multiplier!]! < first) return undefined;
  for (const { name, size } of ENGLISH_SCALES) {
    const scaled = Number((amount / size).toFixed(2));
    if (scaled >= 1 && scaled < 1000 && Math.round(scaled * size) === amount) return `${scaled} ${name}`;
  }
  return amount.toLocaleString('en-US');
}

function countKind(number: string, following: string): Count | undefined {
  if (!DAY_SIZED.test(number)) return undefined;
  const readable = withoutInlineMarks(following.replace(ENTITY, ' '), FILLER);
  if (DAY.test(readable) || SHORT_YEAR.test(number + readable)) return undefined;
  return LISTED_MONTH.test(readable) ? 'listed' : 'separate';
}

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

/** An attribute, a comment or an encoded character alone does not make the content a Korean name. */
function hasKoreanText(content: string): boolean {
  const walk = (node: DefaultTreeAdapterMap['node']): boolean => {
    const location = node.sourceCodeLocation;
    if (node.nodeName === '#text' && location)
      return /\p{Script=Hangul}/u.test(content.slice(location.startOffset, location.endOffset));
    return 'childNodes' in node && node.childNodes.some(walk);
  };
  return walk(parseFragment(content, { sourceCodeLocationInfo: true }));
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
    elements.push({
      tags: [startTag.startOffset + 1, endTag.startOffset + 2],
      // A Markdown reference label must stay equal to its definition.
      korean:
        hasKoreanText(source.slice(startTag.endOffset, endTag.startOffset)) &&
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
  const spans = editableSpans(syntax);
  const protectText = (text: string, span: EditableSpan, index: number) => {
    const { container, format } = span;
    const following = format ? '' : source.slice(span.end, span.end + LOOKAHEAD);
    const stops = sentenceStops(text);
    let region = openRegion(container);
    const protectMovable = (value: string, offset: number) => {
      const end = offset + value.length;
      const token = addToken(value, '_TEXT');
      movableTokens.set(token, {
        container,
        sentence,
        count: countKind(value, text.slice(end, end + LOOKAHEAD) + following),
      });
      return token;
    };
    return text.replace(
      TEXT_PARTS,
      (part, fixed?: string, koreanAmount?: string, month?: string, movable?: string, offset = 0) => {
        if (fixed !== undefined) {
          // Alternative text is escaped as a whole when it is decoded.
          const token = protect(fixed === '<' && !format ? '&lt;' : fixed);
          if (stops.has(fixed.startsWith('\\') ? offset + 1 : offset)) sentence++;
          region = openRegion(container);
          return token;
        }
        if (koreanAmount !== undefined) {
          const english = englishAmount(
            koreanAmount,
            (format ? '' : adjacentText(source, spans, index, -1)) + text.slice(0, offset),
            text.slice(offset + part.length) + (format ? '' : adjacentText(source, spans, index, 1))
          );
          if (english === undefined)
            return part.replace(new RegExp(AMOUNT.source, 'g'), (number, start: number) =>
              protectMovable(number, offset + start)
            );
          const token = addToken(english, '_TEXT');
          movableTokens.set(token, { container, sentence });
          return token;
        }
        if (movable !== undefined) return protectMovable(movable, offset);
        if (month !== undefined)
          months.push(...monthNumbers(month).map(number => ({ container, sentence, month: number })));
        else if (stops.has(offset)) region.lastSentence = ++sentence;
        return part;
      }
    );
  };
  let cursor = 0;
  let encodedText = '';
  for (const [index, span] of spans.entries()) {
    if (span.start < cursor) continue;
    encodedText += protect(source.slice(cursor, span.start));
    const start = span.format ? protect(span.unquoted ? '"' : '', true) : '';
    encodedText += start;
    encodedText += protectText(span.text ?? source.slice(span.start, span.end), span, index);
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

function isEncodedSpace(value = ''): boolean {
  if (!new RegExp(`^${ENTITY.source}$`).test(value)) return false;
  const node = parseFragment(value).childNodes[0];
  return !!node && 'value' in node && /^\s+$/.test(node.value);
}

/** `8, 9월` must not become "September 8", whatever separator the source uses. */
function assertDates(encodedText: string, { movableTokens, placeholders }: HtmlCodecResult): void {
  const readable = encodedText.replace(/⟦HTML_[^⟧]*⟧/g, token =>
    isEncodedSpace(placeholders.get(token)) ? ' ' : token
  );
  const parts = readable.split(/(⟦HTML_[^⟧]*⟧)/);
  const place = (token: string) => {
    const { container, sentence } = movableTokens.get(token)!;
    return `${container}:${sentence}:${placeholders.get(token)}`;
  };
  const dates = new Set([...movableTokens.keys()].filter(token => !movableTokens.get(token)!.count).map(place));
  parts.forEach((part, index) => {
    const count = movableTokens.get(part)?.count;
    if (!count || dates.has(place(part))) return;
    const next = parts[index + 2] ?? '';
    const after = parts[index + 1]! + (movableTokens.has(next) ? placeholders.get(next)! : '');
    // "August 3-week challenge" modifies a noun.
    const dayAfterMonth = MONTH_BEFORE.test(parts[index - 1]!) && !/^-[A-Za-z]/.test(after);
    const [dayBeforeMonth, ordinal, of, noun] = MONTH_AFTER.exec(after) ?? [];
    // "5 August events" and "week 3 of August" count something, unless the source lists the number with a month.
    const counted = count === 'separate' && (of ? !ordinal : noun);
    if (dayAfterMonth || (dayBeforeMonth && !counted)) throw new Error('Translation turned a number into a date');
  });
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
    assertDates(encodedText, encoded);
    return encodedText;
  }
  const nonce = [...placeholders.keys()][0]!.match(/^⟦HTML_([a-f\d]+)_/)?.[1];
  if (!nonce) throw new Error('Invalid document placeholder namespace');
  assertTokenPlacement(encodedText, encoded);
  assertMonths(encodedText, encoded);
  assertDates(encodedText, encoded);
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

function codeValues(node: MarkdownNode): unknown[] {
  if (node.type === 'inlineCode' || node.type === 'code') return [node['value']];
  return (node.children ?? []).flatMap(codeValues);
}

/** Compare parser structure, not translated words, so newly introduced Markdown cannot alter lists/quotes/links. */
export function assertDocumentStructure(
  source: string,
  translated: string,
  { preserveText = false, koreanCode = false }: DocumentOptions & { preserveText?: boolean } = {}
): void {
  // As with `<code>`, only product descriptions may translate Korean text that Markdown reads as code.
  const isTranslatableCode = (value: unknown) => koreanCode && /\p{Script=Hangul}/u.test(String(value));
  const structure = (node: MarkdownNode, sourceCodes: Iterator<unknown>): unknown => {
    const { position: _position, value, children, ...properties } = node;
    if (node.type === 'inlineCode' || node.type === 'code')
      properties['code'] = isTranslatableCode(sourceCodes.next().value) ? hasText(value) : value;
    if (node.type === 'image' || node.type === 'imageReference') {
      if (preserveText) properties['alt'] = hasText(properties['alt']);
      else delete properties['alt'];
    }
    if (node.type === 'html') properties['html'] = htmlDocumentStructure(value as string, preserveText);
    if (node.type === 'text' && preserveText) properties['hasText'] = hasText(value);
    return {
      ...properties,
      ...(children ? { children: children.map(child => structure(child, sourceCodes)) } : {}),
    };
  };
  const explicitSource = explicitLinkReferences(source);
  const parseDocument = (input: string) => {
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
    return markdown.parse(masked + document.slice(cursor)) as MarkdownNode;
  };
  const sourceDocument = parseDocument(source);
  const sourceCodes = codeValues(sourceDocument);
  const serialize = (document: MarkdownNode) => JSON.stringify(structure(document, sourceCodes.values()));
  if (serialize(sourceDocument) !== serialize(parseDocument(translated))) {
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
