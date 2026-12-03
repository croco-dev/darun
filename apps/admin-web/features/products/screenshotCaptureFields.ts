export const SCREENSHOT_CAPTURE_FIELDS = [
  { name: 'capturedOn', label: '캡처 날짜', input: { type: 'date', min: '0001-01-01', max: '9999-12-31' } },
  { name: 'appVersion', label: '앱 버전', input: { maxLength: 100, placeholder: '예: 3.8.1' } },
  { name: 'screenLocale', label: '화면 언어', input: { maxLength: 100, placeholder: '예: ko, en-US' } },
] as const;

export type ScreenshotCaptureField = (typeof SCREENSHOT_CAPTURE_FIELDS)[number]['name'];
