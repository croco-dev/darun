'use client';

import { WriteMagazine } from '@darun/magazines-feature';
import { AdminPanel, AdminSectionBody } from '@darun/ui-admin';

export const MagazineWriteSection = () => (
  <AdminPanel className="max-w-3xl">
    <AdminSectionBody>
      <WriteMagazine />
    </AdminSectionBody>
  </AdminPanel>
);
