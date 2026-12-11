'use client';

import { EditProductCompany, ProductCompanyInfo } from '@darun/products-feature';
import { Button } from '@darun/ui';
import { AdminModal } from '@darun/ui-admin';
import { useDisclosure } from '@mantine/hooks';
import { DetailRailSection, railActionClassName } from '../ProductDetailLayout';

export const ProductDetailCompanySection = ({ slug }: { slug: string }) => {
  const [isEditModalOpened, { open: openEditModal, close: closeEditModal }] = useDisclosure(false);

  return (
    <DetailRailSection
      title="운영사"
      action={
        <Button
          type="button"
          variant="text"
          color="secondary"
          size="sm"
          aria-label="운영사 편집"
          className={railActionClassName}
          onClick={openEditModal}
        >
          편집
        </Button>
      }
    >
      <ProductCompanyInfo slug={slug} />
      <AdminModal opened={isEditModalOpened} onClose={closeEditModal} title="운영사 수정">
        <EditProductCompany slug={slug} onSubmit={closeEditModal} onCancel={closeEditModal} />
      </AdminModal>
    </DetailRailSection>
  );
};
