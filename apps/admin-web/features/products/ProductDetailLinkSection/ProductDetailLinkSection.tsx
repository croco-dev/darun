'use client';

import { ProductLinkTable } from '@darun/products-feature';
import { Button } from '@darun/ui';
import { AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';

import { Link } from '@darun/utils-router';
import { detailSectionHeaderClassName } from '../ProductDetailLayout';

type ProductDetailLinkSectionProps = {
  slug: string;
};

export const ProductDetailLinkSection = ({ slug }: ProductDetailLinkSectionProps) => (
  <div>
    <AdminSectionHeader
      className={detailSectionHeaderClassName}
      rightSide={
        <Button
          as={Link}
          href={`/products/${encodeURIComponent(slug)}/links/new`}
          variant="contained"
          color="secondary"
          size="sm"
        >
          <span className="whitespace-nowrap">새 링크 추가</span>
        </Button>
      }
      title="링크"
    />
    <AdminSectionBody className="p-0">
      <ProductLinkTable slug={slug} />
    </AdminSectionBody>
  </div>
);
