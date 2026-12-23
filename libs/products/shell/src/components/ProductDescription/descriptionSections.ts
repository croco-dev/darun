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

function classifySection(heading: Element): DescriptionSection['type'] {
  const textHeading = heading.cloneNode(true) as Element;
  textHeading.querySelectorAll('br').forEach(br => br.replaceWith(' '));
  const trimmed = (textHeading.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (RECOMMEND_KEYWORDS.some(kw => trimmed.startsWith(kw.toLowerCase()))) return 'recommend';
  if (REGRET_KEYWORDS.some(kw => trimmed.startsWith(kw.toLowerCase()))) return 'regret';
  return 'default';
}

function splitIntoSections(content: DocumentFragment): DescriptionSection[] {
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
      currentType = classifySection(element);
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

export function readDescriptionSections(description: string): DescriptionSection[] {
  return splitIntoSections(DOMPurify.sanitize(description, { RETURN_DOM_FRAGMENT: true }));
}

export type DescriptionFit = { recommend: string[]; regret: string[] };

/** The points under the "recommended if" and "drawbacks" headings, as plain text for places that cannot show the article. */
export function readDescriptionFit(description: string | null | undefined): DescriptionFit {
  const sections = description ? readDescriptionSections(description) : [];
  const pointsOf = (type: DescriptionSection['type']) =>
    sections.filter(section => section.type === type).flatMap(section => readPoints(section.html));
  return { recommend: pointsOf('recommend'), regret: pointsOf('regret') };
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
