/** biome-ignore-all lint/security/noDangerouslySetInnerHtml: <explanation> */

import { AppIcon } from '@/components/AppIcon';
import { BackToListLink } from '@/components/BackToListLink';
import { ExpandableText } from '@/components/ExpandableText';
import { MemoCard } from '@/components/MemoCard';
import { TierBadge } from '@/components/TierBadge';
import { TierHistory } from '@/components/TierHistory';
import { supabase } from '@/lib/supabase';
import { getAppStoreUrl } from '@/utils/app-store';
import { summarizeDescription } from '@/utils/description';
import { getHighResImage } from '@/utils/image';
import {
  formatTierParam,
  getAppDetailTitle,
  getTierDescription,
  getTierLabel,
  TIER_CRITERIA_URL,
  type TierValue,
} from '@/utils/tier';
import { Button, ContentArea, ExternalLink, focusRingClassName } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { Suspense } from 'react';
import { buildShareMetadata, getIconShareImage } from '../../share-metadata';
import type { AppListRow } from '../app-list';

interface AppDetail {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  tier: TierValue;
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
        tier: data.tiers?.tier ?? null,
      };
    }

    return null;
  } catch (error) {
    unstable_rethrow(error);
    throw new Error('앱 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
}

export const revalidate = 3600;

/** The list that holds apps with this tier: a ranking tab, or the pending filter of the full list. */
function getTierListHref(tier: TierValue) {
  return tier === null ? `/apps?tier=${formatTierParam(tier)}` : `/?tier=${tier}`;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const app = await getAppDetail(id);

  if (!app) {
    return {
      title: '앱을 찾을 수 없음',
    };
  }

  const title = getAppDetailTitle(app.name, app.tier);
  const description = summarizeDescription(app.description) ?? `${app.name} 앱의 티어 랭킹 정보를 확인하세요.`;

  return {
    title,
    description,
    ...buildShareMetadata({
      title,
      description,
      path: `/apps/${id}`,
      image: app.iconUrl ? getIconShareImage(app.iconUrl, app.name) : undefined,
    }),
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
  const metaLinkClassName = `inline-flex min-h-10 items-center gap-1 rounded-md text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline ${focusRingClassName}`;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <ContentArea as="div" className="py-6 md:py-10">
        <div className="space-y-6">
          <BackToListLink appId={app.id} />

          <article className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <AppIcon src={app.iconUrl ? getHighResImage(app.iconUrl) : null} name={app.name} alt={app.name} size="lg" />

            <div className="min-w-0 flex-1">
              <h1 className="break-words text-2xl font-bold leading-tight tracking-tight text-foreground [word-break:keep-all] sm:text-3xl">
                {app.name}
              </h1>

              <ExpandableText className="mt-2 max-w-2xl" text={app.description || '설명이 아직 등록되지 않았습니다.'} />

              <div className="mt-4 flex flex-wrap items-center gap-x-3">
                <Link
                  href={getTierListHref(app.tier)}
                  aria-label={`${tierLabel} 앱 목록 보기`}
                  className={`inline-flex min-h-10 items-center rounded-md ${focusRingClassName}`}
                >
                  <TierBadge tier={app.tier} className="text-sm" />
                </Link>
                <a href={TIER_CRITERIA_URL} target="_blank" rel="noopener noreferrer" className={metaLinkClassName}>
                  티어는 어떻게 정하나요?
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </div>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {getTierDescription(app.tier)}
                {app.tier !== null && app.tier > 0 && ' 숫자가 작을수록 높은 티어입니다.'}
              </p>

              <Suspense fallback={null}>
                <MemoCard appId={app.id} />
              </Suspense>

              <Button
                as="a"
                href={appStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 min-h-10 gap-1.5"
              >
                App Store에서 보기
                <ExternalLink className="size-4" aria-hidden="true" />
              </Button>

              <Suspense fallback={null}>
                <TierHistory appId={app.id} />
              </Suspense>
            </div>
          </article>
        </div>
      </ContentArea>
    </>
  );
}
