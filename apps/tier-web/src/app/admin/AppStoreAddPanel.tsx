'use client';

import { Button, PageHeading, Plus, X } from '@darun/ui';
import { useId, useState } from 'react';
import { AppStoreScrapeForm } from './AppStoreScrapeForm';

/** Keeps the app list first; the App Store search opens from the page header and keeps its results while closed. */
export function AppStoreAddPanel() {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();

  return (
    <section className="space-y-4 border-b border-border pb-6 md:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeading size="sm" title="앱 관리" />
        <Button
          variant={isOpen ? 'contained' : 'base'}
          color={isOpen ? 'secondary' : 'primary'}
          className="min-h-10 gap-1.5"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen(value => !value)}
        >
          {isOpen ? <X className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
          {isOpen ? '앱 추가 닫기' : 'App Store에서 앱 추가'}
        </Button>
      </div>
      <div id={panelId} hidden={!isOpen}>
        <AppStoreScrapeForm />
      </div>
    </section>
  );
}
