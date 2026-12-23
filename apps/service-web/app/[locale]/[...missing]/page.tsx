import { notFound } from 'next/navigation';

// Unknown addresses under a locale need a matching route to show the localized not-found page.
export default function MissingPage() {
  notFound();
}
