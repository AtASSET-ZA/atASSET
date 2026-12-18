export const BUSINESS_SERVICE_OPTIONS = [
  { value: "insurance-services", label: "Insurance & Brokerage" },
  { value: "finance-services", label: "Finance & Banking" },
  { value: "licensing-services", label: "Licence Renewal Expert" },
  { value: "accounting-services", label: "Accounting & Advisory" },
  { value: "maintenance-services", label: "Repairs & Maintenance" },
  { value: "contributor", label: "Other Business" },
] as const;
// Previously registered businesses keep their service identity and access.
const recognisedServices = [
  ...BUSINESS_SERVICE_OPTIONS,
  { value: "parts-supplier", label: "Parts & Accessories Supplier" },
  { value: "equipment-rental", label: "Equipment Hire & Rental" },
  { value: "transport-logistics", label: "Transport & Logistics" },
  { value: "valuation-inspection", label: "Asset Valuation & Inspection" },
  { value: "fuel-supplier", label: "Fuel Supplier" },
  { value: "gps-telematics", label: "GPS Tracking & Telematics" },
] as const;
export type BusinessService = typeof recognisedServices[number]['value'];
export function isBusinessService(value: unknown): value is BusinessService {
  return recognisedServices.some(option => option.value === value);
}
