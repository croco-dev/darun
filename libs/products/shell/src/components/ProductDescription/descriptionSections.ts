import { markUpPlainProductDescription } from '@darun/products-feature/description-text';
import DOMPurify from 'isomorphic-dompurify';

export type DescriptionSection = {
  type: 'default' | 'recommend' | 'regret';
  html: string;
};

const RECOMMEND_KEYWORDS = [
  '추천한다면',
  '장점',
  '추천 대상',
  '이런 분께 추천',
  '이런 분에게 추천',
  'Recommended if',
  'Who should use',
  'Best for',
  'Pros',
];
const REGRET_KEYWORDS = [
  '아쉽다면',
  '단점',
  '아쉬운 점',
  '유의할 점',
  'Limitations',
  'Drawbacks',
  'Cons',
  'Not recommended if',
  'Things to consider',
];

type SectionType = DescriptionSection['type'];
/** `index` counts the titles of the introduction in reading order. */
type ClassifyTitle = (title: string, index: number) => SectionType;

// Korean attaches particles to a word ("장점은"), but an English keyword must end where the word does ("Consistent").
const openingPattern = (keywords: readonly string[]) =>
  new RegExp(String.raw`^(?:${keywords.join('|')})(?![a-z])`, 'i');
const RECOMMEND_OPENING = openingPattern(RECOMMEND_KEYWORDS);
const REGRET_OPENING = openingPattern(REGRET_KEYWORDS);

const classifyByOpening = (title: string): SectionType => {
  if (RECOMMEND_OPENING.test(title)) return 'recommend';
  return REGRET_OPENING.test(title) ? 'regret' : 'default';
};

// The label must stand alone, because words after it can reverse the meaning ("Pros – Cons").
// Only the two labels that introductions pair with a free subtitle ("추천한다면 - …") may have one.
const labelPattern = (keywords: readonly string[], subtitledLabel: string) =>
  new RegExp(
    String.raw`^(?:(?:${keywords.join('|')})(?:합니다|해요|드려요|드립니다)?[^\p{L}\p{N}]*|${subtitledLabel}\s*[-–—:：].*)$`,
    'iu'
  );
const RECOMMEND_LABEL = labelPattern(RECOMMEND_KEYWORDS, '추천한다면');
const REGRET_LABEL = labelPattern(REGRET_KEYWORDS, '아쉽다면');
// Introductions written without HTML also head their drawbacks with this title.
const PLAIN_REGRET_LABEL = labelPattern([...REGRET_KEYWORDS, '고려가 필요'], '아쉽다면');

const classifyByLabel = (title: string): SectionType => {
  if (RECOMMEND_LABEL.test(title)) return 'recommend';
  return REGRET_LABEL.test(title) ? 'regret' : 'default';
};

const classifyPlainTitle = (title: string): SectionType => {
  if (RECOMMEND_LABEL.test(title)) return 'recommend';
  return PLAIN_REGRET_LABEL.test(title) ? 'regret' : 'default';
};

const TITLE_TAGS = 'h2, h3';

function readTitle(heading: Element): string {
  const textHeading = heading.cloneNode(true) as Element;
  textHeading.querySelectorAll('br').forEach(br => br.replaceWith(' '));
  return (textHeading.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function splitIntoSections(content: DocumentFragment, classify: ClassifyTitle): DescriptionSection[] {
  const sections: DescriptionSection[] = [];
  let titleCount = 0;
  let currentType: SectionType = 'default';
  const currentContent = content.ownerDocument.createElement('div');
  const flushSection = () => {
    if (currentContent.innerHTML.trim()) {
      sections.push({ type: currentType, html: currentContent.innerHTML });
    }
    currentContent.replaceChildren();
    currentType = 'default';
  };

  for (const node of Array.from(content.childNodes)) {
    const element = node.nodeType === 1 ? (node as Element) : null;
    if (element?.matches('section[data-description-section]')) {
      flushSection();
      const kind = element.getAttribute('data-description-section');
      const type = kind === 'recommend' ? 'recommend' : kind === 'caution' ? 'regret' : 'default';
      if (element.innerHTML.trim()) sections.push({ type, html: element.innerHTML });
      continue;
    }

    if (element?.matches(TITLE_TAGS)) {
      flushSection();
      currentType = classify(readTitle(element), titleCount++);
    } else if (currentType !== 'default' && element?.matches('hr')) {
      flushSection();
    }

    currentContent.appendChild(node);

    // Close after the whole owning block, including any nested lists or headings.
    if (currentType !== 'default' && (element?.matches('ul, ol') || element?.querySelector('ul, ol'))) {
      flushSection();
    }
  }

  flushSection();
  return sections;
}

const parseHtml = (html: string): DocumentFragment => DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });

function readSections(description: string, classify: ClassifyTitle): DescriptionSection[] {
  return splitIntoSections(parseHtml(description), classify);
}

export function readDescriptionSections(description: string): DescriptionSection[] {
  return readSections(markUpPlainProductDescription(description), classifyByOpening);
}

export type DescriptionFit = { recommend: string[]; regret: string[] };

const HTML_TAG = /<\/?[a-z][^<>]*>/i;
// A title on a line of its own, sometimes with a subtitle: "[이런 분께 추천해요] - 편견 없는 내비게이션".
const BRACKETED_TITLE = /^\[([^\]]+)\](?:\s*[-–—:：].*)?$/;

