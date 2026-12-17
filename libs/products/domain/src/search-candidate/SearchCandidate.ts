export function searchCandidateKey(value: string): string | null {
  if (/\p{Cc}/u.test(value)) return null;
  const key = value.normalize('NFC').replace(/\s+/gu, '').toLowerCase().normalize('NFC');
  if (!key) return null;
  let length = 0;
  for (const _ of key) {
    if (++length > 200) return null;
  }
  return key;
}
