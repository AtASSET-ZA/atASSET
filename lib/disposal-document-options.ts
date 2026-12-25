import type { AccountDocumentType } from './account-document-taxonomy';

// Keep uploads compatible with the Document Vault's stored document types.
export type DisposalDocumentLabels = Partial<Record<AccountDocumentType, string>>;
const choices: Record<string, DisposalDocumentLabels> = {
  sold: {
    'sales-invoice': 'Sales invoice', 'contract-agreement': 'Sale agreement',
    'accounting-record': 'Proof of payment', 'ownership-certificate': 'Ownership transfer',
    other: 'Other sale document',
  },
  traded_in: {
    'contract-agreement': 'Trade-in agreement', 'accounting-record': 'Dealer invoice or credit note',
    'ownership-certificate': 'Handover confirmation', other: 'Other trade-in document',
  },
  scrapped: {
    'ownership-certificate': 'Scrapping certificate', 'accounting-record': 'Scrap dealer receipt',
    'deregistration-certificate': 'Deregistration confirmation', other: 'Other scrapping document',
  },
  stolen: { 'insurance-claim': 'Insurance claim', other: 'Police report or other evidence' },
  donated: { 'ownership-certificate': 'Donation receipt', other: 'Donation agreement' },
  transferred: { 'ownership-certificate': 'Handover confirmation', other: 'Business transfer agreement' },
  written_off: {
    'inspection-report': 'Assessor’s report', 'insurance-claim': 'Insurer settlement letter',
    'accounting-record': 'Internal write-off approval', other: 'Other write-off document',
  },
};

export function disposalDocumentLabels(reason: string): DisposalDocumentLabels {
  return choices[reason] ?? { other: 'Other supporting document' };
}
