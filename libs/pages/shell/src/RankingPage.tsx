import { RankedProductSection } from '@darun/products-shell';
import { Layout } from '@darun/ui-layout';

export const RankingPage = ({ recent = false }: { recent?: boolean }) => (
  <Layout>
    <main className="flex min-h-[calc(100vh-4rem)] w-full flex-col">
      <RankedProductSection recent={recent} />
    </main>
  </Layout>
);
