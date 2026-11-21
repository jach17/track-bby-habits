import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { ExportFile, FileExporter } from '../../domain/services/file-exporter';

/**
 * Nativo: guarda el archivo en caché y abre el menú de compartir (Drive, Archivos, correo…).
 * Web: descarga directa del navegador.
 */
export class CapacitorFileExporter extends FileExporter {
  async save(file: ExportFile): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      const { uri } = await Filesystem.writeFile({
        path: file.filename,
        data: file.content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      try {
        await Share.share({ title: file.filename, url: uri, dialogTitle: 'Exportar historial' });
      } catch (err) {
        // Cerrar el menú de compartir sin elegir nada no es un error.
        if (!String((err as { message?: string })?.message ?? err).toLowerCase().includes('cancel')) throw err;
      }
      return;
    }

    const url = URL.createObjectURL(new Blob([file.content], { type: `${file.mimeType};charset=utf-8` }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
}
