'use client';

import { AdminField, AdminInput } from '@darun/ui-admin';
import { type ComponentProps, type ReactNode, useId } from 'react';

type ProductLinkUrlFieldProps = ComponentProps<typeof AdminInput> & { error?: ReactNode; koreanOnly: boolean };

export function ProductLinkUrlField({ error, koreanOnly, ...props }: ProductLinkUrlFieldProps) {
  const noticeId = useId();
  return (
    <AdminField label="링크" error={error}>
      <AdminInput type="text" placeholder="예: https://toss.im/" aria-describedby={noticeId} {...props} />
      <p id={noticeId} role="status" className="text-xs text-warning [word-break:keep-all] empty:hidden">
        {koreanOnly &&
          '한국어로 고정된 주소라 영어 화면에서도 한국어 페이지가 열립니다. 언어가 없는 주소가 있으면 그 주소를 넣어 주세요. 그대로 저장할 수도 있습니다.'}
      </p>
    </AdminField>
  );
}
