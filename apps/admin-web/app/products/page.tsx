import { ProductListRefreshButton } from '@darun/products-feature';
import { Button, Plus } from '@darun/ui';
import { AdminLoadingState, PageShell } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { Suspense } from 'react';
import { ProductListSection } from '../../features/products/ProductListSection';

export default function ProductListPage() {
  return (
    <PageShell
      title={'서비스 목록'}
      rightSide={
        <div className="flex flex-wrap gap-2">
          <ProductListRefreshButton />
          <Button as={Link} href="/settings/search-synonyms" variant="contained" color="secondary">
            검색 동의어
          </Button>
          <Button as={Link} href="/settings/product-tags" variant="contained" color="secondary">
            태그 사전
          </Button>
          <Button as={Link} href="/categories" variant="contained" color="secondary">
            카테고리 관리
          </Button>
          <Button as={Link} href="/product-reviews" variant="contained" color="secondary">
            검토 목록
          </Button>
          <Button
            as={Link}
            href="/products/new"
            variant="contained"
            color="primary"
            className="flex items-center gap-2"
          >
            <Plus size={16} />
            추가하기
          </Button>
        </div>
      }
    >
      <Suspense fallback={<AdminLoadingState />}>
        <ProductListSection />
      </Suspense>
    </PageShell>
  );
}
