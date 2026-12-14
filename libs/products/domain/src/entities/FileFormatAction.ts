export const FileFormatAction = {
  VIEW: 'VIEW',
  EDIT: 'EDIT',
  EXPORT: 'EXPORT',
} as const;

export type FileFormatAction = (typeof FileFormatAction)[keyof typeof FileFormatAction];
