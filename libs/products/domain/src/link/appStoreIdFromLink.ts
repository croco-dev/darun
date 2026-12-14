export function appStoreIdFromLink(link: string): string | undefined {
  if (!/^https?:\/\/(?:apps|itunes)\.apple\.com\//i.test(link) || /[\s\\]/u.test(link)) return;
  const { pathname } = new URL(link);
  return /^\/(?:[a-zA-Z]{2}\/)?app\/(?:[^/]+\/)?(id[1-9]\d{0,18})\/?$/.exec(pathname)?.[1];
}
