'use client';

import { Button, cn } from '@darun/ui';
import { AdminErrorState } from '@darun/ui-admin';
import { bind } from '@darun/utils-structure-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useProductInfo } from './useProductInfo';

const DEFAULT_LOGO = '/images/default-product-icon.svg';

export const ProductInfo = bind(useProductInfo, ({ name, logoUrl, summary, slug, loading, error, refetch }) => {
  const [imgSrc, setImgSrc] = useState(logoUrl || DEFAULT_LOGO);
  const logoRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setImgSrc(logoUrl || DEFAULT_LOGO);
  }, [logoUrl]);

  // A server-rendered image can fail before hydration attaches onError, leaving the alt text in the tile.
  useEffect(() => {
    const image = logoRef.current;
    if (image?.complete && image.naturalWidth === 0 && imgSrc !== DEFAULT_LOGO) setImgSrc(DEFAULT_LOGO);
  }, [imgSrc]);

  if (loading && !name) {
    return (
      <div
        className="flex items-start gap-3 animate-pulse motion-reduce:animate-none"
        aria-busy="true"
        aria-label="서비스 정보 불러오는 중"
      >
        <div className="h-16 w-16 rounded-xl border border-dark-200 bg-surface-200 shrink-0" />
        <div className="flex flex-col gap-2 flex-1">
          <div className="h-7 w-48 rounded bg-surface-200" />
          <div className="h-4 w-72 rounded bg-surface-200" />
          <div className="h-6 w-24 rounded bg-surface-200" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <AdminErrorState
        title="서비스 정보를 불러오지 못했습니다."
        error={error}
        action={
          <Button
            type="button"
            onClick={() => refetch()}
            variant="contained"
            color="primary"
            className="active:scale-[0.98] motion-reduce:transform-none select-none"
          >
            다시 시도
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex items-start gap-3">
      <Image
        ref={logoRef}
        src={imgSrc}
        unoptimized
        alt={`${name} 서비스 로고`}
        width={64}
        height={64}
        onError={() => setImgSrc(DEFAULT_LOGO)}
        className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-background object-contain text-2xs text-muted-foreground"
      />
      <div className="flex flex-col gap-1">
        <div className="flex flex-col gap-px">
          <h2 className="text-xl font-semibold text-foreground break-words [word-break:keep-all]">{name}</h2>
          <p
            className={cn(
              'text-sm break-words [word-break:keep-all]',
              summary ? 'text-muted-foreground' : 'text-muted-foreground italic'
            )}
          >
            {summary || '한 줄 소개가 없습니다.'}
          </p>
        </div>
        {slug && (
          <code className="inline-flex w-fit rounded-md bg-muted px-2 py-0.5 text-xs font-medium font-mono tabular-nums text-muted-foreground">
            {slug}
          </code>
        )}
      </div>
    </div>
  );
});
