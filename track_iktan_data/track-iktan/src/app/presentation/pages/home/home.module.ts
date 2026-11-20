import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular/lazy';

import { ActivityCardComponent } from '../../components/activity-card/activity-card.component';
import { ElapsedTimerComponent } from '../../components/elapsed-timer/elapsed-timer.component';
import { HistoryItemComponent } from '../../components/history-item/history-item.component';
import { NewActivityComponent } from '../new-activity/new-activity.component';
import { HomePage } from './home.page';

@NgModule({
  imports: [FormsModule, IonicModule, RouterModule.forChild([{ path: '', component: HomePage }])],
  declarations: [
    HomePage,
    NewActivityComponent,
    ActivityCardComponent,
    HistoryItemComponent,
    ElapsedTimerComponent,
  ],
})
export class HomePageModule {}
