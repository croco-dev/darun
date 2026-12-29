import DOMPurify from 'dompurify';

export type DescriptionContent = { text: string; url?: string } | { list: DescriptionList };

export type DescriptionList = {
  ordered: boolean;
  start?: number;
  reversed?: boolean;
  items: { content: DescriptionContent[]; value?: number }[];
};

type DescriptionTableCell = {
  header: boolean;
  colSpan: number;
  rowSpan: number;
  content: DescriptionContent[];
  media: string[];
};

export type DescriptionTable = { rows: DescriptionTableCell[][] };

type GroupBoundary = 'single' | 'start' | 'middle' | 'end';

type DescriptionBlock = {
  kind: string;
  content: DescriptionContent[];
  list: DescriptionList | null;
  table: DescriptionTable | null;
  media: string[];
  quoteBoundaries: GroupBoundary[];
  section?: { label: string; boundary: GroupBoundary };
  markup: string;
  meaning: string;
};

type DescriptionChange =
  | { type: 'same' | 'format'; before: DescriptionBlock; after: DescriptionBlock }
  | { type: 'removed'; before: DescriptionBlock; after?: undefined }
  | { type: 'added'; before?: undefined; after: DescriptionBlock };

const groupTags = new Set(['ARTICLE', 'BLOCKQUOTE', 'DIV', 'SECTION', 'MAIN']);
const listTags = new Set(['UL', 'OL']);
const breaks = new Set(['BR', 'LI', 'P', 'TR', 'TD', 'TH']);
const MAX_BLOCK_PAIRS = 1_000_000;

function readContent(root: Node): DescriptionContent[] {
  const content: DescriptionContent[] = [];

  function append(text: string, url?: string) {
    const previous = content[content.length - 1];
    if (previous && 'text' in previous && !previous.url && !url) previous.text += text;
    else content.push({ text, url });
  }

  function visit(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.textContent ?? '');
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName;
    if (listTags.has(tag)) {
      content.push({ list: describeList(node) });
      return;
    }
    const url = tag === 'A' && node.getAttribute('href');
    if (url) {
      const link = node.cloneNode(true) as Element;
      for (const lineBreak of link.querySelectorAll('br')) lineBreak.replaceWith('\n');
      const text = link.textContent ?? '';
      const withoutLeadingWhitespace = text.trimStart();
      const label = withoutLeadingWhitespace.trimEnd();
      if (label) {
        const labelStart = text.length - withoutLeadingWhitespace.length;
        append(text.slice(0, labelStart));
        append(label, url);
        append(text.slice(labelStart + label.length));
      } else {
        append(text, url);
      }
      return;
    }
    if (breaks.has(tag)) append('\n');
    node.childNodes.forEach(visit);
    if (breaks.has(tag)) append('\n');
  }

  visit(root);
  return content
    .map((part, index) => {
      if ('list' in part) return part;
      const { text, url } = part;
      let condensed = text.replace(/[^\S\n]+/g, ' ').replace(/\n{2,}/g, '\n');
      const previous = content[index - 1];
      const next = content[index + 1];
      if (!previous || 'list' in previous) condensed = condensed.trimStart();
      if (!next || 'list' in next) condensed = condensed.trimEnd();
      return { text: condensed, url };
    })
    .filter(part => 'list' in part || part.text || part.url);
}

function describeList(element: Element): DescriptionList {
  return {
    ordered: element.tagName === 'OL',
    start: element instanceof HTMLOListElement && element.hasAttribute('start') ? element.start : undefined,
    reversed: element instanceof HTMLOListElement && element.reversed,
    items: Array.from(element.children, item => ({
      content: readContent(item),
      value: item instanceof HTMLLIElement && item.hasAttribute('value') ? item.value : undefined,
    })),
  };
}

function readMedia(root: Element): string[] {
  return [...(root.tagName === 'IMG' ? [root] : []), ...root.querySelectorAll('img')].map(image =>
    [image.getAttribute('alt'), image.getAttribute('src')].filter(Boolean).join(' · ')
  );
}

function describeTable(element: HTMLTableElement): DescriptionTable {
  return {
    rows: Array.from(element.rows, row =>
      Array.from(row.cells, cell => ({
        header: cell.tagName === 'TH',
        colSpan: cell.colSpan,
        rowSpan: cell.rowSpan,
        content: readContent(cell),
        media: readMedia(cell),
      }))
    ),
  };
}

function describeMeaning(key: string, value: unknown): unknown {
  if (key === 'header') return undefined;
  return key === 'text' && typeof value === 'string' ? value.replace(/\s+/g, ' ') : value;
}

