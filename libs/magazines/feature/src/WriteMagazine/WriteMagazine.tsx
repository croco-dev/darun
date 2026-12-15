'use client';

import { Button } from '@darun/ui';
import { AdminActions, AdminField, AdminInput, UnsavedChangesGuard } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useRef } from 'react';
import { MAGAZINE_BACKGROUND_FILE_ACCEPT } from '../magazineBackgroundFile';
import { useWriteMagazine } from './useWriteMagazine';

export const WriteMagazine = bind(
  useWriteMagazine,
  ({
    form,
    handleSubmit,
    handleFileDrop,
    file,
    previewUrl,
    retryFile,
    handleFileRemove,
    handleUploadCancel,
    isSubmitting,
    isSaved,
    isUploading,
    submitError,
  }) => {
    const fileInputRef = useRef<HTMLInputElement>(null);
    return (
      <form onSubmit={form.onSubmit(handleSubmit)}>
        <div className="flex flex-col gap-4">
          <AdminField label="글 제목" error={form.errors.title}>
            <AdminInput
              id="magazine-title"
              type="text"
              placeholder="예: 협업 도구 비교 가이드"
              key={form.key('title')}
              disabled={isSubmitting}
              {...form.getInputProps('title')}
            />
          </AdminField>

          <AdminField
            label="주소"
            optional
            help="비워두면 자동 생성됩니다. 영문 소문자·숫자·하이픈만 사용 (예: darun-guide)"
            error={form.errors.slug}
          >
            <AdminInput
              id="magazine-slug"
              type="text"
              placeholder="예: collaboration-tools-guide"
              leadingText="darun.io/ko/magazines/"
              className="font-mono"
              key={form.key('slug')}
              disabled={isSubmitting}
              {...form.getInputProps('slug')}
            />
          </AdminField>

          <AdminField label="한 줄 요약" error={form.errors.summary}>
            <AdminInput
              id="magazine-summary"
              type="text"
              placeholder="예: 팀 규모별 협업 도구의 장단점을 정리했습니다."
              key={form.key('summary')}
              disabled={isSubmitting}
              {...form.getInputProps('summary')}
            />
          </AdminField>

          <AdminField label="배경 이미지">
            <input
              ref={fileInputRef}
              type="file"
              accept={MAGAZINE_BACKGROUND_FILE_ACCEPT}
              aria-label="배경 이미지 선택"
              className="hidden"
              onChange={e => {
                const target = e.target;
                if (target.files && target.files[0]) {
                  void handleFileDrop([target.files[0]]);
                }
                target.value = '';
              }}
            />

            {!file ? (
              <button
                id="magazine-background-image"
                type="button"
                disabled={isSubmitting}
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault();
                  if (isSubmitting) return;
                  const droppedFile = e.dataTransfer.files[0];
                  if (droppedFile) {
                    void handleFileDrop([droppedFile]);
                  }
                }}
                onClick={() => {
                  if (isSubmitting) return;
                  fileInputRef.current?.click();
                }}
                className="flex min-h-40 w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-muted/30 transition hover:border-foreground/50 hover:bg-muted/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <div className="flex flex-col items-center gap-2.5 p-6">
                  <svg
                    className="h-9 w-9 text-muted-foreground"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <title>이미지 업로드</title>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.5}
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                  <div className="text-center">
                    <p className="text-sm font-medium text-foreground">이미지를 끌어오거나 클릭해 첨부</p>
                    <p className="mt-1 text-xs text-muted-foreground">PNG, JPG, WebP, AVIF 등 1개</p>
                  </div>
                </div>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-4">
                <div className="relative">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Preview"
                      className="h-48 w-auto rounded-lg border border-dark-200 object-contain"
                    />
                  )}
                  {isUploading && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/40 text-white text-xs font-medium backdrop-blur-xs">
                      <div className="flex items-center gap-2">
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        <span>업로드 중...</span>
                      </div>
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  variant="contained"
                  color="danger"
                  disabled={isSubmitting && !isUploading}
                  onClick={() => (isUploading ? handleUploadCancel() : handleFileRemove())}
                >
                  {isUploading ? '업로드 취소' : '이미지 삭제'}
                </Button>
                {!isUploading && (
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    disabled={isSubmitting}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    이미지 교체
                  </Button>
                )}
              </div>
            )}
            {!isUploading && retryFile && (
              <div className="mt-2 flex flex-col items-start gap-2">
                <p role="status" className="text-sm text-dark-600">
                  새 이미지가 적용되지 않았습니다. 다시 업로드하거나 다른 이미지를 선택해주세요.
                </p>
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  disabled={isSubmitting}
                  onClick={() => handleFileDrop([retryFile])}
                >
                  이미지 다시 업로드
                </Button>
              </div>
            )}
          </AdminField>
        </div>

        <AdminActions error={submitError} note="추가하면 초안으로 저장되고, 본문을 쓰고 발행하는 수정 화면이 열립니다.">
          <Button as={Link} href="/magazines" variant="contained" color="secondary" disabled={isSubmitting}>
            취소
          </Button>
          <Button type="submit" variant="contained" color="primary" disabled={isSubmitting}>
            {isSubmitting ? '추가 중...' : '추가'}
          </Button>
        </AdminActions>
        <UnsavedChangesGuard unsaved={() => !isSaved && (form.isDirty() || file !== null)} />
      </form>
    );
  }
);
