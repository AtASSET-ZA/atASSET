import type { MaintenanceWorkSnapshot } from './maintenance-catalogue';
import type { PermissionSelection } from './asset-permissions';

// These records double as headers for work forms, service reports and costs.
// Only change fields that are present so a smaller payload stays small.
function redacted<T extends object>(source:T, overrides:Record<string,unknown>):T {
  const output={...source};
  for (const [key,value] of Object.entries(overrides)) {
    if (Object.hasOwn(source,key)) Object.assign(output,{[key]:value});
  }
  return output;
}

export function scopedOperationalFields<T extends object>(source:T, selection?:PermissionSelection):T {
  if (!selection) return source;
  const visible=(key:string)=>selection.view.includes(key);
  return redacted(source,{
    ...(!visible('identity') && {serialNumber:'',registrationNumber:'',licenseRegistrationNumber:'',plateLabel:'',publicAssetCode:''}),
    ...(!visible('values') && {
      value:undefined, assetValue:undefined, selectedMethod:undefined, currentValue:undefined, manual:undefined,
      selectedValueExVat:undefined, replacementPriceExVat:null, replacementPriceUsedExVat:null,
    }),
    ...(!visible('usage') && {
      hours:null, usageMetric:'none', usageReading:null, lastConfirmedUsage:null, usageEstimated:false,
      assetUsageReading:null, currentUsage:null, condition:'', assetCondition:'', meta:'', assetMeta:'',
      usageUpdatedAtIso:null, lifeRemainingPercent:null, lifeWorkedPercent:null,
    }),
    ...(!visible('photos') && {photos:[],photoUrl:'',photoUrls:[],sourcePhotoUrls:[]}),
    ...(!visible('location') && {
      workAreaText:'',gpsCaptureStatus:'',
      latitude:null, longitude:null, locationText:'', sourceLatitude:null, sourceLongitude:null, sourceLocationText:'',
      lastKnownLat:null, lastKnownLng:null, lastKnownLocationText:'',
    }),
    ...(!visible('documents') && {invoiceDocumentId:null,document:null,evidenceFileUrl:'',evidenceFileName:'',fuelSlipDocumentFileUrl:''}),
  });
}

export function scopedMaintenanceRecord<T extends object>(record:T,selection?:PermissionSelection):T {
  const shared=scopedOperationalFields(record,selection);
  if (!selection) return shared;
  const service=record as {maintenanceWork?:MaintenanceWorkSnapshot[]; completedNotes?:string;note?:string};
  if (!selection.view.includes('photos') && Array.isArray(service.maintenanceWork)){
    Object.assign(shared,{maintenanceWork:service.maintenanceWork.map(group=>({
      ...group,items:group.items.map(item=>({...item,photos:undefined})),
    }))});
  }
  if (!selection.view.includes('parts')) {
    const work=(shared as typeof service).maintenanceWork;
    if (Array.isArray(work)) {
      Object.assign(shared,{maintenanceWork:work.map(group=>({
        ...group,items:group.items.map(item=>({...item,parts:undefined})),
      }))});
    }
    // The service form also appends a formatted line for each part to the notes.
    for (const key of ['completedNotes','note'] as const) {
      const notes=service[key];
      if (typeof notes==='string' && notes.includes('— Parts:')) {
        Object.assign(shared,{[key]:notes.split(/\r?\n/).filter(line=>!line.includes('— Parts:')).join('\n')});
      }
    }
  }
  if (selection.view.includes('usage')) return shared;
  return redacted(shared,{
    seasonalBasis:undefined,measuredDueDate:undefined,forecastNote:undefined,usageChanged:undefined,scheduleReviews:undefined,readingWarning:undefined,usageMetric:null, estimatedUsage:null, estimatedDueDate:null, remainingUsage:null, completedUsage:null, dueUsage:null,
  });
}
