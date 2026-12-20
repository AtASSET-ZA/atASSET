import type { Column } from '../../lib/fuel-sheet';

export function optionalColumn(key: Column, slips: boolean) {
  return (
    (!slips && key === 'fuelType') ||
    key === 'notes' ||
    key === 'time' ||
    (slips &&
      [
        'slipNumber',
        'transactionNumber',
        'paymentMethod',
        'cardType',
        'cardLast4',
        'supplierVatNumber',
        'vatIncluded',
        'vatRate',
        'vatAmount',
        'merchantNumber',
        'terminalNumber',
        'siteNumber',
      ].includes(key))
  );
}
