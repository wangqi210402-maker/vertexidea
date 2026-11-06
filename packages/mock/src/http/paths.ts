/**
 * MSW path matcher that works for relative and absolute request URLs
 * (Vitest uses `http://localhost/...`; browser uses same-origin paths).
 */
export function mswPath(path: string): string {
  if (path.includes('*') || path.startsWith('http')) return path
  return `*${path}`
}
