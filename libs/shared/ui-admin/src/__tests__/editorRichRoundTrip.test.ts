import { renderProductDescriptionDocument } from '@darun/products-datasource';
import type { ProductDescriptionDocument } from '@darun/products-domain';
import { markUpPlainProductDescription } from '@darun/products-domain/info';
import { Editor } from '@tiptap/core';
import { describe, expect, it, vi } from 'vitest';
import { createAdminEditorExtensions } from '../Editor/extensions';

const richDoc: ProductDescriptionDocument = {
  intro: { text: '토스는 간편한 금융 서비스입니다.', evidenceRefs: ['product:summary'] },
  sections: [
    {
      title: '무료 송금 기능',
      paragraphs: [
        {
          text: '수수료 없는 송금을 지원합니다.',
          evidenceRefs: ['feature:feat-1', 'link:link-1'],
          bullets: ['주말에도 송금 가능', '받는 사람 계좌 확인 가능'],
          quote: true,
          link: { label: '공식 안내', url: 'https://example.com/guide' },
        },
      ],
    },
  ],
  recommendedIf: [{ text: '간편 송금을 자주 쓰는 사람에게 유용합니다.', evidenceRefs: ['feature:feat-1'] }],
  limitations: [],
  closing: { text: '일상 금융 업무를 돕는 서비스입니다.', evidenceRefs: ['product:summary'] },
};

function typeInto(editor: Editor, text: string) {
  const { view } = editor;
  for (const character of text) {
    const { from, to } = view.state.selection;
    const replaced = view.someProp('handleTextInput', handle => handle(view, from, to, character, () => view.state.tr));
    if (!replaced) view.dispatch(view.state.tr.insertText(character));
  }
}

describe('직접 입력한 글자의 자동 바꿈', () => {
  it.each(['1/2 부터 3/4 까지 1/4 만', 'npm run dev --watch 옵션', '약관 (c) 항목과 (r) 항목, (tm) 표기'])(
    '날짜와 명령 옵션, 괄호 항목은 입력한 그대로 둔다 (%s)',
    text => {
      const editor = new Editor({ extensions: createAdminEditorExtensions() });
      try {
        typeInto(editor, text);
        expect(editor.getHTML()).toBe(`<p>${text}</p>`);
      } finally {
        editor.destroy();
      }
    }
  );

  it('따옴표·말줄임표·화살표·곱하기 기호는 바꾼다', () => {
    const editor = new Editor({ extensions: createAdminEditorExtensions() });
    try {
      typeInto(editor, '"메모" 앱... -> 2x3 ');
      expect(editor.getText()).toBe('“메모” 앱… → 2×3 ');
    } finally {
      editor.destroy();
    }
  });
});

