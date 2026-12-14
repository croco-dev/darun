'use client';

import { AlertCircle, Button, Heart, useToast } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useLocale, useTranslations } from 'next-intl';
import { memo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CompareButton } from '../CompareButton';
import { ProductLinkActions } from '../ProductLinks';
import { ProductSectionLoading } from '../ProductSectionContent';
import { VoteCountRetry } from '../ProductVoteCount';
import { useProductUserAction } from './useProductUserAction';

export const ProductUserAction = bind(
  useProductUserAction,
  ({
    voteCount,
    voteCountUnavailable,
    voteCountLoading,
    retryVoteCount,
    upvoteProduct,
    voted,
    loading,
    error,
    slug,
    success,
  }) => {
    const { addToast } = useToast();
    const locale = useLocale();
    const t = useTranslations('ProductDetail.action');
    const tDetail = useTranslations('ProductDetail');
    const [copyStatus, setCopyStatus] = useState<'idle' | 'pending' | 'failed'>('idle');
    const [copyAttempt, setCopyAttempt] = useState(0);
    const hasShownSuccessToastRef = useRef(false);
    const prevErrorRef = useRef<string | null>(null);

    const voteLabel = voted ? t('upvoted') : t('upvote');

    useEffect(() => {
      hasShownSuccessToastRef.current = false;
      prevErrorRef.current = null;
      setCopyStatus('idle');
    }, [slug]);
    useEffect(() => {
      if (error && error !== prevErrorRef.current) {
        addToast(error, 'error');
        hasShownSuccessToastRef.current = false;
      } else if (success && !hasShownSuccessToastRef.current) {
        addToast(t('voteSuccess'), 'success');
        hasShownSuccessToastRef.current = true;
      } else if (!voted) {
        hasShownSuccessToastRef.current = false;
      }
      prevErrorRef.current = error;
    }, [error, success, voted, loading, addToast, t]);

    const handleCopyLink = async () => {
      if (copyStatus === 'pending') return;
      setCopyAttempt(attempt => attempt + 1);
      setCopyStatus('pending');
      try {
        await navigator.clipboard.writeText(window.location.href);
      } catch {
        setCopyStatus('failed');
        return;
      }
      setCopyStatus('idle');
      addToast(t('copySuccess'), 'success');
    };
    const latestCopyLink = useRef(handleCopyLink);
    useEffect(() => {
      latestCopyLink.current = handleCopyLink;
    });
    const copyLink = useCallback(() => void latestCopyLink.current(), []);

    return (
      <div className="flex flex-col gap-2 sm:items-end">
        {/* Below sm the official site gets a row of its own and the two secondary actions share the next row. */}
        <div className="flex flex-wrap gap-2 sm:flex-nowrap sm:justify-end">
          <div
            role="group"
            tabIndex={-1}
            aria-label={tDetail('links')}
            className="order-last flex min-w-0 gap-2 focus:outline-none has-[[data-hero-primary]]:order-first has-[[data-hero-primary]]:basis-full has-[[role=alert]]:basis-full has-[[role=alert]]:flex-wrap sm:order-last sm:has-[[data-hero-primary]]:order-last sm:has-[[data-hero-primary]]:basis-auto"
          >
            <ProductLinksSlot slug={slug} onCopyLink={copyLink} />
          </div>
          <CompareButton slug={slug} source="direct" className="min-w-0 flex-1 sm:flex-none" />
          <Button
            variant="shadow"
            color="secondary"
            size="md"
            onClick={upvoteProduct}
            // A completed vote stays fully opaque; disabled styling would read as a failed or unavailable action.
            disabled={loading}
            aria-disabled={voted || undefined}
            data-testid="upvote-btn"
            aria-label={voteLabel}
            aria-pressed={voted}
            aria-busy={loading || undefined}
            title={voteLabel}
            className={`group h-10 min-w-0 flex-1 gap-2 px-3.5 sm:h-11 sm:flex-none sm:px-4 ${voted ? 'cursor-default border-foreground bg-muted' : ''}`}
          >
            {loading ? (
              <span
                data-testid="upvote-loading"
                className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-b-transparent motion-reduce:animate-none"
              />
            ) : error ? (
              <span data-testid="upvote-error" className="inline-flex items-center text-destructive" title={error}>
                <AlertCircle size={16} className="shrink-0 stroke-[2.25]" aria-hidden="true" />
              </span>
            ) : (
              <Heart
                size={16}
                aria-hidden="true"
                className={`shrink-0 transition-colors duration-150 ${
                  voted ? 'fill-current' : 'fill-transparent text-muted-foreground group-hover:text-foreground'
                }`}
              />
            )}
            <span className="whitespace-nowrap select-none">{voteLabel}</span>
            <span
              aria-hidden="true"
              className="border-l border-border pl-2 text-muted-foreground tabular-nums select-none"
            >
              {voteCount === null ? '—' : voteCount.toLocaleString(locale)}
            </span>
          </Button>
        </div>
        {voteCountUnavailable && <VoteCountRetry loading={voteCountLoading} retry={retryVoteCount} />}
        <output className={copyStatus === 'failed' ? 'max-w-xs text-sm text-destructive' : 'sr-only'}>
          {copyStatus === 'failed' && <span key={copyAttempt}>{t('copyFailed')}</span>}
        </output>
      </div>
    );
  }
);

// The links load on their own after the rest of the hero. Until their server markup is hydrated, any new
// props make React drop that markup and mount the links again, which replaces a menu button someone may
// already have focused. Vote and compare updates re-render the hero, so this slot takes only stable props.
const ProductLinksSlot = memo(function ProductLinksSlot({
  slug,
  onCopyLink,
}: {
  slug: string;
  onCopyLink: () => void;
}) {
  return (
    <Suspense
      fallback={
        <div data-hero-primary="" className="flex-1">
          <ProductSectionLoading kind="links" />
        </div>
      }
    >
      <ProductLinkActions slug={slug} onCopyLink={onCopyLink} />
    </Suspense>
  );
});
