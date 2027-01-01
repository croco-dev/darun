import { Breadcrumb } from '@darun/ui';
import { redirect } from '@darun/utils-router';
import { ExplorerHeading } from '../../../features/explorer/ExplorerHeading';
import { FlowComparison } from '../../../features/flows/FlowComparison';
import { visualContainerClassName } from '../../../features/layout/visualContainer';
import { buildPageMetadata } from '../../pageMetadata';
import { VisualLayout } from '../../VisualLayout';

type Props = Readonly<{
  searchParams: Promise<{ left?: string | string[]; right?: string | string[]; after?: string | string[] }>;
}>;

export const metadata = {
  ...buildPageMetadata({ title: 'UX 플로우 비교 — 다른 Visual', path: '/flows/compare' }),
  robots: { index: false, follow: true },
};

export default async function FlowComparisonPage({ searchParams }: Props) {
  const { left, right, after } = await searchParams;
  const primaryId = typeof left === 'string' ? left : undefined;
  const selectedId = typeof right === 'string' ? right : undefined;
  const cursor = typeof after === 'string' ? after : undefined;
  // A comparison starts from a flow's detail page; without one there is nothing to compare yet.
  if (!primaryId) redirect('/flows');

  return (
    <VisualLayout>
      <div className={visualContainerClassName('flex flex-col gap-5 py-5 md:py-8')}>
        <header className="flex flex-col gap-3">
          <Breadcrumb
            ariaLabel="이동 경로"
            items={[{ label: '플로우', href: '/flows' }, { label: 'UX 플로우 비교' }]}
          />
          <ExplorerHeading title="UX 플로우 비교" />
        </header>
        <FlowComparison
          key={JSON.stringify([primaryId, selectedId, cursor])}
          left={primaryId}
          right={selectedId}
          after={cursor}
        />
      </div>
    </VisualLayout>
  );
}
