import { cn, ImageOff } from '@darun/ui';

interface AppIconProps {
  src: string | null;
  alt?: string;
  className?: string;
  lazy?: boolean;
}

export function AppIcon({ src, alt = '', className, lazy = false }: AppIconProps) {
  return (
    <div className={cn('flex shrink-0 items-center justify-center border border-border bg-background', className)}>
      {src ? (
        <img
          src={src}
          alt={alt}
          width={120}
          height={120}
          loading={lazy ? 'lazy' : undefined}
          decoding="async"
          className="size-full rounded-[20%] object-contain"
        />
      ) : (
        <div
          role="img"
          aria-label={alt ? `${alt} 아이콘 없음` : undefined}
          aria-hidden={alt ? undefined : true}
          className="flex size-full items-center justify-center rounded-[20%] bg-muted text-muted-foreground"
        >
          <ImageOff className="size-1/3" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
