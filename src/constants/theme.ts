// src/constants/theme.ts

export const SETA_THEME = {
  colors: {
    bg: '#0B1120',            // Fondo oscuro Fintech SETA
    surface: '#0f172a',       // slate-900 tarjetas
    surfaceAlt: '#1e293b',    // slate-800 inputs / chips
    border: '#1e293b',        // borde sutil dark
    borderStrong: '#334155',  // borde énfasis
    primary: '#0b224e',       // Azul oficial SETA
    primaryLight: '#1e3a8a',
    accent: '#f59e0b',        // Dorado / Amarillo Aragua
    accentDark: '#d97706',    // Ámbar botones
    danger: '#ef4444',        // Rojo alerta / Aragua
    dangerDark: '#c2182b',
    success: '#10b981',       // Esmeralda solvente
    text: '#f8fafc',          // Texto principal claro
    textSecondary: '#cbd5e1', // slate-300
    textMuted: '#64748b',     // slate-500
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  borderRadius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
  },
};

export const MUNICIPIOS_ARAGUA = [
  'Girardot (Maracay)',
  'Santiago Mariño (Turmero)',
  'José Félix Ribas (La Victoria)',
  'Mario Briceño Iragorry (El Limón)',
  'Sucre (Cagua)',
  'Francisco Linares Alcántara (Santa Rita)',
  'Zamora (Villa de Cura)',
  'Libertador (Palo Negro)',
  'José Ángel Lamas (Santa Cruz)',
  'Bolívar (San Mateo)',
  'San Casimiro',
  'San Sebastián',
  'Camatagua',
  'Urdaneta (Barbacoas)',
  'Santos Michelena (Las Tejerías)',
  'Revenga (El Consejo)',
  'Ocumare de la Costa de Oro',
  'Tovar (Colonia Tovar)',
] as const;

export const TAX_CATEGORIES = [
  { key: 'tfr', label: 'Timbres Fiscales (TFR)' },
  { key: 'papel_sellado', label: 'Papel Sellado' },
  { key: 'mineria', label: 'Minerales No Metálicos' },
  { key: 'contratos', label: 'Retención 1x1000' },
  { key: 'deber_formal', label: 'Deberes Formales' },
  { key: 'multa', label: 'Multas y Sanciones' },
] as const;

export const BANCOS_VENEZUELA = [
  { code: '0102', name: 'Banco de Venezuela' },
  { code: '0105', name: 'Banco Mercantil' },
  { code: '0108', name: 'Banco Provincial' },
  { code: '0134', name: 'Banesco' },
  { code: '0114', name: 'Bancaribe' },
  { code: '0191', name: 'BNC' },
  { code: '0172', name: 'Bancamiga' },
] as const;

export const MUNICIPIO_OPTIONS = MUNICIPIOS_ARAGUA.map((m) => ({ value: m, label: m }));
export const TAX_CATEGORY_OPTIONS = TAX_CATEGORIES.map((c) => ({ value: c.key, label: c.label }));
export const BANCO_OPTIONS = BANCOS_VENEZUELA.map((b) => ({ value: b.code, label: `${b.code} - ${b.name}` }));

export function getCategoryLabel(category: string): string {
  const found = TAX_CATEGORIES.find((c) => c.key === category);
  if (found) return found.label;
  if (category === 'mining') return 'Minerales No Metálicos';
  if (category === 'withholding_1x1000') return 'Retención 1x1000';
  if (category === 'fine') return 'Multas y Sanciones';
  return category ? category.toUpperCase() : 'Tributo Estadal';
}

export function getTaxStatusMeta(status: string): { label: string; bg: string; border: string; text: string } {
  switch (status) {
    case 'solvente':
      return { label: 'SOLVENTE / ACTIVO', bg: 'bg-emerald-500/15', border: 'border-emerald-500/40', text: 'text-emerald-700 dark:text-emerald-400' };
    case 'deudor':
      return { label: 'DEUDOR', bg: 'bg-red-500/15', border: 'border-red-500/40', text: 'text-red-700 dark:text-red-400' };
    case 'sancionado':
      return { label: 'SANCIONADO', bg: 'bg-orange-500/15', border: 'border-orange-500/40', text: 'text-orange-700 dark:text-orange-400' };
    case 'inactivo':
      return { label: 'INACTIVO', bg: 'bg-slate-200 dark:bg-slate-700/40', border: 'border-slate-300 dark:border-slate-600', text: 'text-slate-600 dark:text-slate-400' };
    default:
      return { label: 'EN REVISIÓN', bg: 'bg-amber-500/15', border: 'border-amber-500/40', text: 'text-amber-700 dark:text-amber-400' };
  }
}

export function getObligationStatusMeta(status: string): { label: string; bg: string; border: string; text: string } {
  switch (status) {
    case 'paid':
    case 'approved':
      return { label: 'PAGADA', bg: 'bg-emerald-500/15', border: 'border-emerald-500/40', text: 'text-emerald-700 dark:text-emerald-400' };
    case 'partial':
      return { label: 'PARCIAL', bg: 'bg-sky-500/15', border: 'border-sky-500/40', text: 'text-sky-700 dark:text-sky-400' };
    case 'expired':
      return { label: 'VENCIDA', bg: 'bg-rose-500/15 dark:bg-rose-500/20', border: 'border-rose-500/40 dark:border-rose-500/50', text: 'text-rose-700 dark:text-rose-400' };
    case 'rejected':
      return { label: 'RECHAZADA / ANULADA', bg: 'bg-slate-200 dark:bg-slate-700/40', border: 'border-slate-300 dark:border-slate-600', text: 'text-slate-600 dark:text-slate-400' };
    default:
      return { label: 'PENDIENTE', bg: 'bg-amber-500/15', border: 'border-amber-500/40', text: 'text-amber-700 dark:text-amber-400' };
  }
}

export function getPaymentStatusMeta(status: string): { label: string; bg: string; border: string; text: string } {
  switch (status) {
    case 'approved':
    case 'paid':
      return { label: 'APROBADO', bg: 'bg-emerald-500/15', border: 'border-emerald-500/40', text: 'text-emerald-700 dark:text-emerald-400' };
    case 'rejected':
      return { label: 'RECHAZADO', bg: 'bg-red-500/15', border: 'border-red-500/40', text: 'text-red-700 dark:text-red-400' };
    default:
      return { label: 'EN REVISIÓN', bg: 'bg-amber-500/15', border: 'border-amber-500/40', text: 'text-amber-700 dark:text-amber-400' };
  }
}

export function formatBs(amount: number | string | null | undefined): string {
  const n = Number(amount) || 0;
  return `Bs. ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
