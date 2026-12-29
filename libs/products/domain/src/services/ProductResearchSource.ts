import { createHash } from 'node:crypto';
import type { ResearchSource } from '../entities/ProductResearchJobEntity';
import { truncateText } from './truncateText';

const MAX_SOURCE_SNIPPET_CHARS = 700;
const MAX_EXTRA_SNIPPETS_PER_SOURCE = 3;
// 검색 건수는 ProductResearchService의 SUPPLEMENT_SEARCH_COUNTS가, 추가 발췌 수는 BraveSearchClient의 MAX_EXTRA_SNIPPETS가 정한다.
const MAX_SUPPLEMENT_RESULTS = 5;
const MAX_PROVIDER_EXTRA_SNIPPETS = 5;
const DESCRIPTIONS_PER_RESULT = 1;
const MAX_SUPPLEMENT_PASSAGES = MAX_SUPPLEMENT_RESULTS * (DESCRIPTIONS_PER_RESULT + MAX_PROVIDER_EXTRA_SNIPPETS);

export const RESEARCH_LIMITS = {
  maxSearchQueries: 5,
  resultsPerQuery: 5,
  maxUniqueSources: 15,
  maxSnippetChars: MAX_SOURCE_SNIPPET_CHARS,
  maxExtraSnippetsPerSource: MAX_EXTRA_SNIPPETS_PER_SOURCE,
  maxSupplementPassages: MAX_SUPPLEMENT_PASSAGES,
  maxFeatures: 8,
  maxTags: 10,
  maxAlternatives: 8,
  maxOutputSummaryChars: 255,
} as const;

export type NormalizedResearchSource = ResearchSource;

export function normalizeResearchSourceUrl(rawUrl: string) {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    parsed.username = '';
    parsed.password = '';
    parsed.hash = '';
    if (
      (parsed.protocol === 'http:' && parsed.port === '80') ||
      (parsed.protocol === 'https:' && parsed.port === '443')
    ) {
      parsed.port = '';
    }
    let pathname = parsed.pathname;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    return {
      sanitizedUrl: parsed.href,
      canonicalUrl: `${parsed.protocol}//${parsed.host.toLowerCase()}${pathname}${parsed.search}`,
    };
  } catch {
    return null;
  }
}

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function hostnameWithoutWww(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\.(?=[^.]+\.)/u, '');
}

export function isSameHostOrSubdomain(candidateHostname: string, inputHostname: string): boolean {
  const candidate = candidateHostname.toLowerCase();
  const input = hostnameWithoutWww(inputHostname);
  return candidate === input || candidate.endsWith(`.${input}`);
}

export type RawSearchSource = {
  title: string;
  url: string;
  description: string;
  extraSnippets?: string[];
};

export function normalizeResearchSources(
  rawSources: RawSearchSource[],
  inputHostname: string,
  limits = {
    maxResults: RESEARCH_LIMITS.maxSearchQueries * RESEARCH_LIMITS.resultsPerQuery,
    maxExtraSnippets: RESEARCH_LIMITS.maxExtraSnippetsPerSource as number,
  }
): NormalizedResearchSource[] {
  const sourceByUrl = new Map<string, NormalizedResearchSource>();
  const collected: NormalizedResearchSource[] = [];

  for (const raw of rawSources.slice(0, limits.maxResults)) {
    const canonical = normalizeResearchSourceUrl(raw.url)?.canonicalUrl;
    if (!canonical) {
      continue;
    }
    let source = sourceByUrl.get(canonical);
    if (!source) {
      if (collected.length >= RESEARCH_LIMITS.maxUniqueSources) {
        continue;
      }
      const hostname = hostnameOf(canonical);
      if (!hostname) {
        continue;
      }
      source = {
        id: `s${collected.length + 1}`,
        title: truncateText(raw.title.trim(), 300),
        url: canonical,
        hostname,
        snippet: '',
        extraSnippets: [],
        relationToInput: isSameHostOrSubdomain(hostname, inputHostname) ? 'INPUT_HOST_MATCH' : 'EXTERNAL',
      };
      sourceByUrl.set(canonical, source);
      collected.push(source);
    }

    for (const excerpt of [raw.description, ...(raw.extraSnippets ?? [])]) {
      const snippet = truncateText(excerpt.trim(), MAX_SOURCE_SNIPPET_CHARS);
      const normalized = normalizeWhitespace(snippet);
      if (
        !normalized ||
        [source.snippet, ...source.extraSnippets].some(existing => normalizeWhitespace(existing) === normalized)
      ) {
        continue;
      }
      if (!source.snippet) {
        source.snippet = snippet;
      } else if (source.extraSnippets.length < limits.maxExtraSnippets) {
        source.extraSnippets.push(snippet);
      }
    }
  }

  return collected;
}

export function hashSourceSnapshot(sources: NormalizedResearchSource[]): string {
  const canonical = sources.map(source => ({
    url: source.url,
    title: source.title,
    snippet: source.snippet,
    extraSnippets: [...source.extraSnippets].sort(),
  }));
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function isAnchorExcerptPresent(
  excerpt: string,
  source: NormalizedResearchSource,
  maxExcerptChars = 300
): boolean {
  const normalizedExcerpt = normalizeWhitespace(excerpt);
  if (normalizedExcerpt.length === 0 || normalizedExcerpt.length > maxExcerptChars) {
    return false;
  }
  const haystacks = [source.title, source.snippet, ...source.extraSnippets].map(normalizeWhitespace);
  return haystacks.some(haystack => haystack.includes(normalizedExcerpt));
}
