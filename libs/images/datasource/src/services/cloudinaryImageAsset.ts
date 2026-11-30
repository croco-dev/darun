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
  const versionIndex = deliveryPath.findIndex(part => /^v\d+$/.test(part));
  const parts = deliveryPath.slice(versionIndex + 1);
  const filename = parts.pop();
  if (!filename) return null;
  const extension = filename.lastIndexOf('.');
  parts.push(extension > 0 ? filename.slice(0, extension) : filename);

  try {
    const decoded = parts.map(part => decodeURIComponent(part));
    if (decoded.some(part => !part || part === '.' || part === '..' || /[\/\\\x00-\x1f\x7f]/.test(part))) return null;
    const publicId = decoded.join('/');
    return { cloud, publicId, key: `${cloud}/${publicId}`, direct: versionIndex <= 0 };
  } catch {
    return null;
  }
}
