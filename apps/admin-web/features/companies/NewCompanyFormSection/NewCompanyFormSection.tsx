'use client';

import { NewCompanyForm } from '@darun/companies-feature';
import { AdminPanel, AdminSectionBody } from '@darun/ui-admin';

export const NewCompanyFormSection = () => {
  return (
    <AdminPanel className="max-w-2xl">
      <AdminSectionBody>
        <NewCompanyForm />
      </AdminSectionBody>
    </AdminPanel>
  );
};
