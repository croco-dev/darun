'use client';

import { AdminField, AdminInput, AdminSelect } from '@darun/ui-admin';
import { type ReactNode, useId, useState } from 'react';

const LANGUAGES = [
  { code: 'ko', name: '한국어' },
  { code: 'en', name: '영어' },
  { code: 'ja', name: '일본어' },
  { code: 'zh', name: '중국어' },
];

const MISTAKEN_CODES: Partial<Record<string, { meaning: string; language: string }>> = {
  kr: { meaning: '칸누리어의 코드', language: '한국어' },
  jp: { meaning: '일본의 나라 코드', language: '일본어' },
  cn: { meaning: '중국의 나라 코드', language: '중국어' },
};

type LanguageSelectProps = {
  code: string;
  disabled: boolean;
  onSelect: (code: string) => void;
};

function LanguageSelect({ code, disabled, onSelect }: LanguageSelectProps) {
  const listed = !code || LANGUAGES.some(language => language.code === code);
  return (
    <AdminSelect
      aria-label="화면 언어 이름"
      disabled={disabled}
      value={code}
      onChange={event => onSelect(event.currentTarget.value)}
    >
      <option value="">미지정</option>
      {LANGUAGES.map(language => (
        <option key={language.code} value={language.code}>
          {language.name}
        </option>
      ))}
      {!listed && <option value={code}>직접 입력</option>}
    </AdminSelect>
  );
}

type ScreenLocaleFieldProps = {
  label: string;
  defaultValue?: string;
  disabled: boolean;
  error?: ReactNode;
  onChange: (value: string) => void;
};

export function ScreenLocaleField({ label, defaultValue = '', disabled, error, onChange }: ScreenLocaleFieldProps) {
  const noticeId = useId();
  const [value, setValue] = useState(defaultValue);
  const code = value.trim().toLowerCase();
  const mistake = MISTAKEN_CODES[code.split('-')[0]!];

  const change = (next: string) => {
    setValue(next);
    onChange(next);
  };

  return (
    <AdminField label={label} optional error={error} help="목록에 없는 언어는 코드로 적습니다.">
      <LanguageSelect code={code} disabled={disabled} onSelect={change} />
      <AdminInput
        name="screenLocale"
        className="min-w-0"
        aria-describedby={noticeId}
        disabled={disabled}
        maxLength={100}
        placeholder="예: ko, en-US"
        value={value}
        onChange={event => change(event.currentTarget.value)}
      />
      <p id={noticeId} role="status" className="text-xs text-warning [word-break:keep-all] empty:hidden">
        {mistake &&
          `${mistake.meaning}입니다. ${mistake.language} 화면이면 목록에서 「${mistake.language}」를 골라 주세요. 그대로 저장하면 ${mistake.language} 필터에 나오지 않습니다.`}
      </p>
    </AdminField>
  );
}
