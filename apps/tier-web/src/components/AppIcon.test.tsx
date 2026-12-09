// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import { AppIcon } from './AppIcon';

test('이미지를 불러오지 못한 앱 아이콘은 이름 첫 글자로 바뀐다', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AppIcon src="https://is1-ssl.mzstatic.com/missing.png" name="notion" />));
    const image = container.querySelector('img');
    expect(image).not.toBeNull();
    await act(async () => image!.dispatchEvent(new Event('error')));
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('N');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
