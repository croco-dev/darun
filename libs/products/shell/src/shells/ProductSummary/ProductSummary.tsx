import { focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { ProductInformation, ProductUserAction } from '../../components';

type ProductSummaryProps = { slug: string; infoLinkHref?: string };

export const ProductSummary = ({ slug, infoLinkHref }: ProductSummaryProps) => (
  <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between md:gap-6">
    <div className="min-w-0 flex-1" style={{ viewTransitionName: `product-${slug}` }}>
      {infoLinkHref ? (
        <Link href={infoLinkHref} className={`${focusRingClassName} group block rounded-2xl`}>
          <ProductInformation slug={slug} linkTags={false} />
        </Link>
      ) : (
        <ProductInformation slug={slug} />
      )}
    </div>
    <div className="shrink-0">
      <ProductUserAction key={slug} slug={slug} />
    </div>
  </div>
);
