import { DetailPageSkeleton } from '../../../features/detail/DetailPageSkeleton';
import { VisualLayout } from '../../VisualLayout';

export default function Loading() {
  return (
    <VisualLayout>
      <DetailPageSkeleton label="플로우를 불러오는 중이에요." />
    </VisualLayout>
  );
}
