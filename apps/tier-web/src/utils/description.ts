const SUMMARY_MAX_CHARACTERS = 120;

/** One line for lists and share previews; cuts between whole characters so an emoji is never split. */
export function summarizeDescription(description: string | null): string | null {
  const text = description?.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (text.length <= SUMMARY_MAX_CHARACTERS) return text;

  let count = 0;
  for (const { index } of new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(text)) {
    if (count === SUMMARY_MAX_CHARACTERS) return `${text.slice(0, index).trimEnd()}…`;
    count += 1;
  }
  return text;
}
