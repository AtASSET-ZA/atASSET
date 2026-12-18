import { BUSINESS_SERVICE_OPTIONS, type BusinessService } from "./business-service-options";
import { isMiddlemanAccountSubtype } from "./middleman-account";
import { retiredBusinessSubtype } from "./retired-workspaces";

type SelectOption<T> = { value: T; label: string };
export type SignupAccountType = "business" | "owner" | "middleman" | "dealer";
export type SignupAccountSubtype =
  | BusinessService
  | "contributor"
  | "farmer"
  | "contractor"
  | "construction-company"
  | "asset-owner"
  | "fleet-transport"
  | "mining-quarrying"
  | "manufacturing-industrial"
  | "equipment-hire-owner"
  | "other-owner"
  | "bank"
  | "finance-house"
  | "accountant"
  | "short-term-insurer"
  | "machinery-dealer"
  | "motor-dealer"
  | "auctioneer"
  | "equipment-middleman"
  | "licence-renewal-expert"
  | "fleet-licensing-service";

export type PublicSignupAccountType = "owner" | "business";
export const PUBLIC_SIGNUP_OPTIONS: Array<SelectOption<PublicSignupAccountType>> = [
  { value: "owner", label: "Owner" },
  { value: "business", label: "Business" },
];

export const SIGNUP_ACCOUNT_TYPE_OPTIONS: Array<SelectOption<SignupAccountType>> = [
  { value: "owner", label: "Owner" },
  { value: "dealer", label: "Business" },
  { value: "business", label: "Free Business" },
  { value: "middleman", label: "Middleman" },
];

// Sales businesses can sign up without changing the service-only access checks.
const salesOptions = [
  { value: "machinery-dealer", label: "Machinery Dealer & Supplier" },
  { value: "motor-dealer", label: "Vehicle Dealer & Supplier" },
  { value: "auctioneer", label: "Auctioneer & Asset Broker" },
] as const;

export const SIGNUP_ACCOUNT_SUBTYPE_OPTIONS: Record<
  SignupAccountType,
  Array<SelectOption<SignupAccountSubtype>>
> = {
  business: [
    ...BUSINESS_SERVICE_OPTIONS.filter(option => option.value !== "contributor"),
    ...salesOptions,
    ...BUSINESS_SERVICE_OPTIONS.filter(option => option.value === "contributor"),
  ],
  owner: [
    { value: "farmer", label: "Farmer & Agricultural Producer" },
    { value: "contractor", label: "Contractor & Equipment Operator" },
    { value: "construction-company", label: "Construction & Civil Engineering" },
    { value: "asset-owner", label: "Private Asset Owner" },
    { value: "fleet-transport", label: "Fleet Owner & Transport Operator" },
    { value: "mining-quarrying", label: "Mining & Quarrying" },
    { value: "manufacturing-industrial", label: "Manufacturing & Industrial" },
    { value: "equipment-hire-owner", label: "Equipment Hire & Rental" },
    { value: "other-owner", label: "Other Asset Owner" },
  ],
  middleman: [
    { value: "equipment-middleman", label: "Equipment middleman" },
  ],
  dealer: [...salesOptions, ...BUSINESS_SERVICE_OPTIONS],
};

export function workspaceLabel(type: string, subtype: string) {
  if (type === "dealer" && isMiddlemanAccountSubtype(subtype)) return "Middleman";
  return SIGNUP_ACCOUNT_TYPE_OPTIONS.find(option => option.value === type)?.label ?? type;
}

export function adminAccountLabel(type: string, subtype: string, paidBusiness = false) {
  const workspace = workspaceLabel(type, subtype);
  if (workspace === "Middleman") return workspace;
  if (type === "dealer" || type === "business") {
    return type === "dealer" || paidBusiness ? "Paid Business Account" : "Free Business Account";
  }
  return workspace;
}

export const ADMIN_ACCOUNT_ROLES = [
  { value: "maintenance-services", label: "Dealer or Supplier" },
  { value: "insurance-services", label: "Insurance" },
  { value: "finance-services", label: "Financier" },
  { value: "accounting-services", label: "Accounting" },
  { value: "owner", label: "Owner" },
  { value: "licensing-services", label: "Licence Renewal Expert" },
] as const;

export type AdminAccountRole = typeof ADMIN_ACCOUNT_ROLES[number]["value"];
type AccountClassification = { accountType: string; accountSubtype: string };

export function adminRoleFor(account: AccountClassification): AdminAccountRole | undefined {
  if (account.accountType === "owner") return "owner";
  if (isMiddlemanAccountSubtype(account.accountSubtype)) return undefined;
  const subtype = retiredBusinessSubtype(account.accountType, account.accountSubtype) ?? account.accountSubtype;
  const specialist = ADMIN_ACCOUNT_ROLES.find(role => role.value === subtype && role.value !== "owner");
  if (specialist) return specialist.value;
  if (account.accountType === "business" || account.accountType === "dealer") return "maintenance-services";
}

export function adminRoleLabel(account: AccountClassification) {
  const value = adminRoleFor(account);
  return ADMIN_ACCOUNT_ROLES.find(role => role.value === value)?.label ?? workspaceLabel(account.accountType, account.accountSubtype);
}

export function adminRoleAssignment(role: AdminAccountRole, plan: "free" | "paid", current?: AccountClassification) {
  if (role === "owner") {
    return { type: "owner" as const, subtype: current?.accountType === "owner" ? current.accountSubtype : "asset-owner" };
  }
  if (current && (current.accountType === "business" || current.accountType === "dealer") &&
      !isMiddlemanAccountSubtype(current.accountSubtype)) {
    return {type: current.accountType, subtype: adminRoleFor(current) === role ? current.accountSubtype : role};
  }
  return {type: plan === "paid" ? "dealer" : "business", subtype: role};
}