function isOnlyParagraph(paragraph: Element): boolean {
  return Array.from(paragraph.parentNode?.childNodes ?? []).every(
    sibling =>
      sibling === paragraph ||
      (sibling instanceof Element ? listTags.has(sibling.tagName) : !sibling.textContent?.trim())
  );
}

// AI candidates and the editor write the same list items and links as different HTML.
function readFormatting(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const paragraph of copy.querySelectorAll('li > p')) {
    if (!paragraph.attributes.length && isOnlyParagraph(paragraph)) paragraph.replaceWith(...paragraph.childNodes);
  }
  for (const list of [copy, ...copy.querySelectorAll('ul, ol')].filter(({ tagName }) => listTags.has(tagName))) {
    const blanks = Array.from(list.childNodes).filter(child => child instanceof Text && !child.data.trim());
    for (const blank of blanks) blank.remove();
  }
  for (const node of [copy, ...copy.querySelectorAll('*')]) {
    const attributes = Array.from(node.attributes).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const attribute of attributes) node.removeAttributeNode(attribute);
    for (const attribute of attributes) node.setAttributeNode(attribute);
  }
  return copy.outerHTML;
}

function readDescriptionBlocks(html: string): DescriptionBlock[] {
  const fragment = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });
  function read(node: Node): DescriptionBlock[] {
    const element = node instanceof Element ? node : null;
    const tag = element?.tagName ?? '';
    const sectionKind =
      tag === 'SECTION' && element?.parentNode === fragment ? element.getAttribute('data-description-section') : null;
    if (
      element &&
      (sectionKind !== null ||
        (groupTags.has(tag) && element.querySelector('p, h1, h2, h3, h4, h5, h6, ol, ul, table')))
    ) {
      const blocks = Array.from(element.childNodes).flatMap(read);
      if (tag !== 'BLOCKQUOTE' && sectionKind === null) return blocks;
      const label = sectionKind === 'recommend' ? '추천 상황' : sectionKind === 'caution' ? '유의점' : '일반 본문';
      return blocks.map((block, index) => {
        const boundary =
          blocks.length === 1 ? 'single' : index === 0 ? 'start' : index === blocks.length - 1 ? 'end' : 'middle';
        return sectionKind === null
          ? { ...block, quoteBoundaries: [boundary, ...block.quoteBoundaries] }
          : { ...block, section: { label, boundary } };
      });
    }

    const table = element instanceof HTMLTableElement ? describeTable(element) : null;
    const source = element instanceof HTMLTableElement ? element.caption : node;
    const media = source instanceof Element ? readMedia(source) : [];
    const list = element && listTags.has(tag) ? describeList(element) : null;
    const content = list || !source ? [] : readContent(source);
    const structure = table ? '표' : tag === 'HR' ? '구분선' : tag === 'VIDEO' ? '동영상' : null;
    if (!content.length && !list?.items.length && !media.length && !structure) return [];
    const kind = structure ?? (/^H[1-6]$/.test(tag) ? `제목 ${tag[1]}` : list ? '목록' : '문단');

    return [
      {
        kind,
        content,
        list,
        table,
        media,
        quoteBoundaries: tag === 'BLOCKQUOTE' ? ['single'] : [],
        markup: element ? readFormatting(element) : JSON.stringify(content),
        meaning: JSON.stringify([kind, content, list, table, media], describeMeaning),
      },
    ];
  }
  return Array.from(fragment.childNodes).flatMap(node => read(node));
}

function sameFormatting(before: DescriptionBlock, after: DescriptionBlock): boolean {
  return (
    before.markup === after.markup &&
    before.quoteBoundaries.join() === after.quoteBoundaries.join() &&
    before.section?.label === after.section?.label &&
    before.section?.boundary === after.section?.boundary
  );
}

export function compareDescriptionBlocks(currentHtml: string, candidateHtml: string): DescriptionChange[] {
  return compareParsedDescriptionBlocks(readDescriptionBlocks(currentHtml), readDescriptionBlocks(candidateHtml));
}

function matchedChange(before: DescriptionBlock, after: DescriptionBlock): DescriptionChange {
  return { type: sameFormatting(before, after) ? 'same' : 'format', before, after };
}

type BlockMatch = { beforeIndex: number; afterIndex: number };

