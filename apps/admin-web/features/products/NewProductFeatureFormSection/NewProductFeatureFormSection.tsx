'use client';

import { NewProductFeatureForm } from '@darun/products-feature';
import { Button, Smile } from '@darun/ui';
import { AdminField, AdminInput, AdminTextarea, AdminActions, UnsavedChangesGuard } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import data from '@emoji-mart/data';
import Picker from '@emoji-mart/react';
import { useEffect, useRef } from 'react';

type NewProductFeatureFormSectionProps = {
  productSlug: string;
};

export const NewProductFeatureFormSection = ({ productSlug }: NewProductFeatureFormSectionProps) => {
  const detailsRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (detailsRef.current && detailsRef.current.open && !detailsRef.current.contains(e.target as Node)) {
        detailsRef.current.open = false;
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
    };
  }, []);

  return (
    <NewProductFeatureForm productSlug={productSlug}>
      {({ form, pickEmoji, loading, submitError }) => (
        <div className="flex flex-col gap-3">
          <AdminField label="이름" error={form.errors.name}>
            <AdminInput
              key={form.key('name')}
              name="name"
              disabled={loading}
              placeholder="예: 실시간 검색"
              {...form.getInputProps('name')}
            />
          </AdminField>
          <AdminField label="이모지" error={form.errors.emoji}>
            <div className="relative">
              <AdminInput
                key={form.key('emoji')}
                name="emoji"
                disabled={loading}
                className="pr-28"
                {...form.getInputProps('emoji')}
              />
              <details
                ref={detailsRef}
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 ${loading ? 'pointer-events-none opacity-50' : ''}`}
              >
                <summary
                  className="list-none inline-flex min-h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary select-none motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  aria-label="이모지 선택기 열기"
                >
                  <Smile size={13} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="whitespace-nowrap">이모지 선택</span>
                </summary>
                <div className="absolute right-0 top-full z-10 mt-2 overflow-hidden rounded-xl border border-border bg-background shadow-elevated">
                  <Picker
                    data={data}
                    onEmojiSelect={(emoji: { native: string }) => {
                      pickEmoji(emoji);
                      if (detailsRef.current) {
                        detailsRef.current.open = false;
                      }
                    }}
                  />
                </div>
              </details>
            </div>
          </AdminField>
          <AdminField label="짧은 설명" error={form.errors.summary}>
            <AdminTextarea
              key={form.key('summary')}
              name="summary"
              disabled={loading}
              placeholder="예: 서비스의 핵심 기능을 한 문장으로 설명해 주세요."
              rows={4}
              {...form.getInputProps('summary')}
            />
          </AdminField>
          <AdminActions error={submitError}>
            <Button
              as={Link}
              href={`/products/${productSlug}`}
              variant="contained"
              color="secondary"
              size="md"
              disabled={loading}
            >
              <span className="whitespace-nowrap">취소</span>
            </Button>
            <Button type="submit" size="md" variant="contained" color="primary" disabled={loading}>
              <span className="whitespace-nowrap">{loading ? '등록 중...' : '등록'}</span>
            </Button>
          </AdminActions>
          <UnsavedChangesGuard unsaved={() => form.isDirty()} />
        </div>
      )}
    </NewProductFeatureForm>
  );
};
