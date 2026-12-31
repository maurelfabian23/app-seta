// src/utils/inputSanitizers.ts

export function onlyNumbers(text: string, maxLength?: number): string {
  const cleaned = text.replace(/[^0-9]/g, '');
  return typeof maxLength === 'number' ? cleaned.slice(0, maxLength) : cleaned;
}

export function decimalAmount(text: string, maxDecimals = 2, maxIntegerDigits = 10): string {
  let cleaned = text.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  if (cleaned.startsWith('.')) cleaned = '0' + cleaned;

  const firstDotIndex = cleaned.indexOf('.');
  if (firstDotIndex !== -1) {
    const integerPart = cleaned.slice(0, firstDotIndex).slice(0, maxIntegerDigits);
    const decimalPart = cleaned
      .slice(firstDotIndex + 1)
      .replace(/\./g, '')
      .slice(0, maxDecimals);
    return `${integerPart}.${decimalPart}`;
  }
  return cleaned.slice(0, maxIntegerDigits);
}

export function onlyLetters(text: string, maxLength?: number): string {
  const cleaned = text
    .replace(/[^a-zA-ZáéíóúÁÉÍÓÚüÜñÑ\s]/g, '')
    .replace(/\s{2,}/g, ' ');
  return typeof maxLength === 'number' ? cleaned.slice(0, maxLength) : cleaned;
}

export function safeAlphanumeric(text: string, maxLength?: number): string {
  const cleaned = text.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚüÜñÑ\s.,#\-\/&()°%×³:]/g, '');
  return typeof maxLength === 'number' ? cleaned.slice(0, maxLength) : cleaned;
}

export function sanitizeUniqueCode(text: string, maxLength = 24): string {
  return text.toUpperCase().replace(/[^A-Z0-9\-_]/g, '').slice(0, maxLength);
}

export function sanitizeVariableKey(text: string, maxLength = 20): string {
  return text.toLowerCase().replace(/[^a-z0-9_]/g, '').replace(/^[0-9]+/, '').slice(0, maxLength);
}

/** Auto-formatea escritura a DD/MM/AAAA */
export function dateMask(text: string): string {
  const digits = text.replace(/[^0-9]/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Convierte DD/MM/AAAA -> YYYY-MM-DD (ISO date) o null si es inválida */
export function parseDDMMYYYYToISO(value: string): string | null {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Convierte Date o YYYY-MM-DD -> DD/MM/AAAA */
export function formatISOToDDMMYYYY(isoDate?: string | Date | null): string {
  if (!isoDate) return '';
  if (isoDate instanceof Date) {
    return `${String(isoDate.getDate()).padStart(2, '0')}/${String(isoDate.getMonth() + 1).padStart(2, '0')}/${isoDate.getFullYear()}`;
  }
  const m = String(isoDate).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDate);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function getTodayISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
