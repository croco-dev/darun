// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { GalleryCard, GalleryGrid } from '../features/gallery/GalleryCard';

afterEach(cleanup);

it('reserves the thumbnail height before the image loads and keeps one link per card', () => {
  render(
    <GalleryGrid>
      <GalleryCard
        href="/screenshots/a"
        imageUrl="/a.png"
        imageAlt="결제 화면"
        title="결제"
        meta="토스"
        action={<button type="button">저장</button>}
      />
    </GalleryGrid>
  );

  const image = screen.getByRole('img', { name: '결제 화면' });
  expect(image.parentElement?.className).toContain('aspect-[9/16]');
  expect(image.className).toContain('object-contain');

  const links = screen.getAllByRole('link');
  expect(links).toHaveLength(1);
  expect(links[0].getAttribute('href')).toBe('/screenshots/a');
  expect(screen.getByRole('button', { name: '저장' }).closest('a')).toBeNull();
});
