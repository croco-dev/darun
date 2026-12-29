/** Reads a 1-based step number from the address. A number the flow does not have opens the first step. */
export function readStepNumber(raw: string | null, stepCount: number): number {
  const text = raw?.trim() ?? '';
  const step = /^\d+$/.test(text) ? Number(text) : 1;
  return step >= 1 && step <= stepCount ? step : 1;
}

export function stepSearch(search: string, stepNumber: number): string {
  const params = new URLSearchParams(search);
  params.delete('step');
  params.delete('study');
  if (stepNumber > 1) params.set('step', String(stepNumber));
  const query = params.toString();
  return query ? `?${query}` : '';
}
