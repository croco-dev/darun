'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { ProductPreviousNamesForm } from '@darun/products-feature';
import { TempProductBySlugOnProductPreviousNamesSectionDocument } from '@darun/provider-graphql';
import { Button, Chip } from '@darun/ui';
import { AdminModal } from '@darun/ui-admin';
import { useDisclosure } from '@mantine/hooks';
import { DetailRailSection, railActionClassName } from '../ProductDetailLayout';

gql`
  query TempProductBySlugOnProductPreviousNamesSection($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
      previousNames
    }
  }
`;

export function ProductDetailPreviousNamesSection({ slug }: { slug: string }) {
  const [opened, { open, close }] = useDisclosure(false);
  const { data, loading, error } = useQuery(TempProductBySlugOnProductPreviousNamesSectionDocument, {
    variables: { slug },
  });
  const previousNames = data?.tempProductBySlug?.previousNames ?? [];

  return (
    <DetailRailSection
      title="이전 이름"
      action={
        <Button
          type="button"
          variant="text"
          color="secondary"
          size="sm"
          aria-label="이전 이름 수정"
          className={railActionClassName}
          onClick={open}
        >
          수정
        </Button>
      }
    >
      {loading ? (
        <p className="text-sm text-muted-foreground">불러오는 중…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          이전 이름을 불러오지 못했습니다.
        </p>
      ) : previousNames.length ? (
        <ul className="flex flex-wrap gap-1" aria-label="등록된 이전 이름">
          {previousNames.map(name => (
            <li key={name}>
              <Chip color="filledGray">{name}</Chip>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">등록된 이전 이름이 없습니다.</p>
      )}
      <AdminModal opened={opened} onClose={close} title="이전 이름 수정">
        <ProductPreviousNamesForm slug={slug} />
      </AdminModal>
    </DetailRailSection>
  );
}
