// src/utils/validationSchemas.ts
import { z } from 'zod';
import { parseDDMMYYYYToISO } from './inputSanitizers';

const SAFE_TEXT_REGEX = /^[a-zA-Z0-9áéíóúÁÉÍÓÚüÜñÑ\s.,#\-\/&()°%×³:]+$/;
const LETTERS_ONLY_REGEX = /^[a-zA-ZáéíóúÁÉÍÓÚüÜñÑ\s]+$/;

export const NATURAL_DOC_TYPES = ['V', 'E', 'P'] as const;
export const JURIDICO_DOC_TYPES = ['J', 'G', 'C'] as const;
export const DOC_TYPES = ['V', 'E', 'P', 'J', 'G', 'C'] as const;
export const PHONE_AREA_CODES = ['0412', '0414', '0424', '0416', '0426', '0243', '0244', '0212'] as const;
export const PAYMENT_METHODS = ['pago_movil', 'transferencia', 'efectivo', 'pos', 'credito_fiscal'] as const;

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_FILE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];
export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];

export function getFirstZodError(error: z.ZodError, fallback = 'Verifica los datos ingresados.'): string {
  return error.issues[0]?.message || fallback;
}

export function validateReceiptFile(asset: {
  uri: string;
  fileSize?: number | null;
  mimeType?: string | null;
  fileName?: string | null;
}): { valid: boolean; error?: string } {
  if (!asset || !asset.uri) {
    return { valid: false, error: 'No se seleccionó ningún archivo válido.' };
  }
  if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_RECEIPT_BYTES) {
    const mb = (asset.fileSize / (1024 * 1024)).toFixed(2);
    return { valid: false, error: `El archivo pesa ${mb} MB y supera el límite máximo permitido de 5 MB.` };
  }
  if (asset.mimeType) {
    const normalized = asset.mimeType.toLowerCase();
    if (!ALLOWED_MIME_TYPES.includes(normalized)) {
      return { valid: false, error: `Formato no permitido (${asset.mimeType}). Solo JPG, PNG, WEBP o PDF.` };
    }
  } else {
    const source = (asset.fileName || asset.uri).toLowerCase();
    if (!source.startsWith('data:image/') && !source.startsWith('blob:')) {
      const extMatch = source.split('?')[0].match(/\.([a-z0-9]+)$/);
      if (extMatch && !ALLOWED_FILE_EXTENSIONS.includes(extMatch[1])) {
        return { valid: false, error: `Extensión no permitida (.${extMatch[1]}). Usa JPG, PNG, WEBP o PDF.` };
      }
    }
  }
  return { valid: true };
}

export const uniqueCodeSchema = z
  .string({ message: 'El código único es obligatorio.' })
  .trim()
  .regex(/^[A-Z0-9\-_]{3,24}$/, 'El código único solo permite letras mayúsculas, números, guión (-) y guión bajo (_) (3 a 24 caracteres).');

export const strongPasswordSchema = z
  .string({ message: 'La contraseña es obligatoria.' })
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .max(64, 'La contraseña no puede superar 64 caracteres.')
  .regex(/[A-Z]/, 'La contraseña debe incluir al menos una letra mayúscula.')
  .regex(/[a-z]/, 'La contraseña debe incluir al menos una letra minúscula.')
  .regex(/[0-9]/, 'La contraseña debe incluir al menos un número.');

