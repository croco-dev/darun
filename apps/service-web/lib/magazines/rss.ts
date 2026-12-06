import { absolutePublicUrl, magazineCanonicalUrl, PUBLIC_ORIGIN } from '../seo/url';

export const MAGAZINE_FEED_PATH = '/magazines/rss.xml';
export const MAGAZINE_FEED_URL = `${PUBLIC_ORIGIN}${MAGAZINE_FEED_PATH}`;
export const MAGAZINE_FEED_TYPE = 'application/rss+xml';
export const MAGAZINE_FEED_TITLE = '다른 매거진';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

function escapeXmlText(text: string): string {
  return text
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>]/g, character => entities[character]);
}

type MagazineFeedItem = {
  id: string;
  slug: string;
  title: string;
  summary?: string | null;
  publishedAt?: string | null;
};

export function serializeMagazineFeed(magazines: readonly MagazineFeedItem[]): string {
  const items = magazines.map(({ id, slug, title, summary, publishedAt }) => {
    const published = new Date(publishedAt ?? '');
    if (Number.isNaN(published.getTime())) throw new Error('Invalid publication date in magazine feed');

    const guid = `urn:darun:magazine:${id}`;
    // RSS readers may render descriptions as HTML. Encode the plain summary for both HTML and XML.
    const description = summary ? `<description>${escapeXmlText(escapeXmlText(summary))}</description>` : '';
    return (
      '<item>' +
      `<title>${escapeXmlText(title)}</title>` +
      `<link>${escapeXmlText(magazineCanonicalUrl(slug))}</link>` +
      `<guid isPermaLink="false">${escapeXmlText(guid)}</guid>` +
      `<pubDate>${published.toUTCString()}</pubDate>` +
      description +
      '</item>'
    );
  });

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>' +
    `<title>${MAGAZINE_FEED_TITLE}</title>` +
    `<link>${absolutePublicUrl('ko', '/magazines')}</link>` +
    '<description>다른의 최신 매거진 글</description><language>ko</language>' +
    `<atom:link href="${MAGAZINE_FEED_URL}" rel="self" type="${MAGAZINE_FEED_TYPE}"/>` +
    items.join('') +
    '</channel></rss>'
  );
}
