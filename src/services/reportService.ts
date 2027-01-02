// src/services/reportService.ts
import { supabase } from './supabase';
import { Obligation, PaymentRecord, UserProfile } from '../types';
import { useAuthStore } from '../stores/authStore';

export interface DetailedObligationWithPayments extends Obligation {
  payments: PaymentRecord[];
}

export interface DetailedAuditReportData {
  profile: UserProfile | null;
  declarations: DetailedObligationWithPayments[];
  totals: {
    totalDeclarado: number;
    totalConciliadoAprobado: number;
    totalEnRevision: number;
    totalRechazado: number;
    saldoPendiente: number;
    saldoFavor: number;
  };
  bcvRate: number;
  reportSerial: string;
  generatedAt: string;
}

export const reportService = {
  getTaxpayerDetailedReport: async (taxpayerId: string): Promise<DetailedAuditReportData> => {
    let profileData: UserProfile | null = null;
    try {
      const { data } = await supabase
        .from('taxpayers')
        .select('*')
        .eq('id', taxpayerId)
        .maybeSingle();
      if (data) profileData = data as UserProfile;
    } catch (_) {}

    if (!profileData) {
      profileData = useAuthStore.getState().profile;
    }

    const { data: obligationsData, error: oblErr } = await supabase
      .from('obligations')
      .select('*, payments (*)')
      .eq('taxpayer_id', taxpayerId)
      .order('created_at', { ascending: false });

    if (oblErr) throw oblErr;

    let bcvRate = 45.5;
    try {
      const { data: taxSettings } = await supabase
        .from('tax_settings')
        .select('bcv_rate')
        .eq('id', 'current')
        .maybeSingle();
      if (taxSettings?.bcv_rate) bcvRate = Number(taxSettings.bcv_rate);
    } catch (_) {}

    const declarations = (obligationsData || []).map((item: any) => ({
      ...item,
      amount: Number(item.amount) || 0,
      paid_amount: Number(item.paid_amount) || 0,
      payments: (item.payments || []).map((p: any) => ({
        ...p,
        amount: Number(p.amount) || 0,
        credit_generated: Number(p.credit_generated) || 0,
      })),
    })) as DetailedObligationWithPayments[];

    let totalDeclarado = 0;
    let totalConciliadoAprobado = 0;
    let totalEnRevision = 0;
    let totalRechazado = 0;

    declarations.forEach((decl) => {
      totalDeclarado += decl.amount;
      totalConciliadoAprobado += decl.paid_amount;
      decl.payments.forEach((p) => {
        if (p.status === 'pending') totalEnRevision += p.amount;
        if (p.status === 'rejected') totalRechazado += p.amount;
      });
    });

    const saldoPendiente = Math.max(0, totalDeclarado - totalConciliadoAprobado);
    const now = new Date();
    const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    let randSuffix = '';
    try {
      const bytes = new Uint8Array(4);
      if (typeof globalThis.crypto?.getRandomValues === 'function') {
        globalThis.crypto.getRandomValues(bytes);
        randSuffix = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      }
    } catch (_) {}
    if (!randSuffix) {
      randSuffix = `${Date.now().toString(36).slice(-4)}${Math.floor(1000 + Math.random() * 9000)}`.toUpperCase();
    }
    const reportSerial = `SETA-REP-${datePart}-${randSuffix}`;

    return {
      profile: profileData,
      declarations,
      totals: {
        totalDeclarado,
        totalConciliadoAprobado,
        totalEnRevision,
        totalRechazado,
        saldoPendiente,
        saldoFavor: Number(profileData?.credit_balance) || 0,
      },
      bcvRate,
      reportSerial,
      generatedAt: now.toLocaleString('es-VE'),
    };
  },
};