describe('admin editor rich schema round-trip', () => {
  it('preserves h2/list/link/blockquote semantics for rendered candidate HTML', () => {
    const html = renderProductDescriptionDocument(richDoc, new Date('2026-09-27T12:00:00Z'));
    const editor = new Editor({ extensions: createAdminEditorExtensions(undefined, true), content: html });
    try {
      const roundTripped = editor.getHTML();
      const doc = new DOMParser().parseFromString(roundTripped, 'text/html');
      expect(doc.querySelector('h2')?.textContent).toBe('무료 송금 기능');
      expect(doc.querySelector('blockquote p')?.textContent).toContain('수수료 없는 송금을 지원합니다.');
      const listItems = [...doc.querySelectorAll('ul li')].map(li => li.textContent);
      expect(listItems).toEqual(expect.arrayContaining(['주말에도 송금 가능', '받는 사람 계좌 확인 가능']));
      expect(doc.querySelector('section[data-description-section="recommend"] li')?.textContent).toBe(
        '간편 송금을 자주 쓰는 사람에게 유용합니다.'
      );
      const anchor = doc.querySelector('a[href="https://example.com/guide"]');
      expect(anchor?.textContent).toBe('공식 안내');
    } finally {
      editor.destroy();
    }
  });

  it('keeps the marked up lines of a plain text description', () => {
    const html = markUpPlainProductDescription(
      '토스는 금융 앱입니다.\n\n[자산]\n+ 계좌를 모아 보는 분\n+ 용돈을 관리하는 분'
    );
    const editor = new Editor({ extensions: createAdminEditorExtensions(undefined, true), content: html });
    try {
      expect(editor.getHTML()).toBe(
        '<p>토스는 금융 앱입니다.</p><p>[자산]<br>+ 계좌를 모아 보는 분<br>+ 용돈을 관리하는 분</p>'
      );
    } finally {
      editor.destroy();
    }
  });

  it('fits an open nested-list clipboard slice before a linked heading without breaking the document', () => {
    const source = new Editor({
      extensions: createAdminEditorExtensions(),
      content: '<ul><li><p>Outer</p><ul><li><p>Inside list</p></li></ul></li></ul><p>After list</p>',
    });
    const destination = new Editor({
      extensions: createAdminEditorExtensions(undefined, false, html => html),
      content: '<h2 data-section-id="saved-section">Original heading</h2><p>Original text</p>',
    });
    try {
      let from = 0;
      let to = 0;
      source.state.doc.descendants((node, pos) => {
        if (node.type.name !== 'paragraph') return;
        if (node.textContent === 'Inside list') from = pos + 3;
        if (node.textContent === 'After list') to = pos + 6;
      });
      const slice = source.state.doc.slice(from, to);
      expect(slice.openStart).toBeGreaterThan(1);
      const { dom } = source.view.serializeForClipboard(slice);

      vi.spyOn(destination.view, 'coordsAtPos').mockReturnValue({ left: 0, right: 0, top: 0, bottom: 0 });
      destination.commands.setTextSelection(1);
      destination.view.pasteHTML(dom.innerHTML, new Event('paste') as ClipboardEvent);

      expect(() => destination.state.doc.check()).not.toThrow();
      expect(destination.getText()).toContain('side list');
      expect(destination.getHTML()).toContain('<h2 data-section-id="saved-section">Original heading</h2>');
    } finally {
      source.destroy();
      destination.destroy();
    }
  });

  it('keeps ordinary text drops inline in an editor with section IDs', () => {
    const editor = new Editor({
      extensions: createAdminEditorExtensions(undefined, false, html => html),
      content: '<h2 data-section-id="saved-section">Title</h2><p>Move me</p><p>One two</p>',
    });
    try {
      const from = editor.state.doc.child(0).nodeSize + 1;
      const end = from + 'Move me'.length;
      const destination = from + editor.state.doc.child(1).nodeSize + 'One '.length;
      editor.commands.setTextSelection({ from, to: end });
      vi.spyOn(editor.view, 'posAtCoords')
        .mockReturnValueOnce({ pos: from, inside: from - 1 })
        .mockReturnValue({ pos: destination, inside: destination - 1 });
      vi.spyOn(editor.view, 'coordsAtPos').mockReturnValue({ left: 0, right: 0, top: 0, bottom: 0 });

      const contents = new Map<string, string>();
      const transfer = {
        files: [],
        clearData: () => contents.clear(),
        getData: (type: string) => contents.get(type) ?? '',
        setData: (type: string, value: string) => contents.set(type, value),
      };
      for (const type of ['dragstart', 'drop']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
        Object.defineProperty(event, 'dataTransfer', { value: transfer });
        editor.view.dom.dispatchEvent(event);
      }

      expect(editor.getHTML()).toBe('<h2 data-section-id="saved-section">Title</h2><p></p><p>One Move metwo</p>');
    } finally {
      editor.destroy();
    }
  });

  it('keeps legacy v1 candidate HTML readable by the editor', () => {
    const storedV1Html = '<h3>구 소개 제목</h3><p>구 렌더러로 만든 후보</p><p><em>2026년 9월 - Editor. DAO</em></p>';
    const editor = new Editor({ extensions: createAdminEditorExtensions(), content: storedV1Html });
    try {
      const doc = new DOMParser().parseFromString(editor.getHTML(), 'text/html');
      expect(doc.querySelector('h3')?.textContent).toBe('구 소개 제목');
      expect(doc.body.textContent).toContain('구 렌더러로 만든 후보');
      expect(storedV1Html).toBe(
        '<h3>구 소개 제목</h3><p>구 렌더러로 만든 후보</p><p><em>2026년 9월 - Editor. DAO</em></p>'
      );
    } finally {
      editor.destroy();
    }
  });
});
