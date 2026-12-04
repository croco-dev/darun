'use client';

import { AlertCircle, Button, Check, Copy, Heart, useToast } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { CompareButton } from '../CompareButton';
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
    const [copyStatus, setCopyStatus] = useState<'idle' | 'pending' | 'copied' | 'failed'>('idle');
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
      if (copyStatus !== 'copied') return;
      const timer = setTimeout(() => setCopyStatus('idle'), 2000);
      return () => clearTimeout(timer);
    }, [copyStatus]);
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
      setCopyStatus('copied');
      addToast(t('copySuccess'), 'success');
    };

    const copied = copyStatus === 'copied';
    const copyLabel = copied ? t('copied') : t('copyLink');

    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="shadow"
          color={voted ? 'primary' : 'secondary'}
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
          className={`group h-10 gap-2 px-3.5 sm:h-11 sm:px-4 ${voted ? 'cursor-default active:scale-100' : ''}`}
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
          <span className="select-none whitespace-nowrap">{voteLabel}</span>
          <span
            aria-hidden="true"
            className={`select-none border-l pl-2 tabular-nums ${voted ? 'border-white/30' : 'border-border text-muted-foreground'}`}
          >
            {voteCount === null ? '—' : voteCount.toLocaleString(locale)}
          </span>
        </Button>
        {voteCountUnavailable && <VoteCountRetry loading={voteCountLoading} retry={retryVoteCount} />}
        <CompareButton slug={slug} source="direct" />
        <Button
          type="button"
          variant="shadow"
          color="secondary"
          size="md"
          onClick={handleCopyLink}
          data-testid="share-btn"
          aria-label={copyLabel}
          aria-disabled={copyStatus === 'pending'}
          title={copyLabel}
          className="group flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center p-0 transition-all duration-150 active:scale-[0.98] border-dark-150 bg-white text-dark-800 shadow-button hover:border-dark-300 hover:bg-surface-100 hover:text-dark-950 hover:shadow-button-hover motion-reduce:transform-none motion-reduce:transition-none"
        >
          <div className="flex items-center justify-center">
            {copied ? (
              <Check size={16} className="text-leaf-600 stroke-[2.25] shrink-0" aria-hidden="true" />
            ) : (
              <Copy
                size={16}
                aria-hidden="true"
                className="text-dark-500 stroke-[2] shrink-0 transition-colors duration-150 group-hover:text-dark-900"
              />
            )}
          </div>
        </Button>
        <output className={copyStatus === 'failed' ? 'basis-full max-w-xs text-sm text-cherry-700' : 'sr-only'}>
          {copyStatus === 'failed' && <span key={copyAttempt}>{t('copyFailed')}</span>}
        </output>
      </div>
    );
  }
);
