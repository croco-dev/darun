'use client';

import { EditProductCompany, ProductCompanyInfo } from '@darun/products-feature';
import { Button } from '@darun/ui';
import { AdminModal } from '@darun/ui-admin';
import { useDisclosure } from '@mantine/hooks';
import { useState } from 'react';
import { DetailRailSection, railActionClassName } from '../ProductDetailLayout';

export const ProductDetailCompanySection = ({ slug }: { slug: string }) => {
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);
  const [isSaving, setIsSaving] = useState(false);

  return (
    <DetailRailSection
      title="운영사"
      action={
        <Button
          type="button"
          variant="text"
          color="secondary"
          size="sm"
          aria-label="운영사 수정"
          className={railActionClassName}
          onClick={openEditModal}
        >
          수정
        </Button>
      }
    >
      <ProductCompanyInfo slug={slug} />
      <AdminModal
        opened={isEditModalOpened}
        onClose={() => {
          // Closing mid-save would drop the chosen company if the save fails.
          if (!isSaving) closeEditModal();
        }}
        title="운영사 수정"
      >
        {isEditModalOpened && (
          <EditProductCompany
            slug={slug}
            onSubmit={closeEditModal}
            onCancel={closeEditModal}
            onSavingChange={setIsSaving}
          />
        )}
      </AdminModal>
    </DetailRailSection>
  );
};
