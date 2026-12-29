const blankCharacters = /&(?:nbsp|#160|#xa0);|[\s\u200b-\u200d\ufeff]/gi;

export function isEmptyMagazineBody(content: string | null | undefined) {
  if (!content) return true;
  const html = content.replace(/<!--[\s\S]*?-->/g, '');
  if (/<(?:img|table)[\s/>]/i.test(html)) return false;
  return !html.replace(/<\/?[a-z][^>]*>/gi, '').replace(blankCharacters, '');
}
