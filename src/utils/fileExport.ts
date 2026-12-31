// src/utils/fileExport.ts
import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

function sanitizeFileName(raw: string, ext: string): string {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  const base = clean || `seta_${Date.now()}`;
  return base.toLowerCase().endsWith(ext) ? base : `${base}${ext}`;
}

/**
 * Escribe un archivo base64 dentro del directorio cache permitido por Expo Go / Android FileProvider
 * y abre el menú nativo de compartir.
 */
export async function shareBase64File(
  filename: string,
  base64: string,
  mimeType: string,
  uti: string,
  dialogTitle: string
): Promise<string> {
  const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.')) : '';
  const safeName = sanitizeFileName(filename, ext);
  const targetFile = new File(Paths.cache, safeName);
  targetFile.create({ overwrite: true });
  targetFile.write(base64, { encoding: 'base64' });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(targetFile.uri, {
      mimeType,
      UTI: uti,
      dialogTitle,
    });
  }
  return targetFile.uri;
}

/**
 * Genera un PDF vectorial desde HTML y lo guarda en Paths.cache antes de compartirlo,
 * evitando el error "Not allowed to read file under given URL" en Expo Go Android.
 */
export async function exportHtmlToPdf(
  html: string,
  filename: string,
  dialogTitle: string
): Promise<string | null> {
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return null;
  }

  const printed = await Print.printToFileAsync({
    html,
    base64: true,
  });

  if (printed.base64) {
    try {
      return await shareBase64File(
        sanitizeFileName(filename, '.pdf'),
        printed.base64,
        'application/pdf',
        'com.adobe.pdf',
        dialogTitle
      );
    } catch (shareErr) {
      console.warn('Sharing desde cache falló, abriendo impresión nativa:', shareErr);
      await Print.printAsync({ html });
      return printed.uri;
    }
  }

  // Fallback si la plataforma no retornó base64
  await Print.printAsync({ html });
  return printed.uri;
}
