import type { PoolClient } from 'pg';
import { savedDetail } from './asset-display-details';
import { assetHasEngine } from './asset-engine';
import { assetFieldRules } from './asset-field-rules';
import { financeQuestionApplies } from './asset-finance-status';
import { setAssetHistoryActor } from './asset-history-schema';
import {
  getAssetRegisterItemById, prepareAssetRegisterRevaluation, updateAssetRegisterItemStatusDetails,
  withAssetInputTransaction,
} from './asset-register-db';
import { siteContextKeys } from './asset-site';
import { insurancePolicyKey } from './insurance-policy-key';
import { readPolicyPremiums } from './insurance-policy-premiums';
import { scheduleMembers } from './insurance-schedule-members';
import { ownerInlineLengths, type OwnerInlineField } from './owner-inline-fields';
import { paperworkFields, validateAnswers, visibleQuestion, type Answers } from './register-paperwork';
import { lockLinkedPaperwork, readPaperwork } from './register-paperwork-db';
import { applyLivePaperwork } from './register-paperwork-live';

const sections = {
  serialNumber: 'asset', engineNumber: 'asset',
  insuranceInsurerName: 'insurance', insurancePolicyNumber: 'insurance',
  financierName: 'finance', financeReferenceNumber: 'finance',
  licenseRegistrationNumber: 'license', registeredOwner: 'license', titleholder: 'license',
} as const satisfies Record<OwnerInlineField, string>;

type Edit = { field: OwnerInlineField; value: string; expected: string };
export class InlineEditError extends Error {
  constructor(message: string, readonly status = 409) { super(message); }
}

export function parseInlineEdit(input: unknown): Edit | null {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 3) return null;
  const { field, value, expected } = input as Partial<Edit>;
  if (typeof field !== 'string' || !Object.hasOwn(ownerInlineLengths, field) ||
      typeof value !== 'string' || typeof expected !== 'string' || expected.length > 2000 ||
      /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return null;
  const text = field === 'licenseRegistrationNumber' ? value.trim().replace(/\s+/g, ' ').toUpperCase() : value.trim();
  if (!savedDetail(text) || text.length > ownerInlineLengths[field]) return null;
  return { field, value: text, expected: expected.trim() };
}

export function checkOriginal(current: unknown, edit: Edit) {
  const value = String(current ?? '').trim();
  if (value !== edit.expected && !(edit.expected === '' && !savedDetail(value))) {
    throw new InlineEditError('This value has changed. Refresh the register and review it before editing.');
  }
  return value !== edit.value;
}

async function checkPolicy(db: PoolClient, owner: string, id: string, current: Answers, next: Answers) {
  if (current.listing === 'Under a group' || current.scheduleEntryId || (await scheduleMembers(db, owner, id)).entryId) {
    throw new InlineEditError('Open Update asset to edit this shared insurance schedule.');
  }
  const before = insurancePolicyKey(current);
  const after = insurancePolicyKey(next);
  if (before !== after && (await readPolicyPremiums(db, owner, [before, after].filter(Boolean))).size) {
    throw new InlineEditError('Open Update asset to review the premium linked to this policy.');
  }
}

async function checkFacility(db: PoolClient, owner: string, id: string) {
  // An active agreement can predate the per-asset group flag.
  const linked = await db.query(`SELECT 1 FROM asset_finance_agreement_assets m
    JOIN asset_finance_agreements a ON a.owner_user_id=m.owner_user_id AND a.id=m.finance_agreement_id
    WHERE m.owner_user_id=$1 AND m.asset_register_item_id=$2 AND m.link_role<>'collateral_only'
      AND a.agreement_status='active' LIMIT 1`, [owner, id]);
  if (linked.rowCount) throw new InlineEditError('Open Update asset to edit this linked finance agreement.');
}

/** Call only after authorising the field and locking linked paperwork and the asset. */
export async function savePaperworkField(db: PoolClient, owner: string, actorId: string, id: string,
    section: 'insurance' | 'finance' | 'license', edit: Edit) {
  const { field, value } = edit;
  if (section === 'finance') await checkFacility(db, owner, id);
  const { answers } = await readPaperwork(owner, id, section, db);
  const question = paperworkFields[section].flat().find(item => item.key === field);
  if (!question || !visibleQuestion(question, answers, true) ||
      (field === 'titleholder' && answers.titleholderSameAsOwner === 'Yes') ||
      (section === 'finance' && (answers.sharedFacility === 'Yes' ||
        !financeQuestionApplies(field, answers.financeStatus, false)))) {
    throw new InlineEditError('Open Update asset to review this field and its linked details.');
  }
  if (!checkOriginal(answers[field], edit)) return;
  const next = { ...answers, ...validateAnswers(section, { [field]: value }) };
  if (section === 'insurance') await checkPolicy(db, owner, id, answers, next);

  // Applying only this delta avoids full-form resets of hidden answers and recalculated figures.
  await applyLivePaperwork(db, owner, id, section, answers, next);
  for (const key of [...siteContextKeys, 'coverProfile', 'groupLimit', 'policyPremium', 'policyPremiumPeriod']) {
    delete next[key];
  }
  await db.query(`INSERT INTO asset_paperwork_revisions (owner_id, asset_id, section, answers, actor_id)
    VALUES ($1, $2, $3, $4, $5)`, [owner, id, section, JSON.stringify(next), actorId]);
}

export async function saveInlineEdit(owner: string, actor: { id: string; name: string }, id: string, edit: Edit) {
  await prepareAssetRegisterRevaluation();
  return withAssetInputTransaction(async db => {
    const { field, value } = edit;
    const section = sections[field];
    // Match the lock order of the full editor. Recheck scope, applicability and the original
    // value under the same locks as the write, including when the displayed data is stale.
    await lockLinkedPaperwork(db, owner, section);
    const row = await db.query(`SELECT id FROM asset_register_items
      WHERE user_id=$1 AND id=$2 AND lifecycle_state='active' FOR UPDATE`, [owner, id]);
    if (!row.rowCount) throw new InlineEditError('Asset unavailable.', 404);
    await setAssetHistoryActor(db, actor.id, actor.name || actor.id, 'Asset register');
    if (section === 'asset') {
      const item = await getAssetRegisterItemById(owner, id, db);
      if (!item) throw new InlineEditError('Asset unavailable.', 404);
      if (field === 'serialNumber') {
        if (!assetFieldRules(item.kind, item.specsJson).serial) throw new InlineEditError('Serial number unavailable.');
        if (!checkOriginal(item.serialNumber, edit)) return item;
        await db.query('UPDATE asset_register_items SET serial_number=$3, updated_at=now() WHERE user_id=$1 AND id=$2',
          [owner, id, value]);
      } else {
        if (!assetHasEngine(item)) throw new InlineEditError('Engine number unavailable.');
        if (!checkOriginal(item.specsJson.engineNumber ?? item.specsJson.engine_number, edit)) return item;
        return updateAssetRegisterItemStatusDetails(owner, {
          assetId: id, specsJson: { engineNumber: value, engine_number: value },
        }, db);
      }
    } else {
      await savePaperworkField(db, owner, actor.id, id, section, edit);
    }
    const saved = await getAssetRegisterItemById(owner, id, db);
    if (!saved) throw new InlineEditError('Asset unavailable.', 404);
    return saved;
  });
}
