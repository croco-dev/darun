// @vitest-environment node

import { expect, it } from 'vitest';
import { readDescriptionFit } from './descriptionSections';

it('reads the points under the recommended and drawback headings as plain text', () => {
  const description =
    '<h2>Recommended if</h2><ul><li><p>You plan <strong>together</strong></p></li><li>Second</li></ul><p>Between</p>' +
    '<section data-description-section="caution"><h2>Limits</h2><p>Only on the web</p></section>';

  expect(readDescriptionFit(description)).toEqual({
    recommend: ['You plan together', 'Second'],
    regret: ['Only on the web'],
  });
});

it('has no points when the introduction is missing or has no such headings', () => {
  const empty = { recommend: [], regret: [] };
  expect(readDescriptionFit(null)).toEqual(empty);
  expect(readDescriptionFit('<h2>About</h2><ul><li>General</li></ul>')).toEqual(empty);
});
