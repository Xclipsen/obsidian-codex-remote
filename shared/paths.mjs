const blocked = new Set(['state', 'node_modules']);
export function notePath(value) {
  if (typeof value !== 'string' || value.length > 500 || /[\\\x00-\x1f]/.test(value)) throw new Error('Invalid note path.');
  const parts = value.split('/');
  if (parts.some(p => !p || p.startsWith('.') || blocked.has(p.toLowerCase())) || !value.toLowerCase().endsWith('.md')) {
    throw new Error('Only Markdown notes outside hidden and internal folders are allowed.');
  }
  return value;
}
export function replacement(current, before, after) {
  if (typeof after !== 'string') throw new Error('Invalid change proposal.');
  if (current !== before) throw new Error('This note has changed. Request a new proposal.');
  return after;
}
