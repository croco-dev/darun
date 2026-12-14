'use client';

import { cn } from '@darun/ui';
import { useEffect, useRef, useState } from 'react';

const sizeClassNames = {
  sm: 'size-10 text-base',
  md: 'size-12 text-lg',
  lg: 'size-20 text-3xl sm:size-24 sm:text-4xl',
} as const;

interface AppIconProps {
  src: string | null;
  /** Shown as a first-letter monogram when the App Store icon is missing or fails to load. */
  name: string;
  /** Accessible name; omit when the app name is already next to the icon. */
  alt?: string;
  size?: keyof typeof sizeClassNames;
  lazy?: boolean;
}

// App Store icons are drawn with the iOS corner radius and a hairline so white icons stay visible.
const iconShapeClassName = 'shrink-0 rounded-[22%] outline -outline-offset-1 outline-border';

export function AppIcon({ src, name, alt = '', size = 'md', lazy = false }: AppIconProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    // An error that fired before hydration has no listener yet, so check the finished image once mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reads the browser's load result for this source.
    if (src && image?.complete && image.naturalWidth === 0) setFailedSrc(src);
  }, [src]);

  if (src && failedSrc !== src) {
    return (
      <img
        ref={imageRef}
        onError={() => setFailedSrc(src)}
        src={src}
        alt={alt}
        width={120}
        height={120}
        loading={lazy ? 'lazy' : undefined}
        decoding="async"
        className={cn(iconShapeClassName, sizeClassNames[size], 'bg-background object-cover')}
      />
    );
  }

  return (
    <span
      role={alt ? 'img' : undefined}
      aria-label={alt ? `${alt} 아이콘 없음` : undefined}
      aria-hidden={alt ? undefined : true}
      className={cn(
        iconShapeClassName,
        sizeClassNames[size],
        'flex select-none items-center justify-center bg-muted font-semibold text-muted-foreground'
      )}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
