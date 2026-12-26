import type { Metadata } from 'next';

export const SITE_NAME = '다른(darun)';
export const SITE_DESCRIPTION =
  '다른 Visual에서 서비스의 실제 화면을 검색하고, 플랫폼과 화면 유형으로 나누어 디자인과 UX를 탐색해 보세요.';

/** Next keeps the layout's canonical and openGraph as they are, so a page has to replace both to stop pointing at home. */
export function buildPageMetadata({
  title,
  description = SITE_DESCRIPTION,
  path,
}: {
  title: string;
  description?: string;
  path: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { siteName: SITE_NAME, url: path, title, description },
  };
}

/** Next drops an inherited field only when it is null; leaving one out keeps the layout's home value. */
export const NOT_FOUND_METADATA: Metadata = {
  title: '페이지를 찾을 수 없어요 — 다른 Visual',
  description: null,
  alternates: null,
  openGraph: null,
  twitter: null,
};
