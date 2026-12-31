// src/types/index.ts

export type UserRole = 'contribuyente' | 'fiscal' | 'cobrador' | 'admin';

export type NaturalDocType = 'V' | 'E' | 'P';
export type JuridicoDocType = 'J' | 'G' | 'C';
export type DocType = NaturalDocType | JuridicoDocType;
export type PersonType = 'natural' | 'juridico';

export type TaxStatus = 'solvente' | 'deudor' | 'en_revision' | 'sancionado' | 'inactivo';

export type TaxCategory =
  | 'tfr'
  | 'papel_sellado'
  | 'mineria'
  | 'contratos'
  | 'deber_formal'
  | 'multa';

export type ObligationStatus = 'pending' | 'partial' | 'paid' | 'expired' | 'rejected';

export type PaymentStatus = 'pending' | 'approved' | 'rejected';

export type PaymentMethod =
  | 'pago_movil'
  | 'transferencia'
  | 'efectivo'
  | 'pos'
  | 'credito_fiscal';

export interface UserProfile {
  id: string;
  auth_user_id?: string | null;
  email?: string | null;
  full_name: string;
  name?: string;
  razon_social?: string | null;
  person_type: PersonType;
  doc_type: DocType;
  doc_number: string;
  phone_area_code: string;
  phone_number: string;
  role: UserRole;
  tax_status: TaxStatus;
  is_active: boolean;
  is_verified: boolean;
  ritea_completed: boolean;
  estado?: string;
  municipio: string;
  parroquia?: string | null;
  direccion_fiscal: string;
  representante_legal?: string | null;
  cedula_representante?: string | null;
  rif_document_url?: string | null;
  badge_number?: string | null;
  credit_balance: number;
  assigned_debt: number;
  debt_description?: string | null;
  expo_push_token?: string | null;
  has_auth_account?: boolean;
  pending_obligations_amount?: number;
  pending_payments_count?: number;
  terms_accepted_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface FormulaVariable {
  key: string;
  label: string;
  default_value: number;
  description?: string;
}

export interface TaxSettings {
  id: string;
  bcv_rate: number;
  currency_name: string;
  late_fee_percent?: number;
  updated_at?: string;
  updated_by?: string | null;
}

export interface TaxCatalogItem {
  id: string;
  code: string;
  name: string;
  category: TaxCategory;
  calculation_type: 'fixed' | 'percentage' | 'formula';
  rate_value: number;
  unit_name: string;
  formula_expression?: string | null;
  formula_variables?: FormulaVariable[];
  description?: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TaxCatalogHistoryEntry {
  id: string;
  catalog_id: string;
  changed_by?: string | null;
  changed_by_name: string;
  changed_by_doc: string;
  old_values: Record<string, any>;
  new_values: Record<string, any>;
  changed_at: string;
}

export interface Obligation {
  id: string;
  planilla_code: string;
  taxpayer_id: string;
  catalog_item_id?: string | null;
  tax_type: string;
  category: TaxCategory;
  concept: string;
  period?: string | null;
  reference_code?: string | null;
  base_amount: number;
  late_fee_amount: number;
  amount: number;
  paid_amount: number;
  status: ObligationStatus;
  issued_at: string;
  due_date: string;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
  // Enriquecidos por RPC
  taxpayer_name?: string;
  taxpayer_doc?: string;
  taxpayer_municipio?: string;
  pending_payments_amount?: number;
  remaining_amount?: number;
  effective_remaining?: number;
}

export interface PaymentRecord {
  id: string;
  obligation_id: string;
  taxpayer_id: string;
  payment_method: PaymentMethod;
  bank_code?: string | null;
  reference_number: string;
  amount: number;
  credit_generated: number;
  payment_date: string;
  receipt_url?: string | null;
  receipt_serial?: string | null;
  offline_reference?: string | null;
  status: PaymentStatus;
  rejection_reason?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface PaymentObligationGroup {
  obligation_id: string;
  planilla_code: string;
  concept: string;
  category: TaxCategory;
  obligation_amount: number;
  paid_amount: number;
  remaining_amount: number;
  obligation_status: ObligationStatus;
  due_date: string;
  taxpayer: {
    id: string;
    full_name: string;
    doc: string;
    email?: string | null;
    phone_area_code: string;
    phone_number: string;
    municipio: string;
    direccion_fiscal: string;
    credit_balance: number;
    tax_status: TaxStatus;
  };
  payments: PaymentRecord[];
}

export interface PaginatedResult<T> {
  total: number;
  page: number;
  page_size: number;
  items: T[];
}

export interface TaxpayerSummary {
  period: 'weekly' | 'monthly' | 'all';
  paid_count: number;
  paid_total: number;
  pending_total: number;
  credit_balance: number;
  breakdown_by_category: Array<{
    category: TaxCategory;
    count: number;
    total_amount: number;
    paid_amount: number;
    pending_amount: number;
  }>;
}

export interface DebtorRankingItem {
  id: string;
  full_name: string;
  doc: string;
  municipio: string;
  tax_status: TaxStatus;
  phone: string;
  obligations_debt: number;
  manual_debt: number;
  total_debt: number;
  categories: TaxCategory[];
  open_obligations: number;
  expired_count: number;
}

export interface AuditLogEntry {
  id: string;
  actor_name: string;
  actor_doc: string;
  table_name: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  old_data: Record<string, any> | null;
  new_data: Record<string, any> | null;
  created_at: string;
}

export type NotificationType =
  | 'payment_status'
  | 'kyc_status'
  | 'tax_due'
  | 'obligation_created'
  | 'credit_applied'
  | 'general';

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: NotificationType;
  is_read: boolean;
  read_at?: string | null;
  expires_at?: string;
  target_route?: string | null;
  target_id?: string | null;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface ReportResult {
  report_type: 'obligaciones' | 'pagos' | 'contribuyentes';
  count: number;
  total_amount: number;
  rows: Array<Record<string, any>>;
}

// Compatibilidad para componentes legacy
export type TaxType = TaxCategory | 'mining' | 'withholding_1x1000' | 'fine';
export type TaxDeclaration = Obligation;
