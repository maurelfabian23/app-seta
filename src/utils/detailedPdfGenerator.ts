// src/utils/detailedPdfGenerator.ts
import { DetailedAuditReportData } from '../services/reportService';
import { showAlert } from './alert';
import { exportHtmlToPdf } from './fileExport';
import { escapeHtml } from './htmlSanitizer';

/**
 * Traduce el tipo de tributo al nombre institucional oficial
 */
function getTaxTypeName(taxType: string): string {
  switch (taxType) {
    case 'tfr':
      return 'Timbres Fiscales del Estado Aragua (TFR)';
    case 'mining':
      return 'Aprovechamiento de Minerales No Metálicos';
    case 'withholding_1x1000':
      return 'Retención de Timbre 1x1000 en Contratos Públicos';
    case 'fine':
      return 'Multa / Sanción por Infracción Tributaria';
    default:
      return taxType ? taxType.toUpperCase() : 'Tributo Estadal';
  }
}

/**
 * Formatea el método de pago
 */
function getPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'pago_movil':
      return 'Pago Móvil Interbancario';
    case 'transferencia':
      return 'Transferencia Bancaria Directa';
    case 'pos':
    case 'tarjeta':
      return 'Tarjeta de Débito / POS';
    default:
      return method ? method.toUpperCase() : 'Bancario';
  }
}

/**
 * Formatea el estado de la declaración y el pago
 */
function getStatusBadge(status: string): { label: string; color: string; bg: string; border: string } {
  switch (status) {
    case 'paid':
    case 'approved':
      return {
        label: '✓ APROBADO / CONCILIADO',
        color: '#166534',
        bg: '#dcfce7',
        border: '#86efac',
      };
    case 'rejected':
      return {
        label: '✕ RECHAZADO',
        color: '#991b1b',
        bg: '#fee2e2',
        border: '#fca5a5',
      };
    case 'expired':
      return {
        label: 'VENCIDO',
        color: '#854d0e',
        bg: '#fef9c3',
        border: '#fde047',
      };
    default:
      return {
        label: 'EN REVISIÓN / POR CONCILIAR',
        color: '#9a3412',
        bg: '#ffedd5',
        border: '#fdba74',
      };
  }
}

/**
 * Genera el documento HTML5 vectorial para impresión en PDF
 */
