'use client';

import { getCompanyFoundingDate } from '@darun/companies-domain/info';
import { EmptyState, formatCalendarDate } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { getLocalizedCompanyAddress, getLocalizedCompanyType } from '../../utils/localization';
import { ProductSectionContent, ProductSectionLoading } from '../ProductSectionContent';
import { OtherCompanyProducts } from './OtherCompanyProducts';
import { useProductCompany } from './useProductCompany';

type ProductCompanyViewProps = {
  company: ReturnType<typeof useProductCompany>['company'];
};

export const ProductCompany = bind(useProductCompany, ({ slug, company, error, refetch }) => (
  <ProductSectionContent error={error} refetch={refetch}>
    <ProductCompanyContent company={company} />
    {company && (
      <Suspense key={`${slug}/${company.id}`} fallback={<ProductSectionLoading kind="company" />}>
        <OtherCompanyProducts slug={slug} companyId={company.id} />
      </Suspense>
    )}
  </ProductSectionContent>
));

function ProductCompanyContent({ company }: ProductCompanyViewProps) {
  const t = useTranslations('ProductDetail');
  const locale = useLocale();
  const hasAnyInfo = Boolean(company?.name || company?.type || company?.address || company?.startAt);

  if (!hasAnyInfo) {
    return <EmptyState size="inline" title={t('company.empty')} />;
  }

  const rows = [
    { key: 'name', label: t('company.field.name'), value: company?.name },
    {
      key: 'type',
      label: t('company.field.type'),
      value: company?.type && (getLocalizedCompanyType(company.type, locale) ?? company.type),
    },
    {
      key: 'address',
      label: t('company.field.address'),
      value: company?.address && (getLocalizedCompanyAddress(company.address, locale) ?? company.address),
    },
    {
      key: 'foundedAt',
      label: t('company.field.foundedAt'),
      value: company?.startAt && (
        <time dateTime={new Date(company.startAt).toISOString()} className="tabular-nums">
          {formatCalendarDate(getCompanyFoundingDate(company.startAt), '-', locale)}
        </time>
      ),
    },
  ].filter(row => row.value);

  return (
    <dl className="divide-y divide-border rounded-card border border-border bg-background px-5 sm:px-6">
      {rows.map(row => (
        <div
          key={row.key}
          className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-4 py-3.5 sm:grid-cols-[7rem_minmax(0,1fr)]"
        >
          <dt className="text-sm text-muted-foreground">{row.label}</dt>
          <dd className="m-0 text-sm font-medium text-foreground break-words break-keep">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
