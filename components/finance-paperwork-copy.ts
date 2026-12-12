import { ownFinancePledge } from '../lib/asset-finance-status';

export const financeChoiceCopy: Record<string, {subtitle: string; captions: Record<string, string>}> = {
  pledged: {
    subtitle: 'Does a lender hold this asset as security for a debt?',
    captions: {Yes: 'A lender holds security', No: 'No current pledge', Unknown: 'Check the lender’s records'},
  },
  securityPurpose: {
    subtitle: 'Choose the borrowing that lists this asset as security.',
    captions: {
      [ownFinancePledge]: 'The agreement used to buy this asset.', 'An overdraft': 'This asset backs the overdraft on your bank account.',
      'Another loan or facility': 'For example, a separate loan for farm operating costs.', Unsure: 'I’ll check the agreement or ask my lender.',
    },
  },
  securityAmountBasis: {
    subtitle: 'Check whether the lender specifies an amount for this asset.',
    captions: {'Amount stated': 'Enter the amount for this asset', 'No separate amount stated': 'The facility has no asset-level amount', Unknown: 'Check the security document'},
  },
  paymentFrequency: {
    subtitle: 'How often is an instalment due under the agreement?',
    captions: {
      Monthly: 'Once a month', Weekly: 'Once a week', Quarterly: 'Every three months',
      'Twice yearly': 'Two payments per year', Annually: 'Once a year',
      Seasonal: 'Payments follow the season', Other: 'Describe the agreed schedule',
    },
  },
};
