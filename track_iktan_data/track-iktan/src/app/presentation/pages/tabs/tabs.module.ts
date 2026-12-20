import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';

import { ActivityCardComponent } from '../../components/activity-card/activity-card.component';
import { ReminderItemComponent } from '../../components/reminder-item/reminder-item.component';
import { HistoryItemComponent } from '../../components/history-item/history-item.component';
import { CategoriesPage } from '../categories/categories.page';
import { EditCategoryComponent } from '../categories/edit-category.component';
import { NewActivityComponent } from '../categories/new-activity.component';
import { HistoryPage } from '../history/history.page';
import { PastActivityComponent } from '../history/past-activity.component';
import { ReminderFormComponent } from '../reminders/reminder-form.component';
import { RemindersPage } from '../reminders/reminders.page';
import { SharePage } from '../share/share.page';
import { TodayPage } from '../today/today.page';
import { TabsPage } from './tabs.page';

@NgModule({
  imports: [
    FormsModule,
    IonicModule,
    RouterModule.forChild([
      {
        path: '',
        component: TabsPage,
        children: [
          { path: 'today', component: TodayPage },
          { path: 'history', component: HistoryPage },
          { path: 'reminders', component: RemindersPage },
          { path: 'categories', component: CategoriesPage },
          { path: 'share', component: SharePage },
          { path: '', redirectTo: 'today', pathMatch: 'full' },
        ],
      },
    ]),
  ],
  declarations: [
    TabsPage,
    TodayPage,
    SharePage,
    HistoryPage,
    CategoriesPage,
    RemindersPage,
    ReminderFormComponent,
    ReminderItemComponent,
    NewActivityComponent,
    EditCategoryComponent,
    PastActivityComponent,
    ActivityCardComponent,
    HistoryItemComponent,
  ],
})
export class TabsPageModule {}
