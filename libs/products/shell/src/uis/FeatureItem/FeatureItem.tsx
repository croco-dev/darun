import { canOptimizeImage } from '@darun/ui';
import Image from 'next/image';

type FeatureItemProps = {
  emoji?: string;
  name: string;
  description?: string;
  screenshots?: {
    id: string;
    imageAlt: string;
    imageUrl: string;
  }[];
};

export const FeatureItem = ({ emoji, name, description, screenshots }: FeatureItemProps) => (
  <div className="rounded-card border border-border bg-background p-5 sm:p-6">
    <div className="flex w-full flex-col gap-4">
      <div className="flex items-start gap-3.5">
        {emoji && (
          <span className="shrink-0 select-none pt-0.5 text-xl leading-none" aria-hidden="true">
            {emoji}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col pt-0.5">
          <h3 className="text-base font-semibold leading-snug tracking-tight text-foreground [word-break:keep-all]">
            {name}
          </h3>
          {description && (
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground [word-break:keep-all]">{description}</p>
          )}
        </div>
      </div>
      {screenshots && screenshots.length > 0 && (
        <div
          role="region"
          aria-label={`${name} screenshots`}
          tabIndex={0}
          className="flex w-full gap-3 overflow-x-auto px-0.5 pt-1 pb-2 scrollbar-hide snap-x snap-mandatory scroll-smooth scroll-pl-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
        >
          {screenshots.map(screenshot => (
            <div key={screenshot.id} className="shrink-0 snap-start">
              <Image
                src={screenshot.imageUrl}
                unoptimized={!canOptimizeImage(screenshot.imageUrl)}
                referrerPolicy="no-referrer"
                alt={screenshot.imageAlt || `${name} feature screenshot`}
                sizes="800px"
                width={800}
                height={220}
                className="h-52 sm:h-60 w-auto rounded-xl border border-dark-150 bg-white object-contain shadow-2xs transition-all duration-200 hover:border-dark-300 hover:shadow-xs"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);
