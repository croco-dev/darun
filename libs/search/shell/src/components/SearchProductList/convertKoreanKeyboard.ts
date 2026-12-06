// Key sequences follow the Unicode orders for Hangul composition and compatibility jamo.
const HANGUL_START = 0xac00;
const ONSET_KEYS = 'r R s e E f a q Q t T d w W c z x v g'.split(' ');
const VOWEL_KEYS = 'k o i O j p u P h hk ho hl y n nj np nl b m ml l'.split(' ');
const CODA_KEYS = ' r R rt s sw sg e f fr fa fq ft fx fv fg a q qt t T d w c z x v g'.split(' ');
const JAMO_KEYS = [
  ...'r R rt s sw sg e E f fr fa fq ft fx fv fg a q Q qt t T d w W c z x v g'.split(' '),
  ...VOWEL_KEYS,
];

function readCoda(keys: string, offset: number): number {
  // Leave the onset of the next syllable unconsumed.
  if (VOWEL_KEYS.includes(keys.charAt(offset + 1))) return 0;
  if (!VOWEL_KEYS.includes(keys.charAt(offset + 2))) {
    const cluster = CODA_KEYS.indexOf(keys.slice(offset, offset + 2));
    if (cluster > 0) return cluster;
  }
  return Math.max(0, CODA_KEYS.indexOf(keys.charAt(offset)));
}

function composeWord(word: string): string | null {
  // Shift changes the Hangul output only on these seven keys.
  const keys = word.replace(/[A-Z]/g, key => ('REQTWOP'.includes(key) ? key : key.toLowerCase()));
  let offset = 0;
  let composed = '';

  while (offset < keys.length) {
    const onset = ONSET_KEYS.indexOf(keys.charAt(offset++));
    if (onset < 0) return null;

    const compoundVowel = VOWEL_KEYS.indexOf(keys.slice(offset, offset + 2));
    const vowel = compoundVowel >= 0 ? compoundVowel : VOWEL_KEYS.indexOf(keys.charAt(offset));
    if (vowel < 0) return null;
    offset += VOWEL_KEYS[vowel].length;

    const coda = readCoda(keys, offset);
    offset += CODA_KEYS[coda].length;
    composed += String.fromCharCode(HANGUL_START + (onset * VOWEL_KEYS.length + vowel) * CODA_KEYS.length + coda);
  }

  return composed;
}

function syllableKeys(syllable: string): string {
  const offset = syllable.charCodeAt(0) - HANGUL_START;
  const onset = Math.floor(offset / (VOWEL_KEYS.length * CODA_KEYS.length));
  const vowel = Math.floor(offset / CODA_KEYS.length) % VOWEL_KEYS.length;
  const coda = offset % CODA_KEYS.length;
  return ONSET_KEYS[onset] + VOWEL_KEYS[vowel] + CODA_KEYS[coda];
}

export function convertKoreanKeyboard(query: string): string | null {
  const normalized = query.normalize();
  if (/[A-Za-z]/.test(normalized) && /^[A-Za-z\d \p{P}\p{S}]+$/u.test(normalized)) {
    const parts = normalized.split(/([A-Za-z]+)/).map(part => (/[A-Za-z]/.test(part) ? composeWord(part) : part));
    return parts.includes(null) ? null : parts.join('');
  }

  if (/[가-힣ㄱ-ㅣ]/.test(normalized) && /^[가-힣ㄱ-ㅣ\d \p{P}\p{S}]+$/u.test(normalized)) {
    return normalized.replace(/[가-힣ㄱ-ㅣ]/g, character =>
      character >= '가' ? syllableKeys(character) : JAMO_KEYS[character.charCodeAt(0) - 'ㄱ'.charCodeAt(0)]
    );
  }

  return null;
}
