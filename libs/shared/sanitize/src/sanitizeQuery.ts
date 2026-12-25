const QUERY_MAX_LENGTH = 50;

export const TITLE_MAX_LENGTH = 60;

export function sanitizeQuery(query: string, maxLength = QUERY_MAX_LENGTH): string {
  const [beforeTags = '', ...afterOpenings] = query.split('<');
  const withoutTags = beforeTags + afterOpenings.map(part => part.slice(part.indexOf('>') + 1)).join('');
  let sanitized = withoutTags.replace(/[>'"&]/g, '');
  if (sanitized.length > maxLength) {
    // Cutting inside an emoji would leave half of it behind as a broken character.
    sanitized = sanitized.slice(0, maxLength - 3).replace(/[\uD800-\uDBFF]$/, '') + '...';
  }
  return sanitized.trim();
}
