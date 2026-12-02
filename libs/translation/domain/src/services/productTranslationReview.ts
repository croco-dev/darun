import { computeSourceHash } from '../utils/sourceHash';

export const productTranslationFields = ['name', 'summary', 'description'] as const;
export type ProductTranslationField = (typeof productTranslationFields)[number];

export interface ProductTranslationOverride {
  entityId: string;
  field: string;
  sourceHash: string;
  value: string | null;
  revision: number;
}

type TranslationValue = { value: string | null; sourceHash?: string | null };

export function selectTranslation(
  source: string,
  field: string,
  machine?: TranslationValue,
  manual?: TranslationValue
) {
  const sourceHash = computeSourceHash(source, field);
  if (manual?.value && manual.sourceHash === sourceHash) {
    return { value: manual.value, origin: 'manual' } as const;
  }
  if (machine?.value && machine.sourceHash === sourceHash) {
    return { value: machine.value, origin: 'machine' } as const;
  }
  return {
    value: source,
    origin: 'source',
    fallbackReason: !source.trim() ? 'empty_source' : machine ? 'stale_machine' : 'missing_machine',
  } as const;
}
