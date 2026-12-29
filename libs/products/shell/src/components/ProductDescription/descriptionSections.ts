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

type ClassifyTitle = (title: string) => DescriptionSection['type'];

// Korean attaches particles to a word ("장점은"), but an English keyword must end where the word does ("Consistent").
const openingPattern = (keywords: readonly string[]) =>
  new RegExp(String.raw`^(?:${keywords.join('|')})(?![a-z])`, 'i');
const RECOMMEND_OPENING = openingPattern(RECOMMEND_KEYWORDS);
const REGRET_OPENING = openingPattern(REGRET_KEYWORDS);

const classifyByOpening: ClassifyTitle = title => {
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

const classifyByLabel: ClassifyTitle = title => {
  if (RECOMMEND_LABEL.test(title)) return 'recommend';
  return REGRET_LABEL.test(title) ? 'regret' : 'default';
};

const classifyPlainTitle: ClassifyTitle = title => {
  if (RECOMMEND_LABEL.test(title)) return 'recommend';
  return PLAIN_REGRET_LABEL.test(title) ? 'regret' : 'default';
};

function readTitle(heading: Element): string {
  const textHeading = heading.cloneNode(true) as Element;
  textHeading.querySelectorAll('br').forEach(br => br.replaceWith(' '));
  return (textHeading.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function splitIntoSections(content: DocumentFragment, classify: ClassifyTitle): DescriptionSection[] {
  const sections: DescriptionSection[] = [];
  let currentType: DescriptionSection['type'] = 'default';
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

    if (element?.matches('h2, h3')) {
      flushSection();
      currentType = classify(readTitle(element));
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

function readSections(description: string, classify: ClassifyTitle): DescriptionSection[] {
  return splitIntoSections(DOMPurify.sanitize(description, { RETURN_DOM_FRAGMENT: true }), classify);
}

export function readDescriptionSections(description: string): DescriptionSection[] {
  return readSections(description, classifyByOpening);
}

export type DescriptionFit = { recommend: string[]; regret: string[] };

const HTML_TAG = /<\/?[a-z][^>]*>/i;
// A title on a line of its own, sometimes with a subtitle: "[이런 분께 추천해요] - 편견 없는 내비게이션".
const BRACKETED_TITLE = /^\[([^\]]+)\](?:\s*[-–—:：].*)?$/;

/**
 * The points under the "recommended if" and "drawbacks" headings, as plain text for places that cannot show the article.
 * Those places drop the heading, so a section with an unclear one is left out.
 */
export function readDescriptionFit(description: string | null | undefined): DescriptionFit {
  if (description && !HTML_TAG.test(description)) return readPlainFit(description);
  const sections = description ? readSections(description, classifyByLabel) : [];
  const pointsOf = (type: DescriptionSection['type']) =>
    sections.filter(section => section.type === type).flatMap(section => readPoints(section.html));
  return { recommend: pointsOf('recommend'), regret: pointsOf('regret') };
}

// The closing paragraph and the byline follow a blank line, so the points end there.
function readPlainFit(description: string): DescriptionFit {
  const fit: DescriptionFit = { recommend: [], regret: [] };
  let type: DescriptionSection['type'] = 'default';
  for (const line of description.split('\n').map(text => text.trim())) {
    const title = BRACKETED_TITLE.exec(line)?.[1].trim();
    if (title !== undefined) type = classifyPlainTitle(title);
    else if (!line) type = 'default';
    else if (type !== 'default') fit[type].push(line.replace(/^[+-]\s*/, ''));
  }
  return fit;
}

function readPoints(html: string): string[] {
  const content = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });
  const topLevelItems = Array.from(content.querySelectorAll('li')).filter(item => !item.parentElement?.closest('li'));
  const blocks = topLevelItems.length > 0 ? topLevelItems : Array.from(content.querySelectorAll('p'));
  return blocks
    .map(block => {
      block.querySelectorAll('ul, ol').forEach(nested => nested.remove());
      return (block.textContent ?? '').replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
}
