import { formatCalendarDate } from '@darun/ui';

const seoulDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 발행일과 변경일은 실제 시각으로 저장되며, 방문자의 시간대와 관계없이 한국 날짜로 보여 준다. */
export function formatMagazineDate(instant: string | null | undefined, locale: string): string {
  const date = new Date(instant ?? '');
  return Number.isNaN(date.getTime()) ? '' : formatCalendarDate(seoulDate.format(date), '', locale);
}
