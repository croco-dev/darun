import { expect, test, type Page } from '@playwright/test';

const listImageWidths = { 1: 640, 3: 1920 } as const;

async function openGallery(page: Page, { largeImage = 'served' }: { largeImage?: 'served' | 'broken' } = {}) {
  const requestedWidths: number[] = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.fulfill({ status: 204 });
    const source = url.pathname === '/_next/image' ? url.searchParams.get('url') : null;
    if (!source?.startsWith('/images/gallery-')) return route.continue();
    const width = Number(url.searchParams.get('w'));
    if (requestedWidths.length > 1 && largeImage === 'broken') return route.fulfill({ status: 503 });
    requestedWidths.push(width);
    const height = Math.round(source.includes('wide') ? width / 1.6 : width * 2.16);
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ccd"/><circle cx="50%" cy="50%" r="20%"/></svg>`,
    });
  });
  await page.goto('/ko/products/gallery-fixture');
  await page.waitForFunction(() => (window as Window & { __NEXT_HYDRATED?: boolean }).__NEXT_HYDRATED === true);
  const gallery = page.getByRole('region', { name: '스크린샷', exact: true });
  for (const shape of ['wide', 'tall']) {
    const photo = gallery.getByRole('img', { name: `Gallery ${shape}` });
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  return { gallery, requestedWidths };
}

const zoomedWidth = async (page: Page) =>
  Math.round((await page.getByRole('dialog').getByRole('img').boundingBox())?.width ?? 0);

test.describe('at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test('a wide photo opens larger than the list file and asks for the large file only then', async ({ page }, info) => {
    const { gallery, requestedWidths } = await openGallery(page);
    expect(requestedWidths).toEqual([listImageWidths[1], listImageWidths[1]]);

    const open = gallery.getByRole('button', { name: '크게 보기: Gallery wide' });
    await open.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => zoomedWidth(page)).toBe(1280);
    const zoomed = page.getByRole('dialog').getByRole('img');
    await expect
      .poll(() => zoomed.evaluate(image => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThanOrEqual(1280);
    expect(requestedWidths).toHaveLength(3);
    expect(Math.round((await zoomed.boundingBox())!.height)).toBe(800);
    await expect(page.getByRole('button', { name: '더 크게 보기' })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('zoomed-1280.png'), caret: 'initial' });

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(open).toBeFocused();
  });

  test('a tall photo still fits the height of the window', async ({ page }) => {
    const { gallery } = await openGallery(page);
    await gallery.getByRole('button', { name: '크게 보기: Gallery tall' }).press('Enter');
    await expect
      .poll(async () => (await page.getByRole('dialog').getByRole('img').boundingBox())?.height)
      .toBeCloseTo(800, 0);
  });

  test('a photo stays visible when the large file cannot be read', async ({ page }) => {
    const { gallery } = await openGallery(page, { largeImage: 'broken' });
    await gallery.getByRole('button', { name: '크게 보기: Gallery wide' }).press('Enter');
    await expect.poll(() => zoomedWidth(page)).toBe(1280);
    const zoomed = page.getByRole('dialog').getByRole('img');
    expect(await zoomed.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(listImageWidths[1]);
  });
});

test.describe('at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('a wide photo fits the screen first, then grows and scrolls sideways to both ends', async ({ page }, info) => {
    const { gallery } = await openGallery(page);
    const photo = gallery.getByRole('img', { name: 'Gallery wide' });
    await photo.scrollIntoViewIfNeeded();
    const listWidth = (await photo.boundingBox())!.width;
    const open = gallery.getByRole('button', { name: '크게 보기: Gallery wide' });
    await open.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => zoomedWidth(page)).toBe(390);

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: '크게 보기 닫기' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: '더 크게 보기' })).toBeVisible();
    await dialog.getByRole('img').tap({ position: { x: 380, y: 100 } });
    await expect.poll(() => zoomedWidth(page)).toBe(780);
    expect(780).toBeGreaterThan(listWidth);
    const edges = () =>
      dialog.getByRole('img').evaluate(image => {
        const { left, right } = image.getBoundingClientRect();
        return { left: Math.round(left), right: Math.round(right) };
      });
    // The photo grows around the pressed place.
    expect(await edges()).toEqual({ left: -390, right: 390 });
    await page.screenshot({ path: info.outputPath('magnified-390.png'), caret: 'initial' });

    const session = await page.context().newCDPSession(page);
    const drag = async (fromX: number, toX: number) => {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fromX, y: 400 }] });
      for (let step = 1; step <= 20; step += 1) {
        const x = fromX + ((toX - fromX) * step) / 20;
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 400 + step }] });
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await drag(20, 380);
    await drag(20, 380);
    await expect.poll(edges).toEqual({ left: 0, right: 780 });

    await dialog.getByRole('button', { name: '화면에 맞춰 보기' }).tap();
    await expect.poll(() => zoomedWidth(page)).toBe(390);
    await dialog.getByRole('button', { name: '크게 보기 닫기' }).press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(open).toBeFocused();

    await open.press('Enter');
    await dialog.getByRole('button', { name: '더 크게 보기' }).tap();
    await expect.poll(() => zoomedWidth(page)).toBe(780);
    await page.touchscreen.tap(195, 780);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a tall photo closes on the first press as before', async ({ page }) => {
    const { gallery } = await openGallery(page);
    await gallery.getByRole('img', { name: 'Gallery tall' }).tap();
    const zoomed = page.getByRole('dialog').getByRole('img');
    await expect.poll(() => zoomedWidth(page)).toBeGreaterThan(380);
    await expect(page.getByRole('button', { name: '더 크게 보기' })).toHaveCount(0);
    await zoomed.tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
