import DOMPurify from 'dompurify';

export type DescriptionContent = { text: string; url?: string } | { list: DescriptionList };

export type DescriptionList = {
  ordered: boolean;
  start?: number;
  reversed?: boolean;
  items: { content: DescriptionContent[]; value?: number }[];
};

type QuoteBoundary = 'single' | 'start' | 'middle' | 'end';

type DescriptionBlock = {
  kind: string;
  content: DescriptionContent[];
  list: DescriptionList | null;
  media: string[];
  quoteBoundaries: QuoteBoundary[];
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

function describeMeaning(key: string, value: unknown): unknown {
  return key === 'text' && typeof value === 'string' ? value.replace(/\s+/g, ' ') : value;
}

function readBlocks(html: string): DescriptionBlock[] {
  const fragment = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });
  function read(node: Node): DescriptionBlock[] {
    const element = node instanceof Element ? node : null;
    const tag = element?.tagName ?? '';
    if (element && groupTags.has(tag) && element.querySelector('p, h1, h2, h3, h4, h5, h6, ol, ul, table')) {
      const blocks = Array.from(element.childNodes).flatMap(read);
      if (tag !== 'BLOCKQUOTE') return blocks;
      return blocks.map((block, index) => {
        const boundary =
          blocks.length === 1 ? 'single' : index === 0 ? 'start' : index === blocks.length - 1 ? 'end' : 'middle';
        return { ...block, quoteBoundaries: [boundary, ...block.quoteBoundaries] };
      });
    }

    const media = element
      ? [...(tag === 'IMG' ? [element] : []), ...element.querySelectorAll('img')].map(image =>
          [image.getAttribute('alt'), image.getAttribute('src')].filter(Boolean).join(' · ')
        )
      : [];
    const list = element && listTags.has(tag) ? describeList(element) : null;
    const content = list ? [] : readContent(node);
    if (!content.length && !list?.items.length && !media.length) return [];
    const kind = /^H[1-6]$/.test(tag) ? `제목 ${tag[1]}` : list ? '목록' : tag === 'TABLE' ? '표' : '문단';

    return [
      {
        kind,
        content,
        list,
        media,
        quoteBoundaries: tag === 'BLOCKQUOTE' ? ['single'] : [],
        markup: element?.outerHTML ?? JSON.stringify(content),
        meaning: JSON.stringify([kind, content, list, media], describeMeaning),
      },
    ];
  }
  return Array.from(fragment.childNodes).flatMap(node => read(node));
}

function sameFormatting(before: DescriptionBlock, after: DescriptionBlock): boolean {
  return before.markup === after.markup && before.quoteBoundaries.join() === after.quoteBoundaries.join();
}

export function compareDescriptionBlocks(currentHtml: string, candidateHtml: string): DescriptionChange[] {
  const current = readBlocks(currentHtml);
  const candidate = readBlocks(candidateHtml);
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
      changes.push({ type: sameFormatting(before, after) ? 'same' : 'format', before, after });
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
