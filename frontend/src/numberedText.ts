export function numberedTextItems(value: unknown): string[] {
  if (value === null || value === undefined) return []
  return String(value)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function normalizeNumberedText(value: unknown): string {
  return numberedTextItems(value).join('\n')
}