const POINT_MARKER = /^[+-](?=\s)/;
const HEADED_BLOCK = `${TITLE_TAGS}, section[data-description-section]`;

const readBracketedTitle = (line: string) => BRACKETED_TITLE.exec(line)?.[1].trim();

function readTextLines(block: Element): string[] {
  const text = block.cloneNode(true) as Element;
  text.querySelectorAll('ul, ol').forEach(nested => nested.remove());
  text.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  text.querySelectorAll('p + p').forEach(paragraph => paragraph.before('\n'));
  return (text.textContent ?? '')
    .trim()
    .split('\n')
    .map(line => line.trim());
}

// Typing a marker between two points moves the lines after it into the same list item, so each line stays a point.
const readListLines = (list: Element): string[] =>
  Array.from(list.children)
    .flatMap(readTextLines)
    .map(line => line.replace(POINT_MARKER, '').trim())
    .filter(Boolean)
    .map(point => `- ${point}`);

/** Whether a block goes on with the points that `lines` end in. A paragraph has to repeat the marker of the first one. */
function continuesPoints(lines: readonly string[], block: Element, blockLines: readonly string[]): boolean {
  const lastParagraph = lines.slice(lines.lastIndexOf('') + 1);
  const titleIndex = lastParagraph.findLastIndex(line => readBracketedTitle(line) !== undefined);
  const firstPoint = lastParagraph[titleIndex + 1];
  if (titleIndex < 0 || !firstPoint) return false;
  if (block.matches('ul, ol')) return true;
  const marker = POINT_MARKER.exec(firstPoint)?.[0];
  return marker !== undefined && POINT_MARKER.exec(blockLines[0] ?? '')?.[0] === marker;
}

/**
 * The lines of an introduction written with line breaks, or null when headings or sections of its own divide it. The
 * editor saves an edited one as paragraphs and lists, which read as the same lines with a blank one between blocks.
 */
function readPlainLines(description: string): string[] | null {
  if (!HTML_TAG.test(description)) return description.split('\n').map(line => line.trim());
  const content = parseHtml(markUpPlainProductDescription(description).replace(/\s+/g, ' '));
  const blocks = Array.from(content.children);
  const hasLooseText = Array.from(content.childNodes).some(node => node.nodeName === '#text' && node.nodeValue?.trim());
  if (hasLooseText || blocks.some(block => block.matches(HEADED_BLOCK))) return null;
  return blocks.reduce<string[]>((lines, block) => {
    const blockLines = block.matches('p') ? readTextLines(block) : block.matches('ul, ol') ? readListLines(block) : [];
    if (!continuesPoints(lines, block, blockLines)) lines.push('');
    lines.push(...blockLines);
    return lines;
  }, []);
}

function readTitleTypes(description: string): SectionType[] {
  const plainLines = readPlainLines(description);
  if (plainLines) {
    return plainLines.flatMap(line => {
      const title = readBracketedTitle(line);
      return title === undefined ? [] : [classifyPlainTitle(title)];
    });
  }
  return Array.from(parseHtml(description).children)
    .filter(element => element.matches(TITLE_TAGS))
    .map(heading => classifyByLabel(readTitle(heading)));
}

/**
 * The points under the "recommended if" and "drawbacks" headings, as plain text for places that cannot show the article.
 * Those places drop the heading, so a section with an unclear one is left out.
 *
 * A translated heading can be worded in any way. A translation keeps the structure of the Korean `original`, so the
 * heading at the same position there decides what a section is, as long as both have the same number of headings.
 */
export function readDescriptionFit(description: string | null | undefined, original?: string | null): DescriptionFit {
  if (!description) return { recommend: [], regret: [] };
  const originalTypes = original ? readTitleTypes(original) : [];
  const isAligned = originalTypes.length > 0 && originalTypes.length === readTitleTypes(description).length;
  const classifyByOriginal: ClassifyTitle = (_title, index) => originalTypes[index];
  const plainLines = readPlainLines(description);
  if (plainLines) {
    return readPlainFit(plainLines, isAligned ? classifyByOriginal : classifyPlainTitle);
  }
  const sections = readSections(description, isAligned ? classifyByOriginal : classifyByLabel);
  const pointsOf = (type: SectionType) =>
    sections.filter(section => section.type === type).flatMap(section => readPoints(section.html));
  return { recommend: pointsOf('recommend'), regret: pointsOf('regret') };
}

// The closing paragraph and the byline follow a blank line, so the points end there.
function readPlainFit(lines: readonly string[], classify: ClassifyTitle): DescriptionFit {
  const fit: DescriptionFit = { recommend: [], regret: [] };
  let titleCount = 0;
  let type: SectionType = 'default';
  for (const line of lines) {
    const title = readBracketedTitle(line);
    if (title !== undefined) type = classify(title, titleCount++);
    else if (!line) type = 'default';
    else if (type !== 'default') fit[type].push(line.replace(/^[+-]\s*/, ''));
  }
  return fit;
}

function readPoints(html: string): string[] {
  const content = parseHtml(html);
  const topLevelItems = Array.from(content.querySelectorAll('li')).filter(item => !item.parentElement?.closest('li'));
  const blocks = topLevelItems.length > 0 ? topLevelItems : Array.from(content.querySelectorAll('p'));
  return blocks
    .map(block => {
      block.querySelectorAll('ul, ol').forEach(nested => nested.remove());
      return (block.textContent ?? '').replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
}
