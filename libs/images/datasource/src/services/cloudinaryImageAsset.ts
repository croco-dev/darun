const imageDeliveryFormats = new Set([
  '3ds',
  'ai',
  'arw',
  'avif',
  'bmp',
  'bw',
  'cr2',
  'cr3',
  'djvu',
  'dng',
  'eps',
  'eps3',
  'ept',
  'fbx',
  'flif',
  'gif',
  'glb',
  'gltf',
  'hdp',
  'heic',
  'heif',
  'ico',
  'indd',
  'jp2',
  'jpe',
  'jpeg',
  'jpg',
  'jxl',
  'jxr',
  'obj',
  'pdf',
  'ply',
  'png',
  'ps',
  'psd',
  'svg',
  'tga',
  'tif',
  'tiff',
  'u3ma',
  'usdz',
  'wdp',
  'webp',
]);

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
  const [, cloud, ...path] = url.pathname.split('/');
  const [resource, delivery] = path;
  if (!cloud || !resource) return null;
  const standardRoute = resource === 'image' && delivery === 'upload';
  const seoRoute = resource === 'images';
  const explicitResource =
    ['image', 'video', 'raw'].includes(resource) &&
    ['upload', 'private', 'authenticated', 'fetch', 'list'].includes(delivery ?? '');
  if (
    !standardRoute &&
    (explicitResource || ['videos', 'files', 'private_images', 'authenticated_images'].includes(resource))
  ) {
    return null;
  }
  const deliveryPath = standardRoute ? path.slice(2) : seoRoute ? path.slice(delivery === 'upload' ? 2 : 1, -1) : path;
  const hasLeadingVersion = /^v\d+$/.test(deliveryPath[0] ?? '');
  const parts = hasLeadingVersion ? deliveryPath.slice(1) : deliveryPath;
  try {
    const decoded = parts.map(part => decodeURIComponent(part));
    if (decoded.some(part => !part || part === '.' || part === '..' || /[\/\\\x00-\x1f\x7f]/.test(part))) return null;
    const filename = decoded.pop();
    if (!filename) return null;
    const dot = filename.lastIndexOf('.');
    const hasFormat = !seoRoute && dot > 0 && imageDeliveryFormats.has(filename.slice(dot + 1).toLowerCase());
    decoded.push(hasFormat ? filename.slice(0, dot) : filename);
    const publicId = decoded.join('/');
    const direct = standardRoute && (hasLeadingVersion || !/^(?:[a-z]{1,4}_|s--)/.test(decoded[0] ?? ''));
    return { cloud, publicId, key: `${cloud}/${publicId}`, direct };
  } catch {
    return null;
  }
}
