import {loadMeasuredUsage} from './measured-usage';
import {readForecasts} from './usage-forecast-store';
import {forecast} from './usage-forecast';
import {seasonalCountdown} from './average-usage-math';
import type {AssetMaintenanceRecord} from './asset-maintenance';
import {getDb} from './db';

// The reminder stage is decided from confirmed readings before planning data is loaded.
export async function planningEstimate(r:AssetMaintenanceRecord) {
 if(r.status!=='upcoming'||r.triggerType!=='usage'||!['upcoming','due_soon'].includes(r.computedStatus)
    ||(r.usageMetric!=='hours'&&r.usageMetric!=='km'&&r.usageMetric!=='percentage')||r.currentUsage==null||r.dueUsage==null||r.currentUsage>=r.dueUsage)return;
 const settings=(await readForecasts(getDb(),r.userId,[r.assetId])).get(r.assetId);
 if(settings?.maintenance===false)return;
 const rates=await loadMeasuredUsage(getDb(),r.userId,[{id:r.assetId,usageMetric:r.usageMetric}],true);
 const rate=rates.get(r.assetId) ?? (r.usageMetric==='percentage' && settings?.plan?.metric==='percentage' && settings.plan.start
   ? {metric:'percentage',date:settings.plan.start,value:r.currentUsage,days:0,count:1,daily:0,monthly:0,annual:0}:undefined);
 const prediction=rate?.metric===r.usageMetric ? forecast(rate,settings?.plan,r.currentUsage,r.dueUsage,r.calendarLimit?r.dueDate:null) : undefined;
 const date=r.estimatedDueDate || prediction?.date;
 if(!date || (r.calendarLimit && r.dueDate && date>=r.dueDate))return;
 return {date,countdown:seasonalCountdown(r.maintenanceType,date),seasons:r.estimatedDueDate?[]:prediction?.seasons??[]};
}

// Details need only the projected day, never the owner's working schedule.
export async function reminderForecastDate(record:AssetMaintenanceRecord) {
 try {
   return (await planningEstimate(record))?.date;
 } catch {
   console.warn('Maintenance reminder forecast unavailable');
   return undefined;
 }
}
