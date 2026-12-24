import { Collections } from '../../features/collections/Collections';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { buildPageMetadata } from '../pageMetadata';
import { VisualLayout } from '../VisualLayout';

export const metadata = buildPageMetadata({
  title: '내 컬렉션 | 다른 Visual',
  description: '이 브라우저에 저장한 화면·플로우·앱 컬렉션 모음입니다.',
  path: '/collections',
});

export default function CollectionsPage() {
  return (
    <VisualLayout>
      <div className={visualContainerClassName('py-5 md:py-8')}>
        <Collections />
      </div>
    </VisualLayout>
  );
}
