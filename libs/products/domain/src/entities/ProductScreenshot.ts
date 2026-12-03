import type { VisualPlatform, VisualScreenType } from './VisualClassification';

export type ScreenshotCaptureMetadata = {
  capturedOn?: string | null;
  appVersion?: string | null;
  screenLocale?: string | null;
};

export type ScreenshotCaptureSnapshot = ScreenshotCaptureMetadata & { imageUrl: string };

export class ProductScreenshot implements ScreenshotCaptureMetadata {
  public id: string;
  public imageUrl: string;
  public imageAlt: string;
  public imageRevision: number;
  public productId: string;
  public title?: string | null;
  public platform?: VisualPlatform | null;
  public screenType?: VisualScreenType | null;
  public capturedOn?: string | null;
  public appVersion?: string | null;
  public screenLocale?: string | null;

  constructor({
    id,
    imageUrl,
    imageAlt,
    imageRevision = 1,
    productId,
    title,
    platform,
    screenType,
    capturedOn,
    appVersion,
    screenLocale,
  }: {
    id?: string;
    imageUrl: string;
    imageAlt: string;
    imageRevision?: number;
    productId: string;
    title?: string | null;
    platform?: VisualPlatform | null;
    screenType?: VisualScreenType | null;
  } & ScreenshotCaptureMetadata) {
    this.imageUrl = imageUrl;
    this.imageAlt = imageAlt;
    this.imageRevision = imageRevision;
    this.productId = productId;
    this.title = title ?? null;
    this.platform = platform ?? null;
    this.screenType = screenType ?? null;
    this.capturedOn = capturedOn ?? null;
    this.appVersion = appVersion ?? null;
    this.screenLocale = screenLocale ?? null;

    if (id) {
      this.id = id;
    }
  }
}
