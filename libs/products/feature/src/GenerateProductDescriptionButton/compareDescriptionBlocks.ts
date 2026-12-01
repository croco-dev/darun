import DOMPurify from 'dompurify';

export type DescriptionText = { text: string; url?: string };

export type DescriptionList = {
  ordered: boolean;
  start?: number;
  reversed?: boolean;
  items: { content: DescriptionText[]; value?: number; lists: DescriptionList[] }[];
};

type DescriptionBlock = {
  kind: string;
  content: DescriptionText[];
  list: DescriptionList | null;
  media: string[];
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

function readText(root: Node): DescriptionText[] {
  const content: DescriptionText[] = [];

  function append(text: string, url?: string) {
    const previous = content.at(-1);
    if (previous && !previous.url && !url) previous.text += text;
    else content.push({ text, url });
  }

  function visit(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.textContent ?? '');
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName;
    const url = tag === 'A' && node.getAttribute('href');
    if (url) {
      append(node.textContent ?? '', url);
      return;
    }
    if (breaks.has(tag)) append('\n');
    node.childNodes.forEach(visit);
    if (breaks.has(tag)) append('\n');
  }

  visit(root);
  return content
    .map(({ text, url }, index) => {
      let condensed = text.replace(/[^\S\n]+/g, ' ').replace(/\n{2,}/g, '\n');
      if (index === 0) condensed = condensed.trimStart();
      if (index === content.length - 1) condensed = condensed.trimEnd();
      return { text: condensed, url };
    })
    .filter(({ text, url }) => text || url);
}

function describeList(element: Element): DescriptionList {
  return {
    ordered: element.tagName === 'OL',
    start: element instanceof HTMLOListElement && element.hasAttribute('start') ? element.start : undefined,
    reversed: element instanceof HTMLOListElement && element.reversed,
    items: Array.from(element.children, item => {
      const inline = item.cloneNode(true) as Element;
      for (const nestedList of inline.querySelectorAll('ol, ul')) nestedList.remove();
      return {
        content: readText(inline),
        value: item instanceof HTMLLIElement && item.hasAttribute('value') ? item.value : undefined,
        lists: Array.from(item.querySelectorAll('ol, ul'))
          .filter(list => list.parentElement?.closest('li') === item)
          .map(describeList),
      };
    }),
  };
}

function describeMeaning(key: string, value: unknown): unknown {
  return key === 'text' && typeof value === 'string' ? value.replace(/\s+/g, ' ') : value;
}

function readBlocks(html: string): DescriptionBlock[] {
  const fragment = DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true });
  function read(node: Node, insideQuote = false): DescriptionBlock[] {
    const element = node instanceof Element ? node : null;
    const tag = element?.tagName ?? '';
    if (element && groupTags.has(tag) && element.querySelector('p, h1, h2, h3, h4, h5, h6, ol, ul, table')) {
      return Array.from(element.childNodes).flatMap(child => read(child, insideQuote || tag === 'BLOCKQUOTE'));
    }

    const media = element
      ? [...(tag === 'IMG' ? [element] : []), ...element.querySelectorAll('img')].map(image =>
          [image.getAttribute('alt'), image.getAttribute('src')].filter(Boolean).join(' · ')
        )
      : [];
    const list = element && listTags.has(tag) ? describeList(element) : null;
    const content = list ? [] : readText(node);
    if (!content.length && !list?.items.length && !media.length) return [];
    const kind = /^H[1-6]$/.test(tag) ? `제목 ${tag[1]}` : list ? '목록' : tag === 'TABLE' ? '표' : '문단';

    return [
      {
        kind,
        content,
        list,
        media,
        markup: JSON.stringify([insideQuote, element?.outerHTML ?? content]),
        meaning: JSON.stringify([kind, content, list, media], describeMeaning),
      },
    ];
  }
  return Array.from(fragment.childNodes).flatMap(node => read(node));
}

export function compareDescriptionBlocks(currentHtml: string, candidateHtml: string): DescriptionChange[] {
  const current = readBlocks(currentHtml);
  const candidate = readBlocks(candidateHtml);
  const remainingMatches = Array.from({ length: current.length + 1 }, () => new Uint32Array(candidate.length + 1));
  for (let i = current.length - 1; i >= 0; i--) {
    for (let j = candidate.length - 1; j >= 0; j--) {
      remainingMatches[i][j] =
        current[i].meaning === candidate[j].meaning
          ? remainingMatches[i + 1][j + 1] + 1
          : Math.max(remainingMatches[i + 1][j], remainingMatches[i][j + 1]);
    }
  }

  const changes: DescriptionChange[] = [];
  let i = 0;
  let j = 0;
  while (i < current.length || j < candidate.length) {
    const before = current[i];
    const after = candidate[j];
    if (before && after && before.meaning === after.meaning) {
      changes.push({ type: before.markup === after.markup ? 'same' : 'format', before, after });
      i++;
      j++;
    } else if (before && (!after || remainingMatches[i + 1][j] >= remainingMatches[i][j + 1])) {
      changes.push({ type: 'removed', before });
      i++;
    } else {
      changes.push({ type: 'added', after });
      j++;
    }
  }
  return changes;
}
