import { VisualFlowOnDetailDocument } from '@darun/provider-graphql';
import { notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { DetailPageSkeleton } from '../../../features/detail/DetailPageSkeleton';
import { FlowDetail } from '../../../features/flows';
import { NOT_FOUND_METADATA } from '../../pageMetadata';
import { container } from '../../serverContainer';
import { VisualLayout } from '../../VisualLayout';

type Props = {
  params: Promise<{ id: string }>;
};

const getFlow = cache(async (id: string) => {
  const client = container.serverApolloClient;
  const { data } = await client.query({
    query: VisualFlowOnDetailDocument,
    variables: { id },
  });

  return data?.visualFlow ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const flow = await getFlow(id);

  if (!flow) {
    return NOT_FOUND_METADATA;
  }

  return {
    title: `${flow.title} — ${flow.product.name} — 다른 Visual`,
    description: `${flow.product.name}의 UX 플로우 「${flow.title}」를 단계별 화면으로 만나보세요.`,
    alternates: { canonical: `/flows/${id}` },
    openGraph: {
      title: `${flow.title} — ${flow.product.name} — 다른 Visual`,
      description: `${flow.product.name}의 UX 플로우 「${flow.title}」를 단계별 화면으로 만나보세요.`,
    },
  };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const flow = await getFlow(id);

  if (!flow) {
    notFound();
  }

  return (
    <VisualLayout>
      <Suspense fallback={<DetailPageSkeleton label="플로우를 불러오는 중이에요." />}>
        <FlowDetail key={id} id={id} initialDetail={flow} />
      </Suspense>
    </VisualLayout>
  );
}
