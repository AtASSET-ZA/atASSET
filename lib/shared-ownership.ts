import type {Audience} from './register-paperwork';
import {assetHasEngine} from './asset-engine';

export type OwnershipField = 'registeredOwner' | 'engineNumber';
export type Ownership = {registeredOwner:string; engineNumber?:string};

export function assetOwnership(asset: Parameters<typeof assetHasEngine>[0]): Ownership {
  const specs=asset.specsJson ?? {};
  return {
    registeredOwner:String(specs.registeredOwner ?? specs.registered_owner ?? '').trim(),
    ...(assetHasEngine(asset) && {engineNumber:String(specs.engineNumber ?? specs.engine_number ?? '').trim()}),
  };
}

// Editing one identifier must never grant access to other identity fields.
export function ownershipGrant(audience:Audience, field:OwnershipField, actions:string[]) {
  const grants = audience==='Financier' ? ['assetIdentity']
    : audience==='Licence renewal partner' ? ['licence','assetIdentity']
    : field==='engineNumber' ? []
    : audience==='Insurer' ? ['cover']
    : audience==='Accountant' ? ['accountingDetails','classify'] : [];
  return grants.find(grant=>actions.includes(grant));
}
