const blocked = new Set(['state', 'node_modules']);
export function notePath(value) {
  if (typeof value !== 'string' || value.length > 500 || /[\\\x00-\x1f]/.test(value)) throw new Error('Ungültiger Notizpfad.');
  const parts = value.split('/');
  if (parts.some(p => !p || p.startsWith('.') || blocked.has(p.toLowerCase())) || !value.toLowerCase().endsWith('.md')) {
    throw new Error('Nur Markdown-Notizen außerhalb versteckter und interner Ordner sind erlaubt.');
  }
  return value;
}
export function replacement(current, before, after) {
  if (typeof after !== 'string') throw new Error('Ungültiger Änderungsvorschlag.');
  if (current !== before) throw new Error('Die Notiz wurde inzwischen geändert. Bitte einen neuen Vorschlag erstellen.');
  return after;
}
