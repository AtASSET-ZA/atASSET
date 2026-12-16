export const ownerInlineLengths = {
  serialNumber: 200,
  engineNumber: 250,
  insuranceInsurerName: 240,
  insurancePolicyNumber: 240,
  financierName: 240,
  financeReferenceNumber: 240,
  licenseRegistrationNumber: 80,
  registeredOwner: 240,
  titleholder: 240,
} as const;

export type OwnerInlineField = keyof typeof ownerInlineLengths;
