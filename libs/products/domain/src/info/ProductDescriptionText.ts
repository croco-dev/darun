import { splitProductUsageConditions } from './ProductDescriptionConditions';

const inlineTagName = /^(?:a|b|code|em|i|mark|s|small|span|strong|sub|sup|u)$/i;

function isPlainText(body: string) {
  const tags = [...body.matchAll(/<\/?([a-z][^\s/>]*)|<!/gi)];
  return tags.every(([, name]) => name !== undefined && inlineTagName.test(name));
}

/**
 * Marks up the paragraphs and lines of a description that was written with line breaks only.
 * The author's inline tags and entities stay as they are, so the result needs the same sanitizing as any description.
 */
export function markUpPlainProductDescription(description: string) {
  const { body, block } = splitProductUsageConditions(description);
  const text = body.replace(/\r\n?/g, '\n').trim();
  if (!text.includes('\n') || !isPlainText(text)) return description;

  const paragraphs = text
    .replace(/<\/?[a-z][^>]*(?:>|$)/gi, tag => (tag.endsWith('>') ? tag.replace(/\s+/g, ' ') : tag))
    .split(/\n(?:[^\S\n]*\n)+/)
    .map(paragraph => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`);
  return paragraphs.join('') + block;
}
