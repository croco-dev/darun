import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Notice } from './Notice';

it.each([
  ['error', 'role="alert"', 'text-destructive'],
  ['success', 'role="status"', 'text-success'],
] as const)('announces a %s message with the matching role and color', (tone, role, color) => {
  const markup = renderToStaticMarkup(<Notice tone={tone}>저장하지 못했습니다.</Notice>);
  expect(markup).toContain(role);
  expect(markup).toContain(color);
  expect(markup).toContain('<p>저장하지 못했습니다.</p>');
});
