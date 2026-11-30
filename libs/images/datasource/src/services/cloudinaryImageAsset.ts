export function readCloudinaryImageAsset(imageUrl: string) {
  const url = URL.parse(imageUrl);
  if (
    (url?.protocol !== 'https:' && url?.protocol !== 'http:') ||
    url.hostname !== 'res.cloudinary.com' ||
    url.port ||
    url.username ||
    url.password
  ) {
    return null;
  }
  const [, cloud, resource, delivery, ...deliveryPath] = url.pathname.split('/');
  if (!cloud || resource !== 'image' || delivery !== 'upload') return null;
  const hasLeadingVersion = /^v\d+$/.test(deliveryPath[0] ?? '');
  const parts = hasLeadingVersion ? deliveryPath.slice(1) : deliveryPath;
  const filename = parts.pop();
  if (!filename) return null;
  const extension = filename.lastIndexOf('.');
  parts.push(extension > 0 ? filename.slice(0, extension) : filename);

  try {
    const decoded = parts.map(part => decodeURIComponent(part));
    if (decoded.some(part => !part || part === '.' || part === '..' || /[\/\\\x00-\x1f\x7f]/.test(part))) return null;
    const publicId = decoded.join('/');
    const direct = hasLeadingVersion || !/^(?:[a-z]{1,4}_|s--)/.test(decoded[0] ?? '');
    return { cloud, publicId, key: `${cloud}/${publicId}`, direct };
  } catch {
    return null;
  }
}
