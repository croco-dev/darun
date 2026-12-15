'use client';

import { ExistingProductCandidatesPanel, NewProductForm } from '@darun/products-feature';
import { Button } from '@darun/ui';
import {
  AdminPanel,
  AdminSectionHeader,
  AdminSectionBody,
  AdminField,
  AdminInput,
  AdminTextarea,
  AdminActions,
  UnsavedChangesGuard,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import { useEffect, useState } from 'react';

export const NewProductFormSection = () => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  return (
    <NewProductForm>
      {({ form, loading, isUploading, cancelUpload, candidates, submitError }) => (
        <AdminPanel>
          <AdminSectionHeader title="직접 등록" />
          <AdminSectionBody>
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminField label="이름" error={form.errors.name}>
                <AdminInput name="name" disabled={loading} placeholder="예: 네이버" {...form.getInputProps('name')} />
              </AdminField>
              <AdminField label="주소" error={form.errors.slug}>
                <AdminInput
                  name="slug"
                  disabled={loading}
                  placeholder="예: naver"
                  leadingText="darun.io/ko/products/"
                  className="font-mono"
                  {...form.getInputProps('slug')}
                />
              </AdminField>
            </div>
            <AdminField label="공식 사이트 URL" optional error={form.errors.officialUrl}>
              <AdminInput
                name="officialUrl"
                inputMode="url"
                disabled={loading}
                placeholder="https://example.com"
                {...form.getInputProps('officialUrl')}
              />
            </AdminField>
            <ExistingProductCandidatesPanel candidates={candidates} />
            <AdminField label="짧은 설명" error={form.errors.summary}>
              <AdminTextarea
                name="summary"
                disabled={loading}
                rows={3}
                placeholder="예: 서비스의 핵심 용도를 한두 문장으로 요약해 주세요."
                {...form.getInputProps('summary')}
              />
            </AdminField>
            <AdminField label="로고" error={form.errors.file}>
              <div className="flex flex-col gap-2">
                <AdminInput
                  name="file"
                  type="file"
                  disabled={loading}
                  accept="image/png,image/jpeg,image/webp"
                  onChange={event => {
                    const file = event.currentTarget.files?.[0] ?? undefined;
                    if (file && !file.type.startsWith('image/')) {
                      notifications.show({
                        message: '이미지 파일(PNG, JPEG, WebP)만 업로드할 수 있습니다.',
                        color: 'red',
                      });
                      event.currentTarget.value = '';
                      form.getInputProps('file').onChange(undefined);
                      if (previewUrl) {
                        URL.revokeObjectURL(previewUrl);
                        setPreviewUrl(null);
                      }
                      return;
                    }
                    const MAX_LOGO_SIZE = 5 * 1024 * 1024;
                    if (file && file.size > MAX_LOGO_SIZE) {
                      notifications.show({
                        message: '로고 이미지는 5MB 이하만 업로드할 수 있습니다.',
                        color: 'red',
                      });
                      event.currentTarget.value = '';
                      form.getInputProps('file').onChange(undefined);
                      if (previewUrl) {
                        URL.revokeObjectURL(previewUrl);
                        setPreviewUrl(null);
                      }
                      return;
                    }
                    form.getInputProps('file').onChange(file);
                    if (previewUrl) {
                      URL.revokeObjectURL(previewUrl);
                    }
                    if (file) {
                      setPreviewUrl(URL.createObjectURL(file));
                    } else {
                      setPreviewUrl(null);
                    }
                  }}
                />
                {previewUrl && (
                  <div className="flex items-center gap-3">
                    <img
                      src={previewUrl}
                      alt="로고 미리보기"
                      className="h-12 w-12 shrink-0 rounded-lg border border-dark-200 object-contain p-1 bg-white"
                    />
                    <span className="text-xs text-dark-500">선택된 로고 미리보기</span>
                  </div>
                )}
              </div>
            </AdminField>
            <AdminActions sticky error={submitError}>
              {isUploading ? (
                <Button type="button" variant="contained" color="secondary" size="md" onClick={cancelUpload}>
                  업로드 취소
                </Button>
              ) : (
                <Button as={Link} href="/products" variant="contained" color="secondary" size="md" disabled={loading}>
                  <span className="whitespace-nowrap">취소</span>
                </Button>
              )}
              <Button
                type="submit"
                size="md"
                variant="contained"
                color="primary"
                disabled={loading || candidates.status === 'loading'}
              >
                <span className="whitespace-nowrap">{loading ? '추가 중...' : '추가'}</span>
              </Button>
            </AdminActions>
            <UnsavedChangesGuard unsaved={() => form.isDirty()} />
          </AdminSectionBody>
        </AdminPanel>
      )}
    </NewProductForm>
  );
};
