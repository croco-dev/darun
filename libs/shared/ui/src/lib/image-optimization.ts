export function canOptimizeImage(src: string): boolean {
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  try {
    const url = new URL(src);
    // Match the Next Image remote patterns used by the web apps.
    return (
      url.protocol === 'https:' &&
      url.port === '' &&
      !url.username &&
      !url.password &&
      (url.hostname === 'res.cloudinary.com' || url.hostname === 'via.placeholder.com')
    );
  } catch {
    return false;
  }
}
