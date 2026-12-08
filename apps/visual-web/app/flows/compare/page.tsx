import { Link } from '@darun/utils-router';
import { FlowComparison } from '../../../features/flows/FlowComparison';
import { VisualLayout } from '../../VisualLayout';

type Props = Readonly<{
  searchParams: Promise<{ left?: string | string[]; right?: string | string[]; after?: string | string[] }>;
}>;

export const metadata = {
  title: 'UX 플로 비교 — 다른 Visual',
  robots: { index: false, follow: true },
};

export default async function FlowComparisonPage({ searchParams }: Props) {
  const { left, right, after } = await searchParams;
  const primaryId = typeof left === 'string' ? left : undefined;
  const selectedId = typeof right === 'string' ? right : undefined;
  const cursor = typeof after === 'string' ? after : undefined;

  return (
    <VisualLayout>
      <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-5 md:px-8 md:py-8">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight text-dark-900">UX 플로 비교</h1>
          <Link href="/flows" className="inline-flex min-h-11 items-center text-sm text-dark-700 underline">
            플로 탐색
          </Link>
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
