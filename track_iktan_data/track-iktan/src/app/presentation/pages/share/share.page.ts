import { Component, inject, OnInit } from '@angular/core';
import { Share } from '@capacitor/share';
import { AlertController, ToastController } from '@ionic/angular/lazy';

import { SpaceMember } from '../../../domain/models/space.model';
import { SpaceStore } from '../../state/space.store';

/** Compartir los datos con otra cuenta (código de invitación) y gestionar a los miembros. */
@Component({
  selector: 'app-share',
  templateUrl: 'share.page.html',
  styleUrls: ['share.page.scss'],
  standalone: false,
})
export class SharePage implements OnInit {
  readonly store = inject(SpaceStore);
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);

  code = '';

  ngOnInit(): void {
    void this.store.load();
  }

  expiresLabel(d: Date): string {
    return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
  }

  async shareCode(): Promise<void> {
    const invite = this.store.invite();
    if (!invite) return;
    const text = `Únete a mis registros de Track Iktan con el código ${invite.code} (válido 24 h): ábrela y ve a Compartir → Unirme con un código.`;
    try {
      await Share.share({ title: 'Código de Track Iktan', text, dialogTitle: 'Enviar código' });
    } catch {
      // El usuario cerró el diálogo: no es un error.
    }
  }

  async confirmJoin(): Promise<void> {
    const ok = await this.confirm(
      'Unirme a otro espacio',
      'Verás y editarás los datos de esa cuenta en lugar de los tuyos. Tus datos actuales quedan guardados y los recuperas si sales del espacio compartido.',
      'Unirme',
    );
    if (ok && (await this.store.join(this.code))) {
      this.code = '';
      await this.toast('Listo: ahora compartes los datos.');
    }
  }

  async confirmLeave(): Promise<void> {
    const ok = await this.confirm(
      'Salir del espacio compartido',
      'Dejarás de ver los datos compartidos y volverás a tus datos personales. Los demás miembros conservan los datos compartidos.',
      'Salir',
    );
    if (ok && (await this.store.leave())) await this.toast('Volviste a tus datos personales.');
  }

  async confirmRemove(member: SpaceMember): Promise<void> {
    const ok = await this.confirm(
      'Quitar miembro',
      `${member.email} dejará de ver y editar estos datos y volverá a sus datos personales.`,
      'Quitar',
    );
    if (ok && (await this.store.removeMember(member.userId))) await this.toast(`${member.email} ya no comparte tus datos.`);
  }

  private async confirm(header: string, message: string, action: string): Promise<boolean> {
    const alert = await this.alerts.create({
      header,
      message,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: action, role: 'confirm' },
      ],
    });
    await alert.present();
    return (await alert.onDidDismiss()).role === 'confirm';
  }

  private async toast(message: string): Promise<void> {
    const t = await this.toasts.create({ message, duration: 2500, position: 'bottom' });
    await t.present();
  }
}
