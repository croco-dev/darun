'use client';

import { ProductLinkTable } from '@darun/products-feature';
import { Button, Plus } from '@darun/ui';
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
          className="flex items-center gap-1.5"
        >
          <Plus size={16} className="shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">링크 추가</span>
        </Button>
      }
      title="링크"
    />
    <AdminSectionBody className="p-0">
      <ProductLinkTable slug={slug} />
    </AdminSectionBody>
  </div>
);
