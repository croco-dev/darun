'use client';

import { useExistingProductCandidates } from '../ExistingProductCandidates';
import { type NewProductFormProps, useNewProductForm } from './useNewProductForm';

export function NewProductForm(props: Readonly<NewProductFormProps>) {
  const { form, submit, children, loading, isUploading, cancelUpload, candidateName, candidateUrl, submitError } =
    useNewProductForm(props);
  const candidates = useExistingProductCandidates(candidateName, candidateUrl);
  return (
    <form
      id="new-product-form"
      onSubmit={form.onSubmit(values => {
        if (candidates.status !== 'loading') return submit(values);
      })}
    >
      {children({ form, loading, isUploading, cancelUpload, candidates, submitError })}
    </form>
  );
}
