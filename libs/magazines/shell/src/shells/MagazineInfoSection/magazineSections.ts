import DOMPurify from 'isomorphic-dompurify';

const headingSelector = 'h1,h2,h3,h4,h5,h6';
const sectionIdAttribute = 'data-section-id';
const sectionIdPattern = /^(?:legacy-[1-9][0-9]*|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export const contentsId = 'magazine-contents';
export const sectionPrefix = 'magazine-section-';

function addLegacySectionIds(headings: HTMLElement[]) {
  if (headings.some(heading => heading.hasAttribute(sectionIdAttribute))) return;

  headings.forEach((heading, index) => {
    heading.setAttribute(sectionIdAttribute, `legacy-${index + 1}`);
  });
}

export function prepareMagazineEditorContent(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  addLegacySectionIds([...template.content.querySelectorAll<HTMLElement>(headingSelector)]);
  return template.innerHTML;
}

export function renderMagazineSections(html: string, backToContents: string) {
  const fragment = DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, RETURN_DOM_FRAGMENT: true });
  const container = fragment.ownerDocument.createElement('div');
  container.append(fragment);

  for (const element of container.querySelectorAll('[id], [name]')) {
    for (const attribute of ['id', 'name']) {
      const value = element.getAttribute(attribute);
      if (value === contentsId || value?.startsWith(sectionPrefix)) element.removeAttribute(attribute);
    }
  }

  const headings = [...container.querySelectorAll<HTMLElement>(headingSelector)];
  addLegacySectionIds(headings);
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

    const id = sectionPrefix + token;
    heading.id = id;
    heading.tabIndex = -1;
    sections.push({ id, label });

    const back = container.ownerDocument.createElement('a');
    back.href = `#${contentsId}`;
    back.textContent = backToContents;
    back.className = 'inline-block text-xs text-dark-600 focus-visible:outline-2 focus-visible:outline-offset-2';
    heading.after(back);
  }

  return { html: container.innerHTML, sections };
}
