/** biome-ignore-all lint/security/noDangerouslySetInnerHtml: <explanation> */

import { AppIcon } from '@/components/AppIcon';
import { MemoCard } from '@/components/MemoCard';
import { cardClassName } from '@/components/styles';
import { supabase } from '@/lib/supabase';
import { getAppStoreUrl } from '@/utils/app-store';
import { getHighResImage } from '@/utils/image';
import { getTierChipColor, getTierLabel, TIER_CRITERIA_URL } from '@/utils/tier';
import { Button, ChevronLeft, Chip, ContentArea, ExternalLink, focusRingClassName } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { Suspense } from 'react';
import type { AppListRow } from '../app-list';

interface AppDetail {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  tier: number | null;
  appStoreId: string;
}

async function getAppDetail(id: string): Promise<AppDetail | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;

  try {
    const { data, error } = await supabase
      .from('apps')
      .select(
        `
        id,
        name,
        description,
        icon_url,
        app_store_id,
        tiers (
          tier
        )
      `
      )
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<(AppListRow & { app_store_id: string }) | null, { merge: false }>();

    if (error) throw error;

    if (data) {
      return {
        id: data.id,
        name: data.name,
        description: data.description,
        iconUrl: data.icon_url,
        appStoreId: data.app_store_id,
        tier: data.tiers?.tier ?? 0,
      };
    }

    return null;
  } catch (error) {
    unstable_rethrow(error);
    throw new Error('앱 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
}

export const revalidate = 3600;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const app = await getAppDetail(id);

  if (!app) {
    return {
      title: '앱을 찾을 수 없음',
    };
  }

  const title = `${app.name} - ${getTierLabel(app.tier)}`;
  const description = app.description || `${app.name} 앱의 티어 랭킹 정보를 확인하세요.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: app.iconUrl
        ? [
            {
              url: app.iconUrl,
              width: 512,
              height: 512,
              alt: app.name,
            },
          ]
        : undefined,
    },
    twitter: {
      card: 'summary',
      title,
      description,
      images: app.iconUrl ? [app.iconUrl] : undefined,
    },
  };
}

export default async function AppDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const app = await getAppDetail(id);

  if (!app) {
    notFound();
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://tier.darun.io';

  const appStoreUrl = getAppStoreUrl(app.appStoreId);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name,
    description: app.description || `${app.name} 앱의 티어 랭킹 정보`,
    applicationCategory: 'MobileApplication',
    operatingSystem: 'iOS',
    offers: {
      '@type': 'Offer',
      url: appStoreUrl,
    },
    image: app.iconUrl,
    url: `${siteUrl}/apps/${app.id}`,
  };

  const tierLabel = getTierLabel(app.tier);
  const secondaryLinkClassName = `inline-flex min-h-10 items-center gap-1 rounded-lg text-sm text-muted-foreground hover:text-foreground ${focusRingClassName}`;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <ContentArea as="div" className="py-6 md:py-10">
        <div className="space-y-4">
          <Link href="/apps" className={secondaryLinkClassName}>
            <ChevronLeft className="size-4" aria-hidden="true" />앱 목록으로
          </Link>

          <article className={`${cardClassName} space-y-5 p-5 md:p-6`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <AppIcon
                src={app.iconUrl ? getHighResImage(app.iconUrl) : null}
                alt={app.name}
                className="size-20 rounded-card p-2 sm:size-24"
              />

              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {app.tier ? (
                    <Link
                      href={`/?tier=${app.tier}`}
                      aria-label={`${tierLabel} 앱 목록 보기`}
                      className={`inline-flex min-h-10 items-center rounded-md ${focusRingClassName}`}
                    >
                      <Chip color={getTierChipColor(app.tier)}>{tierLabel}</Chip>
                    </Link>
                  ) : (
                    <Chip color={getTierChipColor(app.tier)}>{tierLabel}</Chip>
                  )}
                  <a
                    href={TIER_CRITERIA_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={secondaryLinkClassName}
                  >
                    티어는 어떻게 정하나요?
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                </div>

                <div>
                  <h1 className="break-words text-2xl font-extrabold leading-tight tracking-tight text-foreground [word-break:keep-all] sm:text-3xl">
                    {app.name}
                  </h1>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">
                    {app.description || '설명이 아직 등록되지 않았습니다.'}
                  </p>
                </div>

                <p className="inline-flex rounded-lg bg-muted px-2 py-1 text-xs text-muted-foreground">
                  App Store ID {app.appStoreId}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <Button as="a" href={appStoreUrl} target="_blank" rel="noopener noreferrer" className="min-h-10 gap-1.5">
                App Store에서 보기
                <ExternalLink className="size-4" aria-hidden="true" />
              </Button>
              <Link href="/" className={secondaryLinkClassName}>
                랭킹으로 돌아가기
              </Link>
            </div>
          </article>

          <Suspense fallback={null}>
            <MemoCard appId={app.id} />
          </Suspense>
        </div>
      </ContentArea>
    </>
  );
}
