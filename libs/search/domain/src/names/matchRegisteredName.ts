const normalizeName = (name: string) => name.normalize('NFC').trim().toLowerCase();
const spaceless = (text: string) => text.replace(/\s+/g, '');

/** Names are registered as "네이버 (Naver)"; the whole name, "네이버" and "Naver" all name the same service. */
function registeredNames(name: string): string[] {
  const whole = normalizeName(name);
  const aliasStart = whole.lastIndexOf('(');
  if (aliasStart < 0 || !whole.endsWith(')')) return [whole];
  return [whole, whole.slice(0, aliasStart).trim(), whole.slice(aliasStart + 1, -1).trim()];
}

/** 2 for the very name, 1 for a name that differs only in spacing, 0 otherwise. */
export function matchRegisteredName(names: readonly string[], query: string): 0 | 1 | 2 {
  const wanted = normalizeName(query);
  if (!wanted) return 0;
  const candidates = names.flatMap(registeredNames);
  if (candidates.includes(wanted)) return 2;
  return candidates.some(candidate => spaceless(candidate) === spaceless(wanted)) ? 1 : 0;
}