function buildHtmlDocument(data: DetailedAuditReportData): string {
  const { profile, declarations, totals, bcvRate, reportSerial, generatedAt } = data;

  const taxpayerName = escapeHtml(
    profile?.razon_social || profile?.full_name || profile?.name || 'Contribuyente'
  );
  const taxpayerDoc = escapeHtml(
    profile?.doc_type && profile?.doc_number
      ? `${profile.doc_type}-${profile.doc_number}`
      : 'No registrado'
  );
  const taxpayerEmail = escapeHtml(profile?.email || 'No registrado');
  const taxpayerPhone = escapeHtml(profile?.phone_number || 'No registrado');
  const taxpayerAddress = escapeHtml(
    profile?.direccion_fiscal
      ? `${profile.municipio ? profile.municipio + ', ' : ''}${profile.direccion_fiscal}`
      : 'No registrada'
  );
  const isSolvente = profile?.tax_status === 'solvente';
  const safeSerial = escapeHtml(reportSerial);
  const safeGeneratedAt = escapeHtml(generatedAt);

  // Generar fichas detalladas por cada declaración
  const declarationCardsHtml = declarations
    .map((decl, index) => {
      const planNumber = escapeHtml(`PLA-${decl.id.substring(0, 8).toUpperCase()}`);
      const declDate = escapeHtml(new Date(decl.created_at).toLocaleString('es-VE'));
      const dueDate = escapeHtml(
        decl.due_date ? new Date(decl.due_date).toLocaleDateString('es-VE') : 'A la vista / Al cobro'
      );
      const declStatus = getStatusBadge(decl.status);

      // Bloque de pagos asociados
      let paymentsContentHtml = '';

      if (!decl.payments || decl.payments.length === 0) {
        paymentsContentHtml = `
          <div style="background-color: #fffbeb; border: 1px solid #fef3c7; border-radius: 6px; padding: 8px 10px; margin-top: 8px;">
            <div style="font-size: 10px; font-weight: bold; color: #b45309;">SIN COMPROBANTE DE PAGO ASOCIADO</div>
            <div style="font-size: 9px; color: #92400e; margin-top: 2px;">Esta declaración fue emitida pero no registra transferencia o pago móvil adjunto aún.</div>
          </div>
        `;
      } else {
        paymentsContentHtml = decl.payments
          .map((pay) => {
            const payStatus = getStatusBadge(pay.status);
            const payDate = escapeHtml(new Date(pay.created_at || pay.payment_date).toLocaleString('es-VE'));
            const reviewedDate = escapeHtml(
              pay.reviewed_at ? new Date(pay.reviewed_at).toLocaleString('es-VE') : 'Pendiente de auditoría'
            );
            const isOffline = pay.reference_number.startsWith('OFF-') || pay.reference_number.includes('TEST');

            return `
              <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-top: 8px;">
                <table style="width: 100%; border-collapse: collapse;">
                  <tr>
                    <td style="width: 50%; vertical-align: top;">
                      <div style="font-size: 9px; color: #64748b; font-weight: bold; text-transform: uppercase;">MÉTODO Y REFERENCIA BANCARIA</div>
                      <div style="font-size: 11px; font-weight: 800; color: #071738; margin-top: 1px;">
                        ${escapeHtml(getPaymentMethodLabel(pay.payment_method))}
                      </div>
                      <div style="font-size: 10px; font-family: monospace; font-weight: bold; color: #0b224e; margin-top: 2px;">
                        N° Ref: <span style="background-color: #e2e8f0; padding: 1px 4px; border-radius: 4px;">${escapeHtml(pay.reference_number)}</span>
                        ${isOffline ? '<span style="background-color: #fef3c7; color: #b45309; padding: 1px 4px; border-radius: 4px; margin-left: 4px; font-size: 8px;">COLA OFFLINE</span>' : ''}
                      </div>
                      <div style="font-size: 9px; color: #64748b; margin-top: 2px;">
                        Banco Origen: <strong>${escapeHtml(pay.bank_code || '0102')}</strong> • Monto Reportado: <strong>Bs. ${Number(pay.amount).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</strong>
                      </div>
                    </td>
                    <td style="width: 50%; vertical-align: top; text-align: right;">
                      <div style="font-size: 9px; color: #64748b; font-weight: bold; text-transform: uppercase;">ESTADO DEL PAGO</div>
                      <div style="margin-top: 2px;">
                        <span style="background-color: ${payStatus.bg}; color: ${payStatus.color}; border: 1px solid ${payStatus.border}; font-size: 9px; font-weight: 800; padding: 2px 8px; border-radius: 9999px; display: inline-block;">
                          ${payStatus.label}
                        </span>
                      </div>
                      <div style="font-size: 9px; color: #64748b; margin-top: 4px;">
                        Reportado: ${payDate}
                      </div>
                      <div style="font-size: 8px; color: #64748b;">
                        Revisión SETA: ${reviewedDate}
                      </div>
                    </td>
                  </tr>
                </table>
              </div>
            `;
          })
          .join('');
      }

      return `
        <div style="page-break-inside: avoid; border: 1px solid #cbd5e1; border-radius: 8px; background-color: #ffffff; padding: 10px 12px; margin-bottom: 12px; box-shadow: 0 1px 2px rgba(0,0,0,0.03);">
          <!-- Encabezado de la Ficha -->
          <table style="width: 100%; border-collapse: collapse; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px; margin-bottom: 6px;">
            <tr>
              <td style="width: 65%;">
                <div style="display: flex; align-items: center; gap: 6px;">
                  <span style="font-size: 11px; font-family: monospace; font-weight: 900; color: #071738; background-color: #f1f5f9; padding: 2px 6px; border-radius: 4px;">
                    #${index + 1} • ${planNumber}
                  </span>
                  <span style="font-size: 10px; font-weight: 800; color: #0b224e; text-transform: uppercase; margin-left: 6px;">
                    ${escapeHtml(getTaxTypeName(decl.tax_type))}
                  </span>
                </div>
                <div style="font-size: 11px; font-weight: bold; color: #1e293b; margin-top: 4px;">
                  ${escapeHtml(decl.concept)}
                </div>
              </td>
              <td style="width: 35%; text-align: right; vertical-align: top;">
                <span style="background-color: ${declStatus.bg}; color: ${declStatus.color}; border: 1px solid ${declStatus.border}; font-size: 9px; font-weight: 800; padding: 2px 8px; border-radius: 9999px;">
                  ${declStatus.label}
                </span>
                <div style="font-size: 13px; font-family: monospace; font-weight: 900; color: #071738; margin-top: 4px;">
                  Bs. ${Number(decl.amount).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </td>
            </tr>
          </table>

          <!-- Metadatos de Liquidación -->
          <table style="width: 100%; border-collapse: collapse; font-size: 9px; color: #475569; margin-bottom: 4px;">
            <tr>
              <td style="width: 25%;">Fecha Emisión: <strong>${declDate}</strong></td>
              <td style="width: 25%;">Vencimiento: <strong>${dueDate}</strong></td>
              <td style="width: 25%;">Tasa BCV Aplicada: <strong>Bs. ${bcvRate.toFixed(4)}</strong></td>
              <td style="width: 25%; text-align: right;">Base: <strong>Bs. ${Number(decl.amount).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</strong> • Mora: <strong>0,00</strong></td>
            </tr>
          </table>

          <!-- Sección de Pagos Asociados -->
          ${paymentsContentHtml}
        </div>
      `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <title>Estado de Cuenta Tributario y Detalle de Pagos - SETA</title>
      <style>
        @page {
          size: letter portrait;
          margin: 14mm 12mm 14mm 12mm;
        }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          color: #0f172a;
          margin: 0;
          padding: 0;
          font-size: 11px;
          line-height: 1.4;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        * {
          box-sizing: border-box;
        }
      </style>
    </head>
    <body>
      <!-- Franja Tricolor Institucional del Estado Aragua -->
      <div style="height: 5px; width: 100%; display: flex; margin-bottom: 12px;">
        <div style="flex: 1; background-color: #f59e0b;"></div>
        <div style="flex: 1; background-color: #c2182b;"></div>
        <div style="flex: 1; background-color: #0b224e;"></div>
      </div>

      <!-- Membrete Oficial -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 14px;">
        <tr>
          <td style="width: 65%; vertical-align: top;">
            <div style="font-size: 10px; font-weight: 700; color: #c2182b;">
              Gobierno Bolivariano del Estado Aragua
            </div>
            <div style="font-size: 17px; font-weight: 700; color: #071738; margin-top: 2px;">
              Servicio Tributario de Aragua (SETA)
            </div>
            <div style="font-size: 10px; color: #64748b; font-weight: 600;">
              Dirección General de Recaudación • Registro Único Tributario (RITEA)
            </div>
          </td>
          <td style="width: 35%; text-align: right; vertical-align: top;">
            <div style="border: 1px solid #cbd5e1; background-color: #f8fafc; padding: 6px 10px; border-radius: 6px; display: inline-block; text-align: right;">
              <div style="font-size: 8px; color: #64748b; font-weight: bold; letter-spacing: 0.5px;">SERIAL ÚNICO DE AUDITORÍA</div>
              <div style="font-size: 11px; font-family: monospace; font-weight: 900; color: #071738;">${safeSerial}</div>
              <div style="font-size: 8px; color: #64748b; margin-top: 1px;">Emisión: ${safeGeneratedAt}</div>
            </div>
          </td>
        </tr>
      </table>

      <!-- Barra de Título Formal -->
      <div style="background-color: #071738; color: #ffffff; padding: 8px 12px; border-radius: 6px; font-size: 12px; font-weight: 700; text-align: center; margin-bottom: 12px;">
        Estado de Cuenta Tributario y Expediente Detallado de Pagos
      </div>

      <!-- Ficha de Identificación del Contribuyente (RITEA) -->
      <table style="width: 100%; border-collapse: collapse; background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; margin-bottom: 14px;">
        <tr>
          <td style="padding: 8px 12px; width: 50%; vertical-align: top; border-right: 1px solid #e2e8f0;">
            <div style="font-size: 9px; color: #64748b; font-weight: 600;">Razón social o nombre completo</div>
            <div style="font-size: 12px; font-weight: 800; color: #071738; margin-top: 1px;">${taxpayerName}</div>
            
            <div style="display: flex; gap: 15px; margin-top: 6px;">
              <div>
                <div style="font-size: 8px; color: #64748b; font-weight: bold; text-transform: uppercase;">C.I. / RIF</div>
                <div style="font-size: 11px; font-weight: 700; color: #0b224e; font-family: monospace;">${taxpayerDoc}</div>
              </div>
              <div style="margin-left: 15px;">
                <div style="font-size: 8px; color: #64748b; font-weight: bold; text-transform: uppercase;">Teléfono</div>
                <div style="font-size: 10px; color: #334155;">${taxpayerPhone}</div>
              </div>
            </div>
          </td>
          <td style="padding: 8px 12px; width: 50%; vertical-align: top;">
            <div style="font-size: 8px; color: #64748b; font-weight: bold; text-transform: uppercase;">Dirección Fiscal Registrada</div>
            <div style="font-size: 10px; color: #334155; margin-top: 1px;">${taxpayerAddress}</div>

            <div style="margin-top: 6px; display: flex; justify-content: space-between; align-items: center;">
              <div>
                <div style="font-size: 8px; color: #64748b; font-weight: bold; text-transform: uppercase;">Correo de Notificación</div>
                <div style="font-size: 10px; color: #334155;">${taxpayerEmail}</div>
              </div>
              <div>
                <span style="background-color: ${isSolvente ? '#dcfce7' : '#fee2e2'}; color: ${isSolvente ? '#166534' : '#991b1b'}; border: 1px solid ${isSolvente ? '#86efac' : '#fca5a5'}; font-size: 9px; font-weight: 900; padding: 3px 8px; border-radius: 9999px;">
                  ${isSolvente ? 'SOLVENTE' : 'DEUDOR'}
                </span>
              </div>
            </div>
          </td>
        </tr>
      </table>

      <!-- Título de Sección -->
      <div style="font-size: 10px; font-weight: 800; color: #071738; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">
        Relación Detallada de Autoliquidaciones y Pagos Bancarios (${declarations.length} Registros)
      </div>

      <!-- Bloque Detallado de Fichas -->
      <div style="margin-bottom: 16px;">
        ${declarationCardsHtml}
      </div>

      <!-- Cuadro de Conciliación y Resumen Financiero -->
      <div style="page-break-inside: avoid; margin-bottom: 20px;">
        <div style="font-size: 10px; font-weight: 800; color: #071738; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
          Cuadro de Conciliación y Liquidación Consolidada
        </div>

        <table style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden;">
          <tr style="background-color: #f1f5f9; border-bottom: 1px solid #cbd5e1;">
            <td style="padding: 6px 12px; font-size: 10px; color: #475569; width: 60%;">Total Tributos Declarados:</td>
            <td style="padding: 6px 12px; font-size: 11px; font-family: monospace; font-weight: bold; text-align: right; color: #071738;">
              Bs. ${totals.totalDeclarado.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 6px 12px; font-size: 10px; color: #166534; font-weight: bold;">( - ) Total Conciliado y Aprobado por el SETA:</td>
            <td style="padding: 6px 12px; font-size: 11px; font-family: monospace; font-weight: 800; text-align: right; color: #166534;">
              Bs. ${totals.totalConciliadoAprobado.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 6px 12px; font-size: 10px; color: #9a3412;">( ? ) Monto en Proceso de Verificación / Revisión:</td>
            <td style="padding: 6px 12px; font-size: 11px; font-family: monospace; font-weight: bold; text-align: right; color: #9a3412;">
              Bs. ${totals.totalEnRevision.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </td>
          </tr>
          ${
            totals.totalRechazado > 0
              ? `
              <tr style="border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 6px 12px; font-size: 10px; color: #991b1b;">( ✕ ) Pagos Rechazados por Inconsistencias:</td>
                <td style="padding: 6px 12px; font-size: 11px; font-family: monospace; font-weight: bold; text-align: right; color: #991b1b;">
                  Bs. ${totals.totalRechazado.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
              </tr>
            `
              : ''
          }
          <tr style="background-color: #fef2f2; border-top: 2px solid #cbd5e1;">
            <td style="padding: 8px 12px; font-size: 11px; font-weight: 900; color: #991b1b; text-transform: uppercase;">
              Saldo Deudor Pendiente por Liquidar:
            </td>
            <td style="padding: 8px 12px; font-size: 13px; font-family: monospace; font-weight: 900; text-align: right; color: #991b1b;">
              Bs. ${totals.saldoPendiente.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </td>
          </tr>
        </table>
      </div>

      <!-- Pie de Página Legal y Sello Institucional -->
      <div style="page-break-inside: avoid; border-top: 1px dashed #cbd5e1; padding-top: 10px; display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 8px; color: #64748b; line-height: 1.35; width: 75%;">
          <div><strong>Servicio Tributario del Estado Bolivariano de Aragua (SETA)</strong> • RIF: G-20000146-0</div>
          <div>Edificio Sede SETA, Maracay, Estado Aragua • Dirección de Fiscalización y Liquidación</div>
          <div>Documento electrónico informativo emitido desde la plataforma oficial SETA Aragua. La validez oficial de cada pago se verifica mediante su serial de comprobante conciliado y QR fiscal en línea.</div>
          <div>Referencia de emisión local: <em>${safeSerial}</em></div>
        </div>
        <div style="border: 2px solid #071738; padding: 4px 8px; border-radius: 4px; text-align: center; width: 22%;">
          <div style="font-size: 7px; font-weight: 900; color: #071738; letter-spacing: 0.5px;">CONSTANCIA OFICIAL</div>
          <div style="font-size: 7px; color: #c2182b; font-weight: bold;">SELLO DIGITAL SETA</div>
          <div style="font-size: 6px; color: #64748b; font-family: monospace;">${escapeHtml(reportSerial.substring(9))}</div>
        </div>
      </div>
    </body>
    </html>
  `;
}

export const detailedPdfGenerator = {
  /**
   * Genera el PDF vectorial formal y lo comparte o descarga según la plataforma
   */
  exportDetailedAuditReportPdf: async (data: DetailedAuditReportData): Promise<boolean> => {
    if (!data.declarations || data.declarations.length === 0) {
      showAlert(
        'Sin Registros',
        'No posees autoliquidaciones ni declaraciones registradas para generar el detalle de pagos.'
      );
      return false;
    }

    try {
      const html = buildHtmlDocument(data);
      const safeSerial = data.reportSerial || `SETA_${Date.now()}`;
      await exportHtmlToPdf(
        html,
        `estado_cuenta_${safeSerial}.pdf`,
        'Exportar detalle de pagos SETA (PDF)'
      );
      return true;
    } catch (err: any) {
      console.error('Error generando PDF vectorial:', err);
      showAlert(
        'Error al exportar PDF',
        err.message || 'Ocurrió un error al procesar el documento. Intenta nuevamente.'
      );
      return false;
    }
  },
};
