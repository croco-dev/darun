import { VisualFlowOnDetailDocument } from '@darun/provider-graphql';
import { notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { FlowDetail } from '../../../features/flows';
import { visualContainerClassName } from '../../../features/layout/visualContainer';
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
    return {};
  }

  return {
    title: `${flow.title} — ${flow.product.name} — 다른 Visual`,
    description: `${flow.product.name}의 UX 플로 「${flow.title}」를 단계별 화면으로 만나보세요.`,
    alternates: { canonical: `/flows/${id}` },
    openGraph: {
      title: `${flow.title} — ${flow.product.name} — 다른 Visual`,
      description: `${flow.product.name}의 UX 플로 「${flow.title}」를 단계별 화면으로 만나보세요.`,
    },
  };
}

function FlowDetailSkeleton() {
  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-6')} aria-busy="true">
        <div className="h-8 w-2/3 animate-pulse rounded bg-surface-200 motion-reduce:animate-none" aria-hidden="true" />
        <div
          className="min-h-72 w-full animate-pulse rounded-2xl bg-surface-200 motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span className="sr-only">플로를 불러오는 중</span>
      </div>
    </div>
  );
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const flow = await getFlow(id);

  if (!flow) {
    notFound();
  }

  return (
    <VisualLayout>
      <Suspense fallback={<FlowDetailSkeleton />}>
        <FlowDetail key={id} id={id} initialDetail={flow} />
      </Suspense>
    </VisualLayout>
  );
}