function findOrderedMatches(current: DescriptionBlock[], candidate: DescriptionBlock[]): BlockMatch[] | null {
  const maxEdits = 256;
  const offset = maxEdits + 1;
  const frontier = new Int32Array(2 * offset + 1).fill(-1);
  frontier[offset + 1] = 0;
  const trace: Int32Array[] = [];
  let remainingComparisons = MAX_BLOCK_PAIRS;

  function previousDiagonal(previous: Int32Array, diagonal: number, edits: number) {
    return diagonal === -edits ||
      (diagonal !== edits && previous[offset + diagonal - 1] < previous[offset + diagonal + 1])
      ? diagonal + 1
      : diagonal - 1;
  }

  // Track the farthest position on each diagonal of the edit graph (Myers diff).
  for (let edits = 0; edits <= maxEdits; edits++) {
    trace.push(frontier.slice());
    for (let diagonal = -edits; diagonal <= edits; diagonal += 2) {
      const previous = previousDiagonal(frontier, diagonal, edits);
      let beforeIndex = frontier[offset + previous] + Number(previous < diagonal);
      let afterIndex = beforeIndex - diagonal;
      while (beforeIndex < current.length && afterIndex < candidate.length) {
        if (--remainingComparisons < 0) return null;
        const before = current[beforeIndex];
        const after = candidate[afterIndex];
        if (before.meaning !== after.meaning || !sameFormatting(before, after)) break;
        beforeIndex++;
        afterIndex++;
      }
      frontier[offset + diagonal] = beforeIndex;
      if (beforeIndex < current.length || afterIndex < candidate.length) continue;

      const matches: BlockMatch[] = [];
      for (let distance = edits; distance >= 0; distance--) {
        const diagonalAtEnd = beforeIndex - afterIndex;
        const priorDiagonal = previousDiagonal(trace[distance], diagonalAtEnd, distance);
        const priorBefore = trace[distance][offset + priorDiagonal];
        const priorAfter = priorBefore - priorDiagonal;
        while (beforeIndex > priorBefore && afterIndex > priorAfter) {
          matches.push({ beforeIndex: --beforeIndex, afterIndex: --afterIndex });
        }
        beforeIndex = priorBefore;
        afterIndex = priorAfter;
      }
      return matches.reverse();
    }
  }
  return null;
}

export function compareDescriptionBlocksWithinBudget(
  currentHtml: string,
  candidateHtml: string
): DescriptionChange[] | null {
  const current = readDescriptionBlocks(currentHtml);
  const candidate = readDescriptionBlocks(candidateHtml);
  if ((current.length + 1) * (candidate.length + 1) <= MAX_BLOCK_PAIRS) {
    return compareParsedDescriptionBlocks(current, candidate);
  }

  const matches = findOrderedMatches(current, candidate);
  if (!matches) return null;

  const changes: DescriptionChange[] = [];
  let beforeIndex = 0;
  let afterIndex = 0;
  for (const match of matches) {
    if (beforeIndex !== match.beforeIndex || afterIndex !== match.afterIndex) {
      changes.push(
        ...compareParsedDescriptionBlocks(
          current.slice(beforeIndex, match.beforeIndex),
          candidate.slice(afterIndex, match.afterIndex)
        )
      );
    }
    beforeIndex = match.beforeIndex + 1;
    afterIndex = match.afterIndex + 1;
  }
  changes.push(...compareParsedDescriptionBlocks(current.slice(beforeIndex), candidate.slice(afterIndex)));
  return changes;
}

function compareParsedDescriptionBlocks(
  current: DescriptionBlock[],
  candidate: DescriptionBlock[]
): DescriptionChange[] {
  const matchScore = Math.min(current.length, candidate.length) + 1;
  const remainingScores = Array.from({ length: current.length + 1 }, () => new Float64Array(candidate.length + 1));
  for (let i = current.length - 1; i >= 0; i--) {
    for (let j = candidate.length - 1; j >= 0; j--) {
      const skip = Math.max(remainingScores[i + 1][j], remainingScores[i][j + 1]);
      const paired =
        current[i].meaning === candidate[j].meaning
          ? remainingScores[i + 1][j + 1] + matchScore + Number(sameFormatting(current[i], candidate[j]))
          : 0;
      remainingScores[i][j] = Math.max(skip, paired);
    }
  }

  const changes: DescriptionChange[] = [];
  let i = 0;
  let j = 0;
  while (i < current.length || j < candidate.length) {
    const before = current[i];
    const after = candidate[j];
    if (
      before &&
      after &&
      before.meaning === after.meaning &&
      remainingScores[i][j] === remainingScores[i + 1][j + 1] + matchScore + Number(sameFormatting(before, after))
    ) {
      changes.push(matchedChange(before, after));
      i++;
      j++;
    } else if (before && (!after || remainingScores[i + 1][j] >= remainingScores[i][j + 1])) {
      changes.push({ type: 'removed', before });
      i++;
    } else {
      changes.push({ type: 'added', after });
      j++;
    }
  }
  return changes;
}
