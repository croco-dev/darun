import { expect, it } from 'vitest';
import { getCompanyFoundingDate } from '../info/CompanyInfo';

it.each([
  ['2008-12-31T15:00:00.000Z', '2009-01-01'],
  ['2010-08-10T00:00:00.000Z', '2010-08-10'],
  ['2013-04-01T13:29:00.000Z', '2013-04-01'],
  // 서울은 1988년 여름에 UTC+10, 1955년 여름에 UTC+9:30이었다.
  ['1988-05-08T14:00:00.000Z', '1988-05-09'],
  ['1955-07-31T14:30:00.000Z', '1955-08-01'],
  ['0578-01-01T00:00:00.000Z', '0578-01-01'],
  [new Date('2008-12-31T15:00:00.000Z'), '2009-01-01'],
])('설립일 %s의 서울 날짜는 %s이다', (startAt, date) => {
  expect(getCompanyFoundingDate(startAt)).toBe(date);
});

it.each([null, undefined, '', 'invalid'])('설립일이 %s이면 빈 값이다', startAt => {
  expect(getCompanyFoundingDate(startAt)).toBe('');
});
