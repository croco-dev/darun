'use client';

import { ProductLinkTable } from '@darun/products-feature';
import { Button } from '@darun/ui';
import { AdminPanel, AdminSectionHeader, AdminSectionBody } from '@darun/ui-admin';

import { Link } from '@darun/utils-router';

type ProductDetailLinkSectionProps = {
  slug: string;
};

export const ProductDetailLinkSection = ({ slug }: ProductDetailLinkSectionProps) => (
  <AdminPanel>
    <AdminSectionHeader
      rightSide={
        <Button
          as={Link}
          href={`/products/${encodeURIComponent(slug)}/links/new`}
          variant="contained"
          color="secondary"
          size="sm"
          className="active:scale-[0.98] motion-reduce:transform-none"
        >
          <span className="whitespace-nowrap">새 링크 추가</span>
        </Button>
      }
      title="링크"
    />
    <AdminSectionBody className="p-0">
      <p className="px-5 pt-3 text-xs text-muted-foreground [word-break:keep-all]">
        링크 점검은 HTTPS 주소의 HEAD 응답을 기록합니다.
      </p>
      <ProductLinkTable slug={slug} />
    </AdminSectionBody>
  </AdminPanel>
);
