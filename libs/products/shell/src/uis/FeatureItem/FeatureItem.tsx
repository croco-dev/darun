import { canOptimizeImage, focusRingClassName } from '@darun/ui';
import { useTranslations } from 'next-intl';
import Image from 'next/image';

type FeatureItemProps = {
  name: string;
  description?: string;
  screenshots?: {
    id: string;
    imageAlt: string;
    imageUrl: string;
  }[];
};

// Features read as rows of one list, so a long list stays scannable instead of stacking a card per feature.
export const featureListClassName =
  'divide-y divide-border rounded-card border border-border bg-background px-5 sm:px-6';
export const featureItemClassName = 'flex w-full flex-col gap-3 py-4 sm:py-5';

export const FeatureItem = ({ name, description, screenshots }: FeatureItemProps) => {
  const t = useTranslations('ProductDetail.feature');
  return (
    <div role="listitem" className={featureItemClassName}>
      <div className="flex min-w-0 flex-col">
        <h3 className="text-base font-semibold leading-snug tracking-tight text-foreground break-keep">{name}</h3>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted-foreground break-keep">{description}</p>}
      </div>
      {screenshots && screenshots.length > 0 && (
        <div
          role="region"
          aria-label={t('screenshots', { name })}
          tabIndex={0}
          className={`${focusRingClassName} flex w-full gap-3 overflow-x-auto px-0.5 pt-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x snap-mandatory scroll-smooth scroll-pl-1 rounded-xl`}
        >
          {screenshots.map(screenshot => (
            <div key={screenshot.id} className="shrink-0 snap-start">
              <Image
                src={screenshot.imageUrl}
                unoptimized={!canOptimizeImage(screenshot.imageUrl)}
                referrerPolicy="no-referrer"
                alt={screenshot.imageAlt || t('screenshotAlt', { name })}
                sizes="800px"
                width={800}
                height={220}
                className="h-52 sm:h-60 w-auto rounded-xl border border-border bg-background object-contain shadow-2xs transition-all duration-200 hover:border-border-strong hover:shadow-xs"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
