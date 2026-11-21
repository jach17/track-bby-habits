/** Puerto: avisa al widget de pantalla de inicio que los datos cambiaron. No-op donde no hay widget. */
export abstract class WidgetSync {
  abstract refresh(): Promise<void>;
}
