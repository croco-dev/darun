'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';
import { canOptimizeImage } from '../lib/image-optimization';
import { getMonogram } from '../lib/monogram';
import { cn } from '../lib/utils';

type LogoImageProps = Pick<ImageProps, 'alt' | 'width' | 'height' | 'className' | 'aria-hidden'> & {
  src?: string | null;
  fallbackSrc: string;
  /** When given, a missing or broken logo shows this name's first letter instead of the generic icon. */
  fallbackLabel?: string;
};

export function LogoImage({ src, fallbackSrc, fallbackLabel, ...props }: LogoImageProps) {
  const [previousSrc, setPreviousSrc] = useState(src);
  const [hasError, setHasError] = useState(false);
  if (previousSrc !== src) {
    setPreviousSrc(src);
    setHasError(false);
  }
  const usesFallback = !src || hasError;
  const monogram = fallbackLabel && getMonogram(fallbackLabel);

  if (usesFallback && monogram) {
    return (
      <span
        data-logo-fallback=""
        role={props['aria-hidden'] ? undefined : 'img'}
        aria-label={props['aria-hidden'] ? undefined : props.alt}
        aria-hidden={props['aria-hidden']}
        style={{ fontSize: Math.max(12, Math.round(Number(props.width ?? 48) * 0.42)) }}
        className={cn(
          'flex select-none items-center justify-center bg-muted font-semibold text-muted-foreground',
          props.className
        )}
      >
        {monogram}
      </span>
    );
  }

  const resolvedSrc = usesFallback ? fallbackSrc : src;
  return (
    <Image
      {...props}
      src={resolvedSrc}
      unoptimized={resolvedSrc === fallbackSrc || !canOptimizeImage(resolvedSrc)}
      onError={() => setHasError(true)}
    />
  );
}
