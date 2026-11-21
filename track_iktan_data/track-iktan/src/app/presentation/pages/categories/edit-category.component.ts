import { Component, inject, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';

import { ActivityType } from '../../../domain/models/activity-type.model';
import { OptionEdit } from '../../../domain/usecases/update-activity-type.usecase';
import { ACTIVITY_ICONS } from '../../utils/icons';

export interface EditCategoryResult {
  id: string;
  name: string;
  icon: string;
  options: OptionEdit[];
}

interface OptionRow {
  key: number;
  from?: string;
  value: string;
}

/** Hoja modal para editar nombre, icono y opciones de una categoría. */
@Component({
  selector: 'app-edit-category',
  templateUrl: 'edit-category.component.html',
  styleUrls: ['edit-category.component.scss'],
  standalone: false,
})
export class EditCategoryComponent implements OnInit {
  private readonly modal = inject(ModalController);
  private nextKey = 0;

  @Input({ required: true }) type!: ActivityType;

  name = '';
  icon = '';
  icons: string[] = [];
  rows: OptionRow[] = [];

  ngOnInit(): void {
    this.name = this.type.name;
    this.icon = this.type.icon;
    this.icons = ACTIVITY_ICONS.includes(this.type.icon) ? [...ACTIVITY_ICONS] : [this.type.icon, ...ACTIVITY_ICONS];
    this.rows = this.type.options.map((o) => ({ key: this.nextKey++, from: o, value: o }));
  }

  get modeLabel(): string {
    return this.type.mode === 'span' ? 'Con inicio y fin' : 'Completada';
  }

  get canSave(): boolean {
    return this.name.trim().length > 0;
  }

  addRow(): void {
    this.rows = [...this.rows, { key: this.nextKey++, value: '' }];
  }

  removeRow(key: number): void {
    this.rows = this.rows.filter((r) => r.key !== key);
  }

  cancel(): void {
    void this.modal.dismiss(null, 'cancel');
  }

  save(): void {
    if (!this.canSave) return;
    const result: EditCategoryResult = {
      id: this.type.id,
      name: this.name,
      icon: this.icon,
      options: this.rows.map((r) => ({ from: r.from, to: r.value })),
    };
    void this.modal.dismiss(result, 'confirm');
  }
}
