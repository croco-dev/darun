/** Appends 을/를 by whether the last Hangul syllable has a final consonant (화면을, 플로우를). */
export function withObjectParticle(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasFinalConsonant = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${word}${hasFinalConsonant ? '을' : '를'}`;
}
