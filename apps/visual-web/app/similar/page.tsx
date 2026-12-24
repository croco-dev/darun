import { visualContainerClassName } from '../../features/layout/visualContainer';
import { SimilarScreenshots } from '../../features/screenshots/SimilarScreenshots';
import { buildPageMetadata } from '../pageMetadata';
import { VisualLayout } from '../VisualLayout';

export const metadata = buildPageMetadata({ title: '이미지로 비슷한 화면 찾기 — 다른 Visual', path: '/similar' });

export default function Page() {
  return (
    <VisualLayout>
      <div className={visualContainerClassName('py-5 md:py-8')}>
        <SimilarScreenshots />
      </div>
    </VisualLayout>
  );
}
