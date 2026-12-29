export function normalizeCategoryName(name: string) {
  return name.normalize('NFC').trim().toLowerCase();
}
