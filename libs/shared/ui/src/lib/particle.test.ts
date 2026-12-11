import { describe, expect, it } from 'vitest';
import { withObjectParticle, withSubjectParticle } from './particle';

describe('Korean particles', () => {
  it('follows the final consonant of the last syllable', () => {
    expect(withObjectParticle('화면')).toBe('화면을');
    expect(withObjectParticle('플로우')).toBe('플로우를');
    expect(withSubjectParticle('기업')).toBe('기업이');
    expect(withSubjectParticle('서비스')).toBe('서비스가');
  });

  it('treats a word that does not end in Hangul as having no final consonant', () => {
    expect(withSubjectParticle('API')).toBe('API가');
  });
});
