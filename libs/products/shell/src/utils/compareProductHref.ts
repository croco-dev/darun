export function compareProductHref(locale: string, first: string, second: string) {
  return `/${locale}/compare/${encodeURIComponent(first)}/${encodeURIComponent(second)}`;
}