export const registroAuthSchema = z
  .object({
    doc_type: z.enum(DOC_TYPES, { message: 'Selecciona un tipo de documento válido (V, E, P, J, G o C).' }),
    doc_number: z
      .string({ message: 'El número de cédula o RIF es obligatorio.' })
      .trim()
      .regex(/^\d{6,10}$/, 'El número de documento debe tener entre 6 y 10 dígitos numéricos.'),
    name: z
      .string({ message: 'El nombre o razón social es obligatorio.' })
      .trim()
      .min(3, 'El nombre o razón social debe tener al menos 3 caracteres.')
      .max(120, 'El nombre o razón social no puede superar 120 caracteres.')
      .regex(SAFE_TEXT_REGEX, 'El nombre o razón social contiene caracteres no permitidos.'),
    phone_area_code: z
      .string({ message: 'Selecciona un código de área.' })
      .trim()
      .regex(/^\d{4}$/, 'El código de área debe tener 4 dígitos (ej. 0412).'),
    phone_number: z
      .string({ message: 'El número telefónico es obligatorio.' })
      .trim()
      .regex(/^\d{7}$/, 'El número telefónico debe tener exactamente 7 dígitos después del código de área.'),
    municipio: z.string().trim().min(3, 'Selecciona un municipio válido.'),
    direccion_fiscal: z
      .string({ message: 'El domicilio fiscal es obligatorio.' })
      .trim()
      .min(10, 'El domicilio fiscal debe ser descriptivo (mínimo 10 caracteres).')
      .max(250, 'El domicilio fiscal no puede superar 250 caracteres.')
      .regex(SAFE_TEXT_REGEX, 'El domicilio fiscal contiene caracteres no permitidos.'),
    email: z
      .string({ message: 'El correo electrónico es obligatorio.' })
      .trim()
      .toLowerCase()
      .email('Ingresa un correo electrónico válido.')
      .max(120, 'El correo electrónico es demasiado largo.'),
    password: strongPasswordSchema,
    confirmPassword: z.string({ message: 'Debes confirmar tu contraseña.' }),
    acceptedTerms: z.literal(true, {
      message: 'Debes aceptar los Términos de Servicio y la Política de Tratamiento de Datos del SETA.',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas ingresadas no coinciden.',
    path: ['confirmPassword'],
  });

export const insituTaxpayerSchema = z.object({
  doc_type: z.enum(DOC_TYPES, { message: 'Selecciona un tipo de documento válido (V, E, P, J, G o C).' }),
  doc_number: z.string().trim().regex(/^\d{6,10}$/, 'El documento debe tener entre 6 y 10 dígitos.'),
  full_name: z
    .string()
    .trim()
    .min(3, 'El nombre o razón social debe tener al menos 3 caracteres.')
    .max(120, 'Máximo 120 caracteres.')
    .regex(SAFE_TEXT_REGEX, 'El nombre contiene caracteres no permitidos.'),
  phone_area_code: z.string().trim().regex(/^\d{4}$/, 'Selecciona un código de área válido (4 dígitos).'),
  phone_number: z.string().trim().regex(/^\d{7}$/, 'El teléfono debe tener exactamente 7 dígitos.'),
  municipio: z.string().trim().min(3, 'Selecciona un municipio.'),
  parroquia: z.string().trim().max(80).optional().or(z.literal('')),
  direccion_fiscal: z
    .string()
    .trim()
    .min(10, 'El domicilio fiscal es obligatorio (mínimo 10 caracteres).')
    .max(250, 'Máximo 250 caracteres.')
    .regex(SAFE_TEXT_REGEX, 'El domicilio fiscal contiene caracteres no permitidos.'),
  email: z.string().trim().email('Correo inválido.').optional().or(z.literal('')),
  representante_legal: z.string().trim().max(100).optional().or(z.literal('')),
  cedula_representante: z.string().trim().regex(/^\d{6,10}$/, 'Cédula del representante inválida.').optional().or(z.literal('')),
});

export const collectorRegistrationSchema = z.object({
  doc_type: z.enum(NATURAL_DOC_TYPES, { message: 'Selecciona V, E o P para el recaudador.' }),
  doc_number: z.string().trim().regex(/^\d{6,10}$/, 'La cédula debe tener entre 6 y 10 dígitos.'),
  full_name: z
    .string()
    .trim()
    .min(3, 'El nombre completo debe tener al menos 3 caracteres.')
    .max(120)
    .regex(LETTERS_ONLY_REGEX, 'El nombre solo permite letras y espacios.'),
  phone_area_code: z.string().trim().regex(/^\d{4}$/, 'Código de área inválido.'),
  phone_number: z.string().trim().regex(/^\d{7}$/, 'El teléfono debe tener 7 dígitos.'),
  municipio: z.string().trim().min(3, 'Selecciona un municipio.'),
  direccion_fiscal: z.string().trim().min(10, 'Dirección mínima de 10 caracteres.').max(250).regex(SAFE_TEXT_REGEX),
  email: z.string().trim().toLowerCase().email('Correo electrónico inválido.'),
  password: strongPasswordSchema,
  role: z.enum(['fiscal', 'cobrador']),
  badge_number: z.string().trim().max(20).regex(/^[A-Za-z0-9\-]*$/, 'Placa inválida.').optional().or(z.literal('')),
});

export const riteaProfileSchema = z
  .object({
    doc_type: z.enum(DOC_TYPES),
    doc_number: z.string().trim().regex(/^\d{6,10}$/, 'Número de documento inválido.'),
    razon_social: z.string().trim().min(3, 'Razón social mínima de 3 caracteres.').max(120).regex(SAFE_TEXT_REGEX),
    phone_area_code: z.string().trim().regex(/^\d{4}$/, 'Código de área inválido.'),
    phone_number: z.string().trim().regex(/^\d{7}$/, 'El teléfono debe tener 7 dígitos.'),
    municipio: z.string().trim().min(3, 'Selecciona un municipio válido.'),
    parroquia: z.string().trim().min(3, 'La parroquia debe tener al menos 3 caracteres.').max(80).regex(SAFE_TEXT_REGEX),
    direccion_fiscal: z.string().trim().min(10, 'La dirección fiscal debe tener al menos 10 caracteres.').max(250).regex(SAFE_TEXT_REGEX),
    isJuridico: z.boolean(),
    representante_legal: z.string().trim().optional(),
    cedula_representante: z.string().trim().optional(),
    rif_document_url: z.string().min(1, 'Debes adjuntar la foto o copia de tu RIF / Cédula para verificación KYC.'),
  })
  .superRefine((data, ctx) => {
    if (data.isJuridico) {
      if (!data.representante_legal || data.representante_legal.length < 3 || !LETTERS_ONLY_REGEX.test(data.representante_legal)) {
        ctx.addIssue({ code: 'custom', message: 'El representante legal es obligatorio (mín. 3 letras).', path: ['representante_legal'] });
      }
      if (!data.cedula_representante || !/^\d{6,10}$/.test(data.cedula_representante)) {
        ctx.addIssue({ code: 'custom', message: 'La cédula del representante debe tener 6 a 10 dígitos.', path: ['cedula_representante'] });
      }
    }
  });

export const declarationPaymentSchema = z.object({
  concept: z.string().trim().min(5, 'El concepto debe tener al menos 5 caracteres.').max(200).regex(SAFE_TEXT_REGEX, 'El concepto contiene caracteres no permitidos.'),
  amount: z.number().positive('El monto a pagar debe ser mayor a Bs. 0,00.').max(100000000, 'El monto excede el límite permitido.'),
  payment_method: z.enum(PAYMENT_METHODS),
  bank_code: z.string().trim().regex(/^\d{4}$/, 'El código de banco debe contener exactamente 4 dígitos.'),
  reference_number: z.string().trim().regex(/^\d{6,20}$/, 'La referencia bancaria debe ser numérica (6 a 20 dígitos).'),
  receipt_url: z.string().min(1, 'Debes adjuntar la captura o foto del comprobante bancario (máx. 5 MB).'),
});

export const quotaPaymentSchema = z.object({
  amount: z.number().positive('El monto de la cuota debe ser mayor a 0.').max(100000000),
  bank_code: z.string().trim().regex(/^\d{4}$/, 'Selecciona un banco emisor válido.'),
  reference_number: z.string().trim().regex(/^\d{6,20}$/, 'La referencia bancaria debe tener solo dígitos (6 a 20).'),
});

export const obligationCreateSchema = z
  .object({
    taxpayer_id: z.string().uuid('Selecciona un contribuyente válido.'),
    category: z.string().min(2, 'Selecciona una categoría.'),
    concept: z.string().trim().min(5, 'El concepto debe tener al menos 5 caracteres.').max(200).regex(SAFE_TEXT_REGEX),
    amount: z.number().positive('El monto debe ser mayor a 0.').max(100000000),
    issued_at_display: z.string().trim(),
    due_date_display: z.string().trim(),
    register_payment_now: z.boolean(),
    period: z.string().trim().max(30).optional().or(z.literal('')),
    reference_code: z.string().trim().max(25).optional().or(z.literal('')),
    payment_method: z.enum(PAYMENT_METHODS),
    bank_code: z.string().trim().optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    const issuedISO = parseDDMMYYYYToISO(data.issued_at_display);
    const dueISO = parseDDMMYYYYToISO(data.due_date_display);
    if (!issuedISO) {
      ctx.addIssue({ code: 'custom', message: 'Fecha de emisión inválida (usa DD/MM/AAAA).', path: ['issued_at_display'] });
    }
    if (!dueISO) {
      ctx.addIssue({ code: 'custom', message: 'Fecha de vencimiento inválida (usa DD/MM/AAAA).', path: ['due_date_display'] });
    }
    if (issuedISO && dueISO && dueISO < issuedISO) {
      ctx.addIssue({ code: 'custom', message: 'La fecha de vencimiento no puede ser anterior a la emisión.', path: ['due_date_display'] });
    }
    if (data.register_payment_now) {
      if (data.period && !/^[A-Za-z0-9\-\/\s]+$/.test(data.period)) {
        ctx.addIssue({ code: 'custom', message: 'El período no permite caracteres especiales.', path: ['period'] });
      }
      if ((data.payment_method === 'pago_movil' || data.payment_method === 'transferencia') && !/^\d{6,20}$/.test(data.reference_code || '')) {
        ctx.addIssue({ code: 'custom', message: 'Referencia bancaria obligatoria (6 a 20 dígitos) para pago móvil o transferencia.', path: ['reference_code'] });
      }
    }
  });

export const bcvRateSchema = z.object({
  bcv_rate: z.number().positive('La tasa BCV debe ser mayor a 0.').min(0.01).max(100000),
});

export const catalogItemSchema = z.object({
  code: uniqueCodeSchema,
  name: z.string().trim().min(3, 'El nombre debe tener al menos 3 caracteres.').max(120).regex(SAFE_TEXT_REGEX),
  category: z.enum(['tfr', 'papel_sellado', 'mineria', 'contratos', 'deber_formal', 'multa']),
  calculation_type: z.enum(['fixed', 'percentage', 'formula']),
  rate_value: z.number().min(0, 'El valor no puede ser negativo.').max(100000),
  unit_name: z.string().trim().min(1, 'Etiqueta de unidad obligatoria.').max(20),
  description: z.string().trim().max(250).optional().or(z.literal('')),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(6, 'Ingresa tu contraseña actual.'),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(8, 'Confirma la nueva contraseña.'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Las contraseñas nuevas no coinciden.',
    path: ['confirmPassword'],
  });
