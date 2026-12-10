function hasFinalConsonant(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0;
}

/** Appends 을/를 by whether the last Hangul syllable has a final consonant (화면을, 플로우를). */
export function withObjectParticle(word: string) {
  return `${word}${hasFinalConsonant(word) ? '을' : '를'}`;
}

/** Appends 이/가 by whether the last Hangul syllable has a final consonant (기업이, 서비스가). */
export function withSubjectParticle(word: string) {
  return `${word}${hasFinalConsonant(word) ? '이' : '가'}`;
}
