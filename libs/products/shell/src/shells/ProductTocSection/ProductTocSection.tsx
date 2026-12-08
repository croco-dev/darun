'use client';

import { ContentArea } from '@darun/ui';
import { ProductTableOfContent } from '../../components';

export function ProductTocSection() {
  return (
    <div className="sticky top-0 z-30 w-full border-y border-border bg-background/90 backdrop-blur-md md:top-[var(--product-header-height,69px)]">
      <ContentArea>
        <ProductTableOfContent />
      </ContentArea>
    </div>
  );
}
