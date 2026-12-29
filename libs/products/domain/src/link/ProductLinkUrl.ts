export function isProductLinkUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function isKoreanOnlyLinkUrl(value: string): boolean {
  return (
    isProductLinkUrl(value) &&
    new URL(value).pathname.split('/').some(segment => ['ko', 'ko-kr', 'ko_kr'].includes(segment.toLowerCase()))
  );
}

const storedOfficialUrlLimit = 255;
const maxPercentEncodedCodePointLength = 12;
const serializedLookupUrlLimit = storedOfficialUrlLimit * maxPercentEncodedCodePointLength;

function parseOfficialHttpUrl(url: string): { url: string; hostname: string } | null {
  if (!/^https?:\/\/[^/@?#]+(?:[/?#]|$)/i.test(url) || /[\s\\]/u.test(url)) {
    return null;
  }
  try {
    const { hostname, username, password } = new URL(url);
    return hostname && !username && !password ? { url, hostname } : null;
  } catch {
    return null;
  }
}

export function parseProductOfficialSite(value: string): { url: string; hostname: string } | null {
  const url = value.trim();
  const parsed = url.length <= storedOfficialUrlLimit ? parseOfficialHttpUrl(url) : null;
  return parsed && parsed.hostname.length <= 100 ? parsed : null;
}

export function parseProductCandidateUrl(value: string): string | null {
  const url = value.split('#', 1)[0]?.trim() ?? '';
  return url.length <= serializedLookupUrlLimit ? (parseOfficialHttpUrl(url)?.url ?? null) : null;
}
