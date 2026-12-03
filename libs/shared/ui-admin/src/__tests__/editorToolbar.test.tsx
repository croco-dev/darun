import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Editor } from '@tiptap/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createAdminEditorExtensions } from '../Editor/extensions';
import { MenuBar } from '../Editor/MenuBar';

vi.mock('@darun/utils-image-upload', () => ({
  useImageUpload: () => ({ upload: vi.fn() }),
}));

const editors: Editor[] = [];

function createEditor(content: string, descriptionSections = false) {
  const editor = new Editor({
    content,
    extensions: createAdminEditorExtensions(undefined, descriptionSections),
  });
  editors.push(editor);
  return editor;
}

afterEach(() => {
  cleanup();
  for (const editor of editors.splice(0)) editor.destroy();
  vi.restoreAllMocks();
});

function expectPressed(label: string, active: boolean) {
  const button = screen.getByRole('button', { name: label });
  expect(button.getAttribute('aria-pressed')).toBe(String(active));
  expect(button.classList.contains('bg-dark-900')).toBe(active);
}

it('changes the selected description section and keeps its structure on reopening', () => {
  const editor = createEditor(
    '<h2>이럴 때 편리해요</h2><p>First</p><ul><li><p>Team</p><ul><li><p>Guest</p></li></ul></li></ul>' +
      '<p>Second</p><p>Outside</p>',
    true
  );
  const view = render(<MenuBar editor={editor} descriptionSections />);
  act(() => {
    const outside = editor.state.doc.lastChild!;
    editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - outside.nodeSize - 1 });
  });
  fireEvent.click(screen.getByRole('button', { name: '추천 상황' }));
  expectPressed('추천 상황', true);

  const reopened = createEditor(editor.getHTML(), true);
  let parsed = new DOMParser().parseFromString(reopened.getHTML(), 'text/html');
  const section = parsed.querySelector('section[data-description-section="recommend"]');
  expect(section?.querySelector('h2')?.textContent).toBe('이럴 때 편리해요');
  expect(section?.querySelector('ul ul li')?.textContent).toBe('Guest');
  expect([...section!.querySelectorAll(':scope > p')].map(paragraph => paragraph.textContent)).toEqual([
    'First',
    'Second',
  ]);
  expect(section?.nextElementSibling?.textContent).toBe('Outside');

  view.rerender(<MenuBar editor={reopened} descriptionSections />);
  act(() => reopened.commands.setTextSelection(2));
  fireEvent.click(screen.getByRole('button', { name: '일반 본문' }));
  expectPressed('일반 본문', true);
  parsed = new DOMParser().parseFromString(reopened.getHTML(), 'text/html');
  expect(parsed.querySelector('section[data-description-section="plain"]')?.innerHTML).toBe(section?.innerHTML);

  view.rerender(<MenuBar editor={reopened} descriptionSections disabled />);
  fireEvent.click(screen.getByRole('button', { name: '유의점' }));
  expect(reopened.getHTML()).toBe(parsed.body.innerHTML);
});

it('excludes the adjacent blocks when the selection only touches their edges', () => {
  const editor = createEditor('<p>Before</p><h2>Heading</h2><p>Details</p><p>After</p>', true);
  render(<MenuBar editor={editor} descriptionSections />);
  const beforeEnd = editor.state.doc.firstChild!.nodeSize - 1;
  const afterStart = editor.state.doc.content.size - editor.state.doc.lastChild!.nodeSize + 1;
  act(() => editor.commands.setTextSelection({ from: beforeEnd, to: afterStart }));
  fireEvent.click(screen.getByRole('button', { name: '추천 상황' }));
  expect(editor.getHTML()).toBe(
    '<p>Before</p><section data-description-section="recommend"><h2>Heading</h2><p>Details</p></section><p>After</p>'
  );
});

it.each(['<p>Outside</p>', '<section data-description-section="caution"><p>Review</p></section>'])(
  'keeps the recommendation boundary when pressing Backspace or Delete next to %s',
  nextBlock => {
    const recommendation = '<section data-description-section="recommend"><p>Share</p></section>';
    const editor = createEditor(recommendation + nextBlock, true);
    const boundary = editor.state.doc.firstChild!.nodeSize;
    editor.commands.setTextSelection(boundary + (nextBlock.startsWith('<section') ? 2 : 1));
    editor.commands.keyboardShortcut('Backspace');
    expect(editor.getHTML()).toBe(recommendation + nextBlock);
    editor.commands.setTextSelection(boundary - 2);
    editor.commands.keyboardShortcut('Delete');
    expect(editor.getHTML()).toBe(recommendation + nextBlock);
  }
);

it('starts an ordinary paragraph on Enter in the last empty paragraph of a recommendation', () => {
  const editor = createEditor('<section data-description-section="recommend"><p>Share</p><p></p></section>', true);
  editor.commands.setTextSelection(editor.state.doc.content.size - 2);
  editor.commands.keyboardShortcut('Enter');
  expect(editor.getHTML()).toBe('<section data-description-section="recommend"><p>Share</p></section><p></p>');
});

it('reflects bold toggles with the caret in an unchanged paragraph', () => {
  const editor = createEditor('<p>plain</p>');
  render(<MenuBar editor={editor} />);
  const bold = screen.getByRole('button', { name: 'B' });

  expectPressed('B', false);
  fireEvent.click(bold);
  expect(editor.isActive('bold')).toBe(true);
  expectPressed('B', true);
  fireEvent.click(bold);
  expect(editor.isActive('bold')).toBe(false);
  expectPressed('B', false);
});

it('updates pressed buttons when the caret moves between existing formats', () => {
  const editor = createEditor(
    '<p>plain</p><h2>heading</h2><ul><li><p>item</p></li></ul><p><strong>marked</strong></p>'
  );
  render(<MenuBar editor={editor} />);

  act(() => {
    editor.commands.setTextSelection(9);
  });
  expectPressed('H2', true);
  expectPressed('H1', false);
  act(() => {
    editor.commands.setTextSelection(20);
  });
  expectPressed('H2', false);
  expectPressed('• List', true);
  act(() => {
    editor.commands.setTextSelection(28);
  });
  expectPressed('• List', false);
  expectPressed('B', true);
  act(() => {
    editor.commands.setTextSelection(2);
  });
  expectPressed('B', false);
});

it('uses the replacement editor immediately and unsubscribes from the old and unmounted editors', () => {
  const first = createEditor('<p><strong>old</strong></p>');
  const second = createEditor('<h3>new</h3><p>plain</p>');
  const firstOn = vi.spyOn(first, 'on');
  const firstOff = vi.spyOn(first, 'off');
  const secondOn = vi.spyOn(second, 'on');
  const secondOff = vi.spyOn(second, 'off');
  const view = render(<MenuBar editor={first} />);

  expectPressed('B', true);
  view.rerender(<MenuBar editor={second} />);
  expectPressed('B', false);
  expectPressed('H3', true);
  const firstListener = firstOn.mock.calls.find(([event]) => event === 'transaction')?.[1];
  expect(firstListener).toBeTypeOf('function');
  expect(firstOff).toHaveBeenCalledWith('transaction', firstListener);

  act(() => {
    second.commands.setTextSelection(7);
  });
  expectPressed('H3', false);
  view.unmount();
  const secondListener = secondOn.mock.calls.find(([event]) => event === 'transaction')?.[1];
  expect(secondListener).toBeTypeOf('function');
  expect(secondOff).toHaveBeenCalledWith('transaction', secondListener);
});
