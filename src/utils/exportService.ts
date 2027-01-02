// src/utils/exportService.ts
import { Platform } from 'react-native';
import writeXlsxFile, { type Row } from 'write-excel-file/universal-single-thread';
import { showAlert } from './alert';
import { exportHtmlToPdf, shareBase64File } from './fileExport';
import { arrayBufferToBase64, escapeHtml, sanitizeSpreadsheetCell } from './htmlSanitizer';
import { formatBs, getCategoryLabel } from '@/src/constants/theme';
import { PaymentRecord } from '@/src/types';

export interface ReceiptExportParams {
  payment: PaymentRecord;
  taxpayerName: string;
  taxpayerDoc: string;
  taxpayerAddress?: string;
  planillaCode: string;
  concept: string;
  category: string;
}

export const exportService = {
  /** Genera y comparte/imprime el comprobante oficial de un pago aprobado */
  exportReceiptPdf: async (params: ReceiptExportParams): Promise<boolean> => {
    const { payment, taxpayerName, taxpayerDoc, taxpayerAddress, planillaCode, concept, category } = params;
    const serial = payment.receipt_serial || `SETA-PEND-${payment.reference_number}`;
    const emittedAt = payment.reviewed_at
      ? new Date(payment.reviewed_at).toLocaleString('es-VE')
      : new Date().toLocaleString('es-VE');

    const safeSerial = escapeHtml(serial);
    const safeStatus = escapeHtml(
      payment.status === 'approved' ? 'CONCILIADO / APROBADO' : payment.status.toUpperCase()
    );
    const safeTaxpayerName = escapeHtml(taxpayerName);
    const safeTaxpayerDoc = escapeHtml(taxpayerDoc);
    const safeTaxpayerAddress = taxpayerAddress ? escapeHtml(taxpayerAddress) : '';
    const safePlanilla = escapeHtml(planillaCode);
    const safeCategory = escapeHtml(getCategoryLabel(category));
    const safeConcept = escapeHtml(concept);
    const safeMethod = escapeHtml(payment.payment_method.replace('_', ' ').toUpperCase());
    const safeBankRef = escapeHtml(`${payment.bank_code || 'N/A'} • ${payment.reference_number}`);
    const safePaymentDate = escapeHtml(payment.payment_date);
    const safeEmittedAt = escapeHtml(emittedAt);

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>Comprobante ${safeSerial}</title>
<style>
  @page { size: letter portrait; margin: 18mm 14mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 12px; }
  .bar { display: flex; height: 5px; margin-bottom: 14px; }
  .bar div { flex: 1; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #071738; padding-bottom: 10px; margin-bottom: 16px; }
  .badge { display: inline-block; background: #dcfce7; color: #166534; border: 1px solid #86efac; padding: 4px 10px; border-radius: 999px; font-weight: 800; font-size: 10px; }
  .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 12px; }
  .grid { width: 100%; border-collapse: collapse; }
  .grid td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
  .label { color: #64748b; font-size: 10px; font-weight: 700; text-transform: uppercase; }
  .val { color: #071738; font-weight: 800; font-size: 12px; }
  .total { background: #071738; color: #fff; padding: 12px; border-radius: 8px; text-align: right; font-size: 16px; font-weight: 900; }
  .footer { margin-top: 24px; border-top: 1px dashed #94a3b8; padding-top: 10px; font-size: 9px; color: #64748b; }
</style>
</head>
<body>
  <div class="bar"><div style="background:#f59e0b"></div><div style="background:#c2182b"></div><div style="background:#0b224e"></div></div>
  <div class="header">
    <div>
      <div style="font-size:9px;color:#c2182b;font-weight:900;letter-spacing:1px;">GOBIERNO BOLIVARIANO DEL ESTADO ARAGUA</div>
      <div style="font-size:18px;font-weight:900;color:#071738;">SERVICIO TRIBUTARIO DE ARAGUA (SETA)</div>
      <div style="font-size:11px;color:#475569;">COMPROBANTE OFICIAL DE PAGO Y CONCILIACIÓN</div>
    </div>
    <div style="text-align:right;">
      <div class="label">SERIAL OFICIAL</div>
      <div style="font-family:monospace;font-size:12px;font-weight:900;color:#071738;">${safeSerial}</div>
      <div style="margin-top:6px;"><span class="badge">✓ ${safeStatus}</span></div>
    </div>
  </div>
  <div class="box">
    <div class="label">Contribuyente / Razón Social</div>
    <div class="val" style="margin-bottom:6px;">${safeTaxpayerName}</div>
    <div class="label">Identificación Fiscal (C.I. / RIF)</div>
    <div class="val" style="font-family:monospace;margin-bottom:6px;">${safeTaxpayerDoc}</div>
    ${safeTaxpayerAddress ? `<div class="label">Domicilio Fiscal</div><div style="font-size:11px;">${safeTaxpayerAddress}</div>` : ''}
  </div>
  <div class="box">
    <table class="grid">
      <tr><td class="label">Planilla</td><td class="val" style="font-family:monospace;">${safePlanilla}</td></tr>
      <tr><td class="label">Ramo / Categoría</td><td class="val">${safeCategory}</td></tr>
      <tr><td class="label">Concepto</td><td>${safeConcept}</td></tr>
      <tr><td class="label">Método de Pago</td><td class="val">${safeMethod}</td></tr>
      <tr><td class="label">Banco / Referencia</td><td class="val" style="font-family:monospace;">${safeBankRef}</td></tr>
      <tr><td class="label">Fecha de Pago</td><td>${safePaymentDate}</td></tr>
      <tr><td class="label">Fecha de Aprobación</td><td>${safeEmittedAt}</td></tr>
      ${Number(payment.credit_generated) > 0 ? `<tr><td class="label" style="color:#0369a1;">Excedente Acreditado (Saldo a Favor)</td><td class="val" style="color:#0369a1;">${escapeHtml(formatBs(payment.credit_generated))}</td></tr>` : ''}
    </table>
  </div>
  <div class="total">TOTAL PAGADO: ${escapeHtml(formatBs(payment.amount))}</div>
  <div class="footer">
    Documento electrónico emitido por el Servicio Tributario del Estado Bolivariano de Aragua (SETA).
    La conservación de este comprobante avala la conciliación de la obligación indicada.
  </div>
</body>
</html>`;

    try {
      await exportHtmlToPdf(html, `comprobante_${serial}.pdf`, `Comprobante SETA ${serial}`);
      return true;
    } catch (err: any) {
      showAlert('Error al generar PDF', err.message || 'No se pudo exportar el comprobante.');
      return false;
    }
  },

  /** Exporta un reporte tabular en PDF vectorial con escape HTML estricto */
  exportReportPdf: async (
    title: string,
    filtersSummary: string,
    columns: Array<{ key: string; label: string }>,
    rows: Array<Record<string, any>>,
    totalAmount: number
  ): Promise<boolean> => {
    if (!rows || rows.length === 0) {
      showAlert('Sin datos', 'No hay registros que coincidan con los filtros para exportar.');
      return false;
    }

    const headHtml = columns
      .map(
        (c) =>
          `<th style="padding:6px 8px;text-align:left;font-size:9px;background:#0b224e;color:#fff;">${escapeHtml(c.label)}</th>`
      )
      .join('');

    const bodyHtml = rows
      .map(
        (r, i) =>
          `<tr style="background:${i % 2 === 0 ? '#fff' : '#f8fafc'};border-bottom:1px solid #e2e8f0;">${columns
            .map(
              (c) =>
                `<td style="padding:5px 8px;font-size:9px;color:#1e293b;">${escapeHtml(r[c.key] ?? '-')}</td>`
            )
            .join('')}</tr>`
      )
      .join('');

    const safeTitle = escapeHtml(title);
    const safeFilters = escapeHtml(filtersSummary);
    const safeDate = escapeHtml(new Date().toLocaleString('es-VE'));

    const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"/><title>${safeTitle}</title>
<style>@page { size: letter landscape; margin: 12mm; } body { font-family: Arial, sans-serif; color: #0f172a; font-size: 10px; }</style>
</head>
<body>
  <div style="display:flex;height:4px;margin-bottom:10px;"><div style="flex:1;background:#f59e0b"></div><div style="flex:1;background:#c2182b"></div><div style="flex:1;background:#0b224e"></div></div>
  <h2 style="margin:0;color:#071738;">SETA Aragua: ${safeTitle}</h2>
  <div style="font-size:10px;color:#475569;margin-bottom:10px;">Generado: ${safeDate}. Filtros: ${safeFilters}. Total registros: ${rows.length}</div>
  <table style="width:100%;border-collapse:collapse;border:1px solid #cbd5e1;">
    <thead><tr>${headHtml}</tr></thead>
    <tbody>${bodyHtml}</tbody>
  </table>
  <div style="margin-top:10px;text-align:right;font-size:12px;font-weight:900;color:#071738;">
    Total Consolidado: ${escapeHtml(formatBs(totalAmount))}
  </div>
</body></html>`;

    try {
      await exportHtmlToPdf(html, `reporte_seta_${Date.now()}.pdf`, title);
      return true;
    } catch (err: any) {
      showAlert('Error exportando PDF', err.message || 'No se pudo generar el PDF.');
      return false;
    }
  },

  /** Exporta un reporte tabular en formato Excel real (.xlsx) seguro contra Formula Injection */
  exportReportXlsx: async (
    filename: string,
    sheetName: string,
    columns: Array<{ key: string; label: string }>,
    rows: Array<Record<string, any>>
  ): Promise<boolean> => {
    if (!rows || rows.length === 0) {
      showAlert('Sin datos', 'No hay registros que coincidan con los filtros para exportar.');
      return false;
    }

    try {
      const headerRow: Row = columns.map((col) => ({
        value: String(sanitizeSpreadsheetCell(col.label)),
        fontWeight: 'bold' as const,
      }));

      const dataRows: Row[] = rows.map((row) =>
        columns.map((col) => {
          const sanitized = sanitizeSpreadsheetCell(row[col.key] ?? '');
          if (typeof sanitized === 'number') {
            return { type: Number, value: sanitized };
          }
          return { type: String, value: sanitized };
        })
      );

      const safeSheetName = sheetName.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Reporte';
      const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;

      const writer = writeXlsxFile([headerRow, ...dataRows], {
        sheet: safeSheetName,
      });

      if (Platform.OS === 'web') {
        const blob = await writer.toBlob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = safeName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        showAlert('Excel Descargado', `Se descargó el archivo ${safeName}.`);
        return true;
      }

      const arrayBuffer = await writer.toArrayBuffer();
      const base64 = arrayBufferToBase64(arrayBuffer);
      await shareBase64File(
        safeName,
        base64,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'org.openxmlformats.spreadsheetml.sheet',
        `Exportar ${safeName}`
      );
      return true;
    } catch (err: any) {
      showAlert('Error exportando Excel', err.message || 'No se pudo generar el archivo .xlsx.');
      return false;
    }
  },
};
