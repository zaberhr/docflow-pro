const words = (s: string) => s.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2').match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
const lines = (s: string, f: (l: string) => string) => s.split('\n').map(f).join('\n')
const spaces = (s: string) => lines(s.replace(/\r\n?/g, '\n'), l => l.replace(/[^\S\n]+/g, ' ').trim())
const small = new Set('a an and as at but by for in nor of on or the to via'.split(' '))

export const formats: Record<string, (s: string) => string> = {
  'UPPERCASE': s => s.toUpperCase(),
  'lowercase': s => s.toLowerCase(),
  'Capital Case': s => s.replace(/\S+/g, w => w.charAt(0).toUpperCase() + w.slice(1)),
  'Proper Case': s => s.replace(/\S+/g, cap),
  'Sentence Case': s => s.toLowerCase().replace(/(^\s*|[.!?।]\s+|\n\s*)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()),
  'Title Case': s => lines(s, l => { let n = 0; const total = l.match(/\S+/g)?.length ?? 0
    return l.replace(/\S+/g, w => { const i = n++; return i && i < total - 1 && small.has(w.toLowerCase()) ? w.toLowerCase() : cap(w) }) }),
  'camelCase': s => lines(s, l => words(l).map((w, i) => i ? cap(w) : w.toLowerCase()).join('')),
  'PascalCase': s => lines(s, l => words(l).map(cap).join('')),
  'snake_case': s => lines(s, l => words(l).join('_').toLowerCase()),
  'kebab-case': s => lines(s, l => words(l).join('-').toLowerCase()),
  'CONSTANT_CASE': s => lines(s, l => words(l).join('_').toUpperCase()),
  'Remove Extra Spaces': s => lines(s, l => l.replace(/[^\S\r\n]+/g, ' ').trim()),
  'Remove All Extra Line Breaks': s => s.replace(/(\r?\n)+/g, '\n').trim(),
  'Remove Duplicate Blank Lines': s => s.replace(/\r\n?/g, '\n').replace(/\n([^\S\n]*\n){2,}/g, '\n\n'),
  'Trim Leading and Trailing Spaces': s => lines(s, l => l.trim()),
  'Normalize Text Formatting': s => spaces(s).replace(/\n{3,}/g, '\n\n').trim(),
}
