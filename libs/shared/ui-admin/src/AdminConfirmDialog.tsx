'use client';

import { Button } from '@darun/ui';
import { ReactNode } from 'react';

import { AdminActions } from './AdminActions';
import { AdminModal } from './AdminModal';

export type AdminConfirmDialogProps = {
  opened: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function AdminConfirmDialog({
  opened,
  title,
  children,
  confirmLabel,
  cancelLabel = '취소',
  pending = false,
  onConfirm,
  onCancel,
}: AdminConfirmDialogProps) {
  return (
    <AdminModal opened={opened} onClose={pending ? () => undefined : onCancel} title={title} maxWidth="max-w-md">
      <div className="grid gap-3 text-sm text-dark-700">{children}</div>
      <AdminActions>
        <Button type="button" variant="contained" color="secondary" size="sm" disabled={pending} onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="button" color="danger" size="sm" disabled={pending} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </AdminActions>
    </AdminModal>
  );
}
