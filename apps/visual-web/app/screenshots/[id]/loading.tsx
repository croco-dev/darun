import { DetailPageSkeleton } from '../../../features/detail/DetailPageSkeleton';
import { VisualLayout } from '../../VisualLayout';

export default function Loading() {
  return (
    <VisualLayout>
      <DetailPageSkeleton label="화면을 불러오는 중이에요." />
    </VisualLayout>
  );
}
