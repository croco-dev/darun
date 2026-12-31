const blankCharacters = /&(?:nbsp|#160|#xa0);|[\s\u200b-\u200d\ufeff]/gi;
// Like a browser, treats a comment or tag that is never closed as running to the end of the body.
const markup = /<!--(?:-?>|[\s\S]*?(?:--!?>|$))|<\/?[a-z][^>]*(?:>|$)/gi;
const imageOrTable = /^<(?:img|table)[\s/>]/i;

export function isEmptyMagazineBody(content: string | null | undefined) {
  if (!content) return true;
  if (content.match(markup)?.some(tag => imageOrTable.test(tag))) return false;
  return content.split(markup).every(text => !text.replace(blankCharacters, ''));
}
