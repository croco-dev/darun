'use client';

import { EditProductCompany } from '@darun/products-feature';
import { AdminPanel, AdminSectionBody } from '@darun/ui-admin';

export function ProductCompanyEditSection({ slug }: { slug: string }) {
  return (
    <AdminPanel className="max-w-2xl">
      <AdminSectionBody>
        <EditProductCompany slug={slug} />
      </AdminSectionBody>
    </AdminPanel>
  );
}
