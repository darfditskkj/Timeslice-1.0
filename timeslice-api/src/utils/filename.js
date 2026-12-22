export function sanitizeFilenameStem(raw, fallback = 'video') {
  const cleaned = String(raw || fallback)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._ -]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 72);
  return cleaned || fallback;
}

export function safeContentDispositionFilename(name) {
  return String(name || 'media.bin')
    .replace(/["\\\r\n]/g, '')
    .trim() || 'media.bin';
}
