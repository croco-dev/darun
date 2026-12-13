import type { CitationInput } from '../repositories/MagazineRepository';

export function normalizeMagazineCitations(items: readonly CitationInput[]) {
  const sources: CitationInput[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const title = item.title.trim();
    const raw = item.url.trim();
    if (!title || title.length > 255 || !/^https?:\/\/[^/]/i.test(raw) || /[\s\\]/u.test(raw)) return null;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (url.username || url.password || url.href.length > 2048 || seen.has(url.href)) return null;
    seen.add(url.href);
    sources.push({ title, url: url.href });
  }
  return sources;
}
