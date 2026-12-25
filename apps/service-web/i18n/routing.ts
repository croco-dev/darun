import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['ko', 'en'],
  defaultLocale: 'ko',
  // Each page declares its own hreflang; a header for every URL would advertise pages kept out of search.
  alternateLinks: false,
});
