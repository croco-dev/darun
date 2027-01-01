export const VISUAL_TEXT_LIMITS = {
  screenshotTitle: 100,
  screenshotImageAlt: 100,
  flowTitle: 100,
  flowDescription: 2000,
  flowCaption: 300,
  flowBranchLabel: 100,
  flowStudyQuestion: 300,
  flowStudyExplanation: 1000,
} as const;

export type VisualTextField = keyof typeof VISUAL_TEXT_LIMITS;

// PostgreSQL varchar(n) counts Unicode code points, while an HTML maxLength counts UTF-16 code units.
export function isVisualTextTooLong(field: VisualTextField, value: string): boolean {
  return Array.from(value).length > VISUAL_TEXT_LIMITS[field];
}

export function getVisualTextLengthError(field: VisualTextField, value?: string | null): string | null {
  return isVisualTextTooLong(field, value?.trim() ?? '')
    ? `${VISUAL_TEXT_LIMITS[field]}자 이하로 입력해 주세요.`
    : null;
}
