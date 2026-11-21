export interface ExportFile {
  filename: string;
  mimeType: string;
  content: string;
}

/** Puerto: entregar un archivo generado al usuario (guardar / compartir / descargar). */
export abstract class FileExporter {
  abstract save(file: ExportFile): Promise<void>;
}
