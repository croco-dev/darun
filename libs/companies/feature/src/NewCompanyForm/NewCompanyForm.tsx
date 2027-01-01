'use client';

import { Button } from '@darun/ui';
import { AdminActions, AdminField, AdminInput, AdminCheckbox, UnsavedChangesGuard } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useNewCompanyForm } from './useNewCompanyForm';

export const NewCompanyForm = bind(
  useNewCompanyForm,
  ({ form, handleSubmit, startAtIsDisabled, handleToggleStartAtDisabled, loading, submitError }) => (
    <form onSubmit={form.onSubmit(handleSubmit)}>
      <div className="flex flex-col gap-4">
        <AdminField label="회사 이름" error={form.errors.name}>
          <AdminInput
            type="text"
            placeholder="예: 네이버 주식회사"
            disabled={loading}
            key={form.key('name')}
            {...form.getInputProps('name')}
          />
        </AdminField>
        <div className="grid gap-4 sm:grid-cols-2">
          <AdminField label="유형" error={form.errors.type}>
            <AdminInput
              type="text"
              placeholder="예: 비상장 법인"
              disabled={loading}
              key={form.key('type')}
              {...form.getInputProps('type')}
            />
          </AdminField>
          <div className="flex flex-col gap-2">
            <AdminField label="설립일" optional>
              <AdminInput
                type="date"
                max="9999-12-31"
                key={form.key('startAt')}
                {...form.getInputProps('startAt')}
                className="font-mono tabular-nums"
                disabled={loading || startAtIsDisabled}
              />
            </AdminField>
            <AdminCheckbox
              id="startAtIsDisabled"
              label="설립일 모름"
              checked={startAtIsDisabled}
              disabled={loading}
              onChange={event => handleToggleStartAtDisabled(event.currentTarget.checked)}
            />
          </div>
        </div>
        <AdminField label="주소" error={form.errors.address}>
          <AdminInput
            type="text"
            placeholder="예: 서울특별시 강남구"
            disabled={loading}
            key={form.key('address')}
            {...form.getInputProps('address')}
          />
        </AdminField>
      </div>

      <AdminActions error={submitError}>
        <Button as={Link} href="/companies" variant="contained" color="secondary" size="md" disabled={loading}>
          <span className="select-none whitespace-nowrap">취소</span>
        </Button>
        <Button type="submit" variant="contained" color="primary" size="md" disabled={loading}>
          <span className="select-none whitespace-nowrap">{loading ? '추가 중...' : '추가'}</span>
        </Button>
      </AdminActions>
      <UnsavedChangesGuard unsaved={() => form.isDirty()} />
    </form>
  )
);
