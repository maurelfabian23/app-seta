// src/utils/htmlSanitizer.ts

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

/**
 * Escapa caracteres especiales HTML para prevenir inyección HTML / XSS
 * en documentos generados dinámicamente para PDF/impresión.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"'`]/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutraliza prefijos de fórmulas peligrosas en hojas de cálculo (CWE-1236)
 * conservando números reales como numéricos.
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  const str = String(value);
  if (FORMULA_TRIGGER_REGEX.test(str)) {
    return `'${str}`;
  }
  return str;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Convierte un ArrayBuffer a cadena Base64 sin depender de Buffer de Node.js
 * (compatible con React Native Hermes, iOS, Android y Web).
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const len = bytes.length;
  let result = '';

  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;

    const triplet = (a << 16) | (b << 8) | c;
    result += BASE64_CHARS[(triplet >> 18) & 0x3f];
    result += BASE64_CHARS[(triplet >> 12) & 0x3f];
    result += i + 1 < len ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    result += i + 2 < len ? BASE64_CHARS[triplet & 0x3f] : '=';
  }

  return result;
}
