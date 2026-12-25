/** The first character of a name in upper case. Emoji and other characters outside the BMP stay whole. */
export function getMonogram(name: string): string {
  return (Array.from(name.trim())[0] ?? '').toUpperCase();
}
