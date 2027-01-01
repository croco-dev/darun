import { getHighResImage } from '@/utils/image';
import type { Metadata } from 'next';

type ShareImage = { url: string; width?: number; height?: number; alt: string };

const DEFAULT_IMAGE: ShareImage = { url: '/apple-touch-icon.png', width: 180, height: 180, alt: '다른티어' };

const ICON_IMAGE_SIZE = 512;

/** Only App Store artwork names its size in the address, so any other icon is shared without a size. */
export function getIconShareImage(iconUrl: string, alt: string): ShareImage {
  const url = getHighResImage(iconUrl, ICON_IMAGE_SIZE);
  const isSized = new RegExp(`/${ICON_IMAGE_SIZE}x${ICON_IMAGE_SIZE}(?:ia|bb)[^/]*$`).test(url);
  return { url, ...(isSized && { width: ICON_IMAGE_SIZE, height: ICON_IMAGE_SIZE }), alt };
}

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
