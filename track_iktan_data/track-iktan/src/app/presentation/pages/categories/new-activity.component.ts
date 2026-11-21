import { Component, inject } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';

import { ACTIVITY_ICONS } from '../../utils/icons';
import { ActivityMode } from '../../../domain/models/activity-type.model';

export interface NewActivityResult {
  name: string;
  mode: ActivityMode;
  icon: string;
  options: string[];
}

/** Modal con el formulario de nueva actividad. Devuelve NewActivityResult al guardar. */
@Component({
  selector: 'app-new-activity',
  templateUrl: 'new-activity.component.html',
  styleUrls: ['new-activity.component.scss'],
  standalone: false,
})
export class NewActivityComponent {
  readonly icons = ACTIVITY_ICONS;

  name = '';
  mode: ActivityMode = 'instant';
  icon = this.icons[0];
  optionsText = '';

  private readonly modal = inject(ModalController);

  get canSave(): boolean {
    return this.name.trim().length > 0;
  }

  cancel(): void {
    void this.modal.dismiss(null, 'cancel');
  }

  save(): void {
    if (!this.canSave) return;
    const result: NewActivityResult = {
      name: this.name,
      mode: this.mode,
      icon: this.icon,
      options: this.optionsText.split(','),
    };
    void this.modal.dismiss(result, 'confirm');
  }
}
