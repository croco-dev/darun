import type { Metadata } from 'next';

type ShareImage = { url: string; width: number; height: number; alt: string };

const DEFAULT_IMAGE: ShareImage = { url: '/apple-touch-icon.png', width: 180, height: 180, alt: '다른티어' };

/** Next replaces the layout's openGraph and twitter objects as a whole, so a page that sets a title needs all of them. */
export function buildShareMetadata({
  title,
  description,
  path,
  image = DEFAULT_IMAGE,
}: {
  title: string;
  description: string;
  path: string;
  image?: ShareImage;
}): Pick<Metadata, 'openGraph' | 'twitter'> {
  return {
    openGraph: {
      type: 'website',
      locale: 'ko_KR',
      siteName: '다른티어',
      url: path,
      title,
      description,
      images: [image],
    },
    twitter: { card: 'summary', title, description, images: [image.url] },
  };
}
