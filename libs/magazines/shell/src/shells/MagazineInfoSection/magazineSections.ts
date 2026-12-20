import { isProductMention } from '@darun/magazines-feature/mentions';
import { focusRingClassName } from '@darun/ui';
import DOMPurify from 'isomorphic-dompurify';
import type { ProductMentions } from './ProductMentionDialog';

const headingSelector = 'h1,h2,h3,h4,h5,h6';
const sectionIdAttribute = 'data-section-id';
const sectionIdPattern = /^(?:legacy-[a-f0-9]{16}-[1-9]\d*|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export const contentsId = 'magazine-contents';
export const sectionPrefix = 'magazine-section-';

function parseMagazineBody(html: string) {
  const fragment = DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, RETURN_DOM_FRAGMENT: true });
  const container = fragment.ownerDocument.createElement('div');
  container.append(fragment);
  return container;
}

function legacyDocumentId(html: string) {
  // Bind positional fallback IDs to the unmarked revision so an older writer cannot retarget them.
  const prime = BigInt('0x100000001b3');
  let hash = BigInt('0xcbf29ce484222325');
  for (const byte of new TextEncoder().encode(html)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * prime);
  }
  return hash.toString(16).padStart(16, '0');
}

function identifySections(container: HTMLElement, source: string) {
  const headings = [...container.querySelectorAll<HTMLElement>(headingSelector)];
  if (!headings.length || headings.some(heading => heading.hasAttribute(sectionIdAttribute))) return headings;

  const documentId = legacyDocumentId(source);
  headings.forEach((heading, index) => {
    heading.setAttribute(sectionIdAttribute, `legacy-${documentId}-${index + 1}`);
  });
  return headings;
}

export function prepareMagazineEditorContent(html: string) {
  const container = parseMagazineBody(html);
  identifySections(container, html);
  return container.innerHTML;
}

function removeReservedTargets(container: HTMLElement) {
  for (const element of container.querySelectorAll('[id], [name]')) {
    for (const attribute of ['id', 'name']) {
      const value = element.getAttribute(attribute);
      if (value === contentsId || value?.startsWith(sectionPrefix)) element.removeAttribute(attribute);
    }
  }
}

export function renderMagazineSections(html: string, backToContents: string, mentions?: ProductMentions) {
  const container = parseMagazineBody(html);
  removeReservedTargets(container);
  for (const link of container.querySelectorAll('a')) {
    link.removeAttribute('data-mention');
    const href = link.getAttribute('href');
    if (!href || !isProductMention(href)) continue;
    const product = mentions?.products.find(item => item.marker === href);
    if (!product) {
      link.replaceWith(...link.childNodes);
      continue;
    }
    link.setAttribute('href', product.href);
    link.removeAttribute('target');
    link.setAttribute('aria-haspopup', 'dialog');
    link.dataset.mention = product.id;
  }
  const headings = identifySections(container, html);
  const tokenCounts = new Map<string, number>();
  for (const heading of headings) {
    const token = heading.getAttribute(sectionIdAttribute);
    if (token) tokenCounts.set(token, (tokenCounts.get(token) ?? 0) + 1);
  }

  const sections: { id: string; label: string }[] = [];

  for (const heading of headings) {
    const token = heading.getAttribute(sectionIdAttribute);
    const label = heading.textContent?.replace(/\s+/g, ' ').trim();
    if (!label || !token || !sectionIdPattern.test(token) || tokenCounts.get(token) !== 1) continue;
    if (heading.closest('[hidden], [aria-hidden="true"]')) continue;

    const id = sectionPrefix + token;
    if (heading.id) {
      const existingTarget = container.ownerDocument.createElement('span');
      existingTarget.id = heading.id;
      heading.prepend(existingTarget);
    }
    heading.id = id;
    heading.tabIndex = -1;
    sections.push({ id, label });

    const back = container.ownerDocument.createElement('a');
    back.href = `#${contentsId}`;
    back.textContent = backToContents;
    back.className = `inline-block rounded-sm text-xs text-muted-foreground ${focusRingClassName}`;
    heading.after(back);
  }

  return { html: container.innerHTML, sections };
}
