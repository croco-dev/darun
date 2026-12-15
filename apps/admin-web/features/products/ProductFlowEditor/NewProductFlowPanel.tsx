'use client';

import { useNavigate } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import { ProductFlowEditor } from './ProductFlowEditor';

type NewProductFlowPageProps = {
  slug: string;
};

export function NewProductFlowPanel({ slug }: NewProductFlowPageProps) {
  const navigate = useNavigate();

  return (
    <ProductFlowEditor
      key={slug}
      slug={slug}
      onSaved={flowId => {
        notifications.show({ message: '플로를 추가했습니다.', color: 'teal' });
        navigate(`/products/${encodeURIComponent(slug)}/flows/${encodeURIComponent(flowId)}/edit`);
      }}
      onCancel={() => navigate(`/products/${encodeURIComponent(slug)}`)}
    />
  );
}
