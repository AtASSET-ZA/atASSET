import type { OwnerViewField } from './owner-view-destinations';

export const ownerViews = {
  asset: 'Asset',
  insurance: 'Insurance',
  finance: 'Finance',
  accounting: 'Accounting',
  licence: 'Licence',
} as const;

export type OwnerView = keyof typeof ownerViews;
export type SpecialistView = Exclude<OwnerView, 'asset'>;

export type OwnerViewFact = {
  label: string;
  value: string;
  icon: string;
  destination: OwnerViewField;
  // Only standalone text can be edited directly. Never parse the formatted value.
  inlineValue?: string;
};

export type OwnerViewSummary = {
  subtitle: string;
  figure: string;
  caption: string;
  facts: OwnerViewFact[];
};
