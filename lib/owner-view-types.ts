export const ownerViews = {
  asset: 'Asset',
  insurance: 'Insurance',
  finance: 'Finance',
  accounting: 'Accounting',
  licence: 'Licence',
} as const;

export type OwnerView = keyof typeof ownerViews;
export type SpecialistView = Exclude<OwnerView, 'asset'>;

export type OwnerViewSummary = {
  subtitle: string;
  figure: string;
  caption: string;
  facts: { label: string; value: string; icon: string }[];
};
