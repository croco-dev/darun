export const VisualWritingIntent = {
  DELETE_CONFIRMATION: 'DELETE_CONFIRMATION',
  PERMISSION_RATIONALE: 'PERMISSION_RATIONALE',
  RETRY_AFTER_FAILURE: 'RETRY_AFTER_FAILURE',
} as const;

export type VisualWritingIntent = (typeof VisualWritingIntent)[keyof typeof VisualWritingIntent];

export type ScreenshotWritingExample = {
  intent: VisualWritingIntent;
  excerpt: string;
};

export type VisualWritingExample = {
  id: string;
  excerpt: string;
  productName: string;
  screenshotId: string;
  screenshotTitle: string | null;
  imageAlt: string;
};
