import { Component, inject, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';

import { ActivityType } from '../../../domain/models/activity-type.model';
import { toLocalInputValue } from '../../utils/format';

export interface PastActivityResult {
  typeId: string;
  option: string | null;
  start: Date;
  end: Date | null;
  note?: string;
}

/** Modal para registrar manualmente una actividad de una fecha pasada. */
@Component({
  selector: 'app-past-activity',
  templateUrl: 'past-activity.component.html',
  standalone: false,
})
export class PastActivityComponent implements OnInit {
  private readonly modal = inject(ModalController);

  @Input({ required: true }) types: ActivityType[] = [];

  typeId = '';
  option: string | null = null;
  start = toLocalInputValue(new Date());
  end = toLocalInputValue(new Date());
  note = '';
  readonly max = toLocalInputValue(new Date());

  ngOnInit(): void {
    if (this.types.length > 0) this.typeId = this.types[0].id;
  }

  get selected(): ActivityType | undefined {
    return this.types.find((t) => t.id === this.typeId);
  }

  onTypeChange(): void {
    this.option = null;
  }

  get canSave(): boolean {
    const t = this.selected;
    if (!t || !this.start) return false;
    if (t.options.length > 0 && !this.option) return false;
    if (t.mode === 'span' && !this.end) return false;
    return true;
  }

  cancel(): void {
    void this.modal.dismiss(null, 'cancel');
  }

  save(): void {
    const t = this.selected;
    if (!t || !this.canSave) return;
    const result: PastActivityResult = {
      typeId: t.id,
      option: t.options.length > 0 ? this.option : null,
      start: new Date(this.start),
      end: t.mode === 'span' ? new Date(this.end) : null,
      note: this.note.trim() || undefined,
    };
    void this.modal.dismiss(result, 'confirm');
  }
}
