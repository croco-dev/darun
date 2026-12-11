'use client';

import { useQuery } from '@apollo/client/react';
import { ProductTagsForm } from '@darun/products-feature';
import { TempProductBySlugOnProductTagsFormDocument } from '@darun/provider-graphql';
import { Button, Chip } from '@darun/ui';
import { AdminModal } from '@darun/ui-admin';
import { useDisclosure } from '@mantine/hooks';
import { DetailRailSection, railActionClassName } from '../ProductDetailLayout';

export function ProductDetailTagsSection({ slug }: { slug: string }) {
  const [opened, { open, close }] = useDisclosure(false);
  const { data, loading, error } = useQuery(TempProductBySlugOnProductTagsFormDocument, { variables: { slug } });
  const tags = data?.tempProductBySlug?.tags ?? [];

  return (
    <DetailRailSection
      title="태그"
      action={
        <Button
          type="button"
          variant="text"
          color="secondary"
          size="sm"
          aria-label="태그 편집"
          className={railActionClassName}
          onClick={open}
        >
          편집
        </Button>
      }
    >
      {loading ? (
        <p className="text-sm text-muted-foreground">불러오는 중…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          태그를 불러오지 못했습니다.
        </p>
      ) : tags.length ? (
        <ul className="flex flex-wrap gap-1" aria-label="연결된 태그">
          {tags.map(tag => (
            <li key={tag.id}>
              <Chip color="filledGray">{tag.name}</Chip>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">연결된 태그가 없습니다.</p>
      )}
      <AdminModal opened={opened} onClose={close} title="태그 편집">
        <ProductTagsForm slug={slug} />
      </AdminModal>
    </DetailRailSection>
  );
}
