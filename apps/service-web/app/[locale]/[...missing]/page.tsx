import { notFound } from '@darun/utils-router';

export { generateMetadata } from '../not-found';

// Unknown addresses under a locale need a matching route to show the localized not-found page.
export default function MissingPage() {
  notFound();
}
