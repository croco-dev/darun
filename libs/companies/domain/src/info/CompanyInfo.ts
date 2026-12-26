const COMPANY_INFO_FIELDS = {
  name: { subject: '회사 이름은', maxLength: 100 },
  type: { subject: '유형은', maxLength: 20 },
  address: { subject: '주소는', maxLength: 200 },
};

export function getCompanyInfoLengthError(field: 'name' | 'type' | 'address', value: string): string | null {
  const { subject, maxLength } = COMPANY_INFO_FIELDS[field];
  // PostgreSQL varchar(n) counts Unicode code points, rather than UTF-16 code units.
  return Array.from(value).length > maxLength ? `${subject} ${maxLength}자 이하로 입력해주세요.` : null;
}

const seoulDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * 설립일은 서울 자정이나 UTC 자정의 시각으로 저장돼 있고, 두 경우 모두 서울 날짜가 입력한 날짜다.
 * 날짜가 없으면 빈 값, 있으면 `YYYY-MM-DD`를 돌려준다.
 */
export function getCompanyFoundingDate(startAt: string | Date | null | undefined): string {
  if (!startAt) return '';
  const date = new Date(startAt);
  return Number.isNaN(date.getTime()) ? '' : seoulDate.format(date).padStart('YYYY-MM-DD'.length, '0');
}
