export const BUSINESS_SERVICE_OPTIONS = [
  { value: "insurance-services", label: "Insurance & Brokerage" },
  { value: "finance-services", label: "Finance & Banking" },
  { value: "licensing-services", label: "Licence Renewal Expert" },
  { value: "accounting-services", label: "Accounting & Asset Advisory" },
  { value: "maintenance-services", label: "Repairs & Maintenance" },
  { value: "parts-supplier", label: "Parts & Accessories Supplier" },
  { value: "equipment-rental", label: "Equipment Hire & Rental" },
  { value: "transport-logistics", label: "Transport & Logistics" },
  { value: "valuation-inspection", label: "Asset Valuation & Inspection" },
  { value: "fuel-supplier", label: "Fuel Supplier" },
  { value: "gps-telematics", label: "GPS Tracking & Telematics" },
  { value: "contributor", label: "Other Business" },
] as const;
export type BusinessService = typeof BUSINESS_SERVICE_OPTIONS[number]['value'];
export function isBusinessService(value: unknown): value is BusinessService {
  return BUSINESS_SERVICE_OPTIONS.some(option => option.value === value);
}
