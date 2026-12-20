'use client';

import { BookOpen, Calendar, EmptyState, focusRingClassName, PageHeading } from '@darun/ui';
import DOMPurify from 'isomorphic-dompurify';
import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { contentsId, renderMagazineSections, sectionPrefix } from './magazineSections';
import { ProductMentionDialog, type ProductMentions } from './ProductMentionDialog';

type MagazineArticleProps = {
  mentions?: ProductMentions;
  title: string;
  summary: string;
  body?: string | null;
  usage?: { heading: string; entries: readonly { label: string; value: string }[] } | null;
  badge: string;
  contentLabel: string;
  emptyLabel: string;
  sectionNavigation?: { label: string; back: string };
  backgroundImageUrl?: string | null;
  publication?: {
    authorName?: string | null;
    formattedDate: string;
    publishedAt?: string | null;
  };
};

export function MagazineArticle({
  title,
  summary,
  body,
  usage,
  badge,
  contentLabel,
  emptyLabel,
  sectionNavigation,
  mentions,
  backgroundImageUrl,
  publication,
}: MagazineArticleProps) {
  const { html: content, sections } = sectionNavigation
    ? renderMagazineSections(body ?? '', sectionNavigation.back, mentions)
    : { html: DOMPurify.sanitize(body ?? '', { USE_PROFILES: { html: true } }), sections: [] };
  const articleRef = useRef<HTMLElement>(null);
  const showContents = !!sectionNavigation && sections.length > 0;

  useEffect(() => {
    if (!showContents) return;
    const id = window.location.hash.slice(1);
    if (id !== contentsId && !id.startsWith(sectionPrefix)) return;
    const target = document.getElementById(id);
    if (!target || !articleRef.current?.contains(target)) return;

    target.scrollIntoView();
    target.focus({ preventScroll: true });
  }, [content, showContents]);
  const { authorName, formattedDate, publishedAt } = publication ?? {};
  const authorInitial = authorName ? authorName.trim().charAt(0).toUpperCase() : null;

  return (
    <>
      <div className="relative overflow-hidden rounded-card-xl border border-white/10 ring-1 ring-black/20 py-8 shadow-card sm:py-12 lg:py-14">
        {backgroundImageUrl ? (
          <Image
            className="absolute inset-0 rounded-card-xl object-cover"
            src={backgroundImageUrl}
            alt=""
            aria-hidden="true"
            fill
            sizes="100vw"
            priority
          />
        ) : (
          <div className="absolute inset-0 rounded-card-xl bg-gradient-to-br from-dark-800 to-dark-900" />
        )}
        <div className="absolute inset-0 rounded-card-xl bg-gradient-to-t from-dark-950/85 via-dark-900/65 to-dark-900/45 backdrop-blur-[1px]" />
        <div className="relative z-10 flex flex-col gap-5 px-6 sm:px-8 lg:px-12">
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/20 bg-white/15 px-3 py-1 text-xs font-semibold text-white/95 shadow-2xs backdrop-blur-md">
            <BookOpen size={13} className="shrink-0 stroke-[2.25] text-white/90" aria-hidden="true" />
            <span className="whitespace-nowrap">{badge}</span>
          </div>
          <div className="flex max-w-3xl flex-col gap-3">
            <PageHeading tone="inverse" title={title} subtitle={summary || undefined} />
            {publication && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-medium text-white/80 sm:text-sm">
                {authorName && (
                  <div className="flex items-center gap-1.5">
                    {authorInitial && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/20 text-2xs font-bold text-white ring-1 ring-white/40 backdrop-blur-xs shadow-2xs">
                        {authorInitial}
                      </span>
                    )}
                    <span className="font-semibold text-white/95 whitespace-nowrap">{authorName}</span>
                  </div>
                )}
                {authorName && formattedDate && (
                  <span aria-hidden="true" className="select-none text-white/40">
                    ∙
                  </span>
                )}
                {formattedDate && (
                  <div className="flex items-center gap-1.5 text-white/75">
                    <Calendar size={14} className="shrink-0 stroke-[2] text-white/70" aria-hidden="true" />
                    <time className="tabular-nums whitespace-nowrap" dateTime={publishedAt ?? undefined}>
                      {formattedDate}
                    </time>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <article
        ref={articleRef}
        aria-label={contentLabel}
        className="min-w-0 rounded-card-lg border border-border bg-background p-5 text-foreground shadow-card sm:p-6 md:p-8"
      >
        {usage && (
          <section aria-label={usage.heading} className="mb-6 rounded-card border border-border bg-muted p-4 sm:p-5">
            <h2 className="mb-3 font-semibold">{usage.heading}</h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {usage.entries.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="font-medium text-muted-foreground">{label}</dt>
                  <dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {showContents && (
          <nav
            id={contentsId}
            tabIndex={-1}
            aria-label={sectionNavigation.label}
            className="mb-6 scroll-mt-32 rounded-card border border-border bg-muted p-4 sm:p-5 md:scroll-mt-20"
          >
            <p className="mb-2 font-semibold text-foreground">{sectionNavigation.label}</p>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {sections.map(section => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className={`${focusRingClassName} underline decoration-border-strong underline-offset-2 hover:text-foreground`}
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        {content.trim() ? (
          <div
            className="min-w-0 max-w-none break-words leading-relaxed [&_[id^=magazine-section-]]:scroll-mt-32 md:[&_[id^=magazine-section-]]:scroll-mt-20 [&>*:first-child]:mt-0 [&_h1]:my-6 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h4]:my-4 [&_h4]:font-semibold [&_p]:my-3 [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_img]:my-5 [&_img]:h-auto [&_img]:max-w-full [&_figure]:my-5 [&_figure_img]:my-0 [&_figcaption]:mt-2 [&_figcaption]:text-sm [&_figcaption]:wrap-anywhere [&_figcaption_small]:block [&_figcaption_small]:text-muted-foreground [&_blockquote]:my-5 [&_blockquote]:border-l-4 [&_blockquote]:border-brown-500 [&_blockquote]:pl-4 [&_pre]:my-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-4 [&_code]:font-mono [&_table]:my-5 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2"
            dangerouslySetInnerHTML={{ __html: content }}
          />
        ) : (
          <EmptyState size="sm" titleAs="p" title={emptyLabel} />
        )}
      </article>
      {mentions && <ProductMentionDialog article={articleRef} mentions={mentions} />}
    </>
  );
}
