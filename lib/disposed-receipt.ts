import type {AssetRegisterItem} from './asset-register-db';
import type {DisposalSummary} from './disposal-summary';

export type SellerReceipt = DisposalSummary & {
  assetId:string; title:string; serial:string; registerId:string|null; kind?:AssetRegisterItem['kind'];
  originalValue?:number|null; brand?:string; model?:string; year?:number|null;
};

/** Use the event ID for selection. A claimed asset's live ID belongs to the buyer. */
export function receiptReportItem(receipt:SellerReceipt,owner:string):AssetRegisterItem & {disposal:DisposalSummary} {
  const value=receipt.originalValue ?? 0;
  return {
    id:receipt.eventId, userId:owner, registerId:receipt.registerId, disposal:receipt,
    title:receipt.title || 'Transferred asset', serialNumber:receipt.serial || '', kind:receipt.kind || 'other',
    brandName:receipt.brand || '', modelName:receipt.model || '', yearModel:receipt.year ?? null,
    equipmentFamilyLabel:receipt.snapshotType || '', value, selectedValueExVat:value, selectedMethod:'manual',
    note:receipt.note, valuationRunId:null, sectorId:null, equipmentFamilyId:null, equipmentFamilyKey:'',
    equipmentModelId:null, typedModelName:'', normalizedTypedModelName:'', specsJson:{}, depreciationMethodUsed:'',
    lifeWorkedPercent:null, lifeRemainingPercent:null, estimatedHours:null, maxLifetimeHours:null, replacementPriceExVat:null,
    drive:'', tractorType:'', cab:'', powerKw:null, hours:null, condition:'', aim4priceValueExVat:receipt.idealValueExVat ?? null,
    marketMidExVat:null, isFinanced:false, isInsured:false, insuredValueExVat:null, isLicensed:false, licenseRegistrationNumber:'',
    financeNote:'', sellerPhone:'', marketplaceNotes:'', marketplaceStatus:'', marketplacePriceExVat:null,
    marketplaceSellerName:'', marketplaceSellerCompany:'', marketplaceSellerEmail:'', marketplaceProvince:'', marketplaceArea:'',
    photos:[], documents:[], publicAssetCode:'', plateLabel:'', qrStatus:'transferred', lastScannedAtIso:null,
    lastKnownLat:null, lastKnownLng:null, lastKnownLocationText:'', fuelPercent:null, createdAtIso:receipt.day, updatedAtIso:receipt.day,
  };
}
