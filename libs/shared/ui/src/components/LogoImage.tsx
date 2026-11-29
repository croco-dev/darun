'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';
import { canOptimizeImage } from '../lib/image-optimization';

type LogoImageProps = Pick<ImageProps, 'alt' | 'width' | 'height' | 'className' | 'aria-hidden'> & {
  src?: string | null;
  fallbackSrc: string;
};

export function LogoImage({ src, fallbackSrc, ...props }: LogoImageProps) {
  const [previousSrc, setPreviousSrc] = useState(src);
  const [hasError, setHasError] = useState(false);
  if (previousSrc !== src) {
    setPreviousSrc(src);
    setHasError(false);
  }
  const resolvedSrc = !src || hasError ? fallbackSrc : src;

  return (
    <Image
      {...props}
      src={resolvedSrc}
      unoptimized={resolvedSrc === fallbackSrc || !canOptimizeImage(resolvedSrc)}
      onError={() => setHasError(true)}
    />
  );
}
