import {liabilityOnly} from '../lib/asset-insurance-cover';
import type {Answers} from '../lib/register-paperwork';

// A missing answer can keep paperwork incomplete while the owner saves a draft.
// These hints describe completion, without making partial saves invalid.
export const completionHint = 'Required to complete';

export function paperworkPlaceholder(key: string, answers: Answers = {}): string {
  switch (key) {
    case 'securityAmount':
      return answers.pledged === 'Yes' && answers.securityAmountBasis === 'Amount stated' ? completionHint : 'Optional';
    case 'securityPurposeOther':
      return answers.pledged === 'Yes' && answers.securityPurpose === 'Another loan or facility' ? completionHint : 'Optional';
    case 'liabilityLimit':
      return liabilityOnly(answers) ? completionHint : 'Optional';
    case 'carrying':
      return answers.bookDate || answers.accumulated ? completionHint : 'Optional';
    case 'scheduledAmount':
      // The same input is also available on the standalone asset valuation form.
      return answers.insuranceStatus === 'Insured' ? completionHint : 'Optional';
    case 'insuredValueExVat':
    case 'insuranceInsurerName':
    case 'insurancePolicyNumber':
    case 'licenseRegistrationNumber':
    case 'engineNumber':
    case 'registeredOwner':
    case 'titleholder':
    case 'type':
    case 'acquisitionCost':
    case 'methodOther':
      return completionHint;
    case 'securityHolder': return 'e.g. ABSA + Nedbank';
    case 'assetClass': return 'e.g. Plant and machinery';
    case 'residual': return 'Enter amount';
    default: return 'Optional';
  }
}
