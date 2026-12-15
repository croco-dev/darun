'use client';

import { Button, cn } from '@darun/ui';
import { useEffect, useId, useRef, useState } from 'react';

/** Shows the first three lines and offers the rest only when the text is actually cut off. */
export function ExpandableText({ text, className }: { text: string; className?: string }) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isClamped, setIsClamped] = useState(false);
  const textId = useId();

  useEffect(() => {
    const element = textRef.current;
    if (!element || isExpanded || typeof ResizeObserver === 'undefined') return;
    const measure = () => setIsClamped(element.scrollHeight > element.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isExpanded, text]);

  return (
    <div className={className}>
      <p
        id={textId}
        ref={textRef}
        className={cn(
          'whitespace-pre-line text-base leading-relaxed text-muted-foreground [word-break:keep-all]',
          !isExpanded && 'line-clamp-3'
        )}
      >
        {text}
      </p>
      {(isClamped || isExpanded) && (
        <Button
          variant="text"
          size="sm"
          aria-expanded={isExpanded}
          aria-controls={textId}
          className="-ml-2 mt-1 min-h-10 px-2"
          onClick={() => setIsExpanded(value => !value)}
        >
          {isExpanded ? '접기' : '더 보기'}
        </Button>
      )}
    </div>
  );
}
