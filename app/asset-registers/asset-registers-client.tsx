"use client";
import { disposalMoney } from '../../lib/disposal-summary';
import { summaryValueInclVat } from '../../lib/register-vat';
import BusinessRegisterDialog, { ManageRegisterDialog, type RegisterKind } from '../../components/asset-register/BusinessRegisterDialog';
import WholeRowGrid from '../../components/WholeRowGrid';
import choice from '../maintenance/page.module.css';
import capture from '../../components/CaptureChoiceModal.module.css';
import dialog from '../../components/MaintenanceDialog.module.css';
import account from '../account/page.module.css';
import ScopeChoice from '../../components/ScopeChoice';
import { AudiencePicker } from '../../components/RegisterAudienceReport';
import { audienceDisplayLabel } from '../../lib/asset-partner-labels';
import type { Audience } from '../../lib/register-paperwork';
import DateInput from '../../components/DateInput';
import ExportFormatCards from '../../components/ExportFormatCards';
import { assetFinanceStatus, financeLabels } from '../../lib/asset-finance-status';
import { assetLicenceStatus, licenceLabels, licenceShowsRegistration } from '../../lib/licence-share-readiness';
import { loadOwnerLicenceFacts } from '../../lib/licence-report';
import { registerAssetDetailLine } from '../../lib/asset-display-details';
import { PageHelpHeading } from '../../components/PageHelp';
import ValueInclusionControl from '../../components/asset-register/ValueInclusionControl';
import { decorateAssetsWithGroups, assetCountsTowardRegisterTotalFromMeta, type AssetGroup, type AssetGroupExportMeta } from '../../lib/asset-groups-shared';
import AssetSerialNumber from '../../components/AssetSerialNumber';
import AssetPickerDetail from '../../components/AssetPickerDetail';
import pickerStyles from '../../components/AssetPicker.module.css';
import SettingsDetailIcon from '../../components/SettingsDetailIcon';
import AddAssetRegisterPicker from '../../components/asset-register/AddAssetRegisterPicker';
import CreateAssetRegisterModal, { type RegisterDetailsDraft } from '../../components/asset-register/CreateAssetRegisterModal';

import downloadStyles from "../../components/ReportDownload.module.css";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type SVGProps,
} from "react";
import AppHeader from "../../components/AppHeader";
import {
  openAssetRegisterSummaryPrint,
  type AssetRegisterSummaryRow,
  type ReportKeyValue,
} from "../../lib/report-print";
import styles from "./page.module.css";

type NoticeTone = "success" | "error";
type ExportFormat = "pdf" | "xlsx";
type ExportScope = "all" | "single" | "combined";
type ExportFlowStep = "closed" | "audience" | "choice" | "single-picker" | "combined-picker" | "format";
type QrLabelLayout = "full-labels-10-per-page" | "small-qr-25mm";

const COMBINED_REGISTER_ID = "__combined_asset_registers__";
const DISPOSED_REGISTER_NAME = "Disposed Asset Register";

type AssetRegisterSummary = {
  registerKind?: RegisterKind;
  id: string;
  userId: string;
  businessName: string;
  email: string;
  phone: string;
  addressLine1: string;
  logoUrls: string[];
  showLogosOnRegister: boolean;
  includeInCombinedTotals?: boolean;
  isPrimary: boolean;
  isSelected: boolean;
  assetCount: number;
  totalValue: number;
  totalReplacementPrice: number;
  createdAtIso: string;
  updatedAtIso: string;
};

type AssetStatusChoice = "yes" | "no" | "unknown" | "not_applicable";

type AssetRegisterDocument = {
  id?: string;
  url?: string;
  fileName?: string;
  contentType?: string;
  byteSize?: number;
  uploadedAtIso?: string;
};

type RegisterAsset = {
  assetGroup?: AssetGroupExportMeta | null;
  registerIncludedInCombinedTotals?: boolean;
  id: string;
  userId: string;
  registerId: string | null;
  kind: string;
  title: string;
  value: number;
  replacementPriceExVat: number | null;
  selectedMethod?: string | null;
  serialNumber: string;
  brandName: string;
  modelName: string;
  typedModelName?: string;
  equipmentFamilyLabel?: string;
  drive?: string;
  hours?: number | null;
  estimatedHours?: number | null;
  lifeWorkedPercent?: number | null;
  condition?: string;
  yearModel: number | null;
  photos?: string[];
  documents?: AssetRegisterDocument[];
  specsJson?: Record<string, unknown>;
  isFinanced?: boolean;
  financeNote?: string;
  isInsured?: boolean;
  insuredValueExVat?: number | null;
  isLicensed?: boolean;
  licenseRegistrationNumber?: string;
  publicAssetCode?: string;
  plateLabel?: string;
  createdAtIso?: string;
  updatedAtIso: string;
  registerName?: string;
};

type QrLabelAsset = {
  id: string;
  title: string;
  plateLabel: string;
  publicAssetCode: string;
  kind: string;
  registerName: string;
  hasQr: boolean;
};

type QrLabelsApiResponse = {
  ok: boolean;
  assets?: QrLabelAsset[];
  error?: string;
};

type AssetRegistersApiResponse = {
  ok: boolean;
  registers?: AssetRegisterSummary[];
  selectedRegister?: AssetRegisterSummary;
  register?: AssetRegisterSummary;
  movedCount?: number;
  deletedRegisterId?: string;
  error?: string;
};

type AssetRegisterItemsApiResponse = {
  groups?: AssetGroup[];
  ok: boolean;
  register?: AssetRegisterSummary;
  items?: RegisterAsset[];
  assets?: RegisterAsset[];
  error?: string;
};

type AssetUploadApiResponse = {
  ok: boolean;
  uploads?: Array<{
    uploadId?: string;
    url?: string;
    fileName?: string;
    contentType?: string;
    byteSize?: number;
  }>;
  register?: AssetRegisterSummary;
  error?: string;
};

type RegisterLogoUploadResult = {
  logoUrls: string[];
  register?: AssetRegisterSummary;
};

type RegisterDraft = {
  businessName: string;
  email: string;
  phone: string;
  addressLine1: string;
  logoUrls: string[];
  showLogosOnRegister: boolean;
  includeInCombinedTotals?: boolean;
};

const MAX_REGISTER_LOGOS = 1;
const MAX_REGISTER_LOGO_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_REGISTER_LOGO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const emptyRegisterDraft: RegisterDraft = {
  businessName: "",
  email: "",
  phone: "",
  addressLine1: "",
  logoUrls: [],
  showLogosOnRegister: true,
  includeInCombinedTotals: true,
};

function IconBase(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    />
  );
}

function RegisterFolderIcon(props: SVGProps<SVGSVGElement>) {
  return <IconBase {...props}><path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Z" /></IconBase>;
}

function RegisterActionIcon({ action }: { action: "move" | "selected" | "all" }) {
  if (action === "all") {
    return (
      <IconBase strokeWidth="1.7">
        <path d="M5 16H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2" />
        <path d="M7 19V10a2 2 0 0 1 2-2h4l2 2h5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2Z" />
      </IconBase>
    );
  }
  return (
    <IconBase strokeWidth="1.8">
      <path d="M2 18V6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" />
      <path d={action === "move" ? "M8 13.5h8m-3-3 3 3-3 3" : "m9 13.5 2 2 4-4"} />
    </IconBase>
  );
}

function PlusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </IconBase>
  );
}

function DownloadIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </IconBase>
  );
}

function RegisterListIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </IconBase>
  );
}

function LabelSheetIcon() {
  return (
    <IconBase strokeWidth="1.5">
      <rect x="3" y="2" width="18" height="20" rx="1.5" />
      <path d="M7 6h3m4 0h3M7 9h3m4 0h3M7 12h3m4 0h3M7 15h3m4 0h3M7 18h3m4 0h3" />
    </IconBase>
  );
}

function QrCodeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <path d="M14 14h3v3h-3z" />
      <path d="M18 14h3v3" />
      <path d="M14 18v3h3" />
      <path d="M19 19h2v2h-2z" />
    </IconBase>
  );
}

function EditIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </IconBase>
  );
}

function SearchIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </IconBase>
  );
}

function OpenIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M14 3h7v7" />
      <path d="M10 14 21 3" />
      <path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" />
    </IconBase>
  );
}

function GearIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M12 15.4a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8Z" />
      <path d="M19.4 15a1.8 1.8 0 0 0 .36 1.98l.04.04a2.15 2.15 0 1 1-3.04 3.04l-.04-.04a1.8 1.8 0 0 0-1.98-.36 1.8 1.8 0 0 0-1.08 1.65v.09a2.15 2.15 0 1 1-4.3 0v-.09a1.8 1.8 0 0 0-1.08-1.65 1.8 1.8 0 0 0-1.98.36l-.04.04a2.15 2.15 0 1 1-3.04-3.04l.04-.04A1.8 1.8 0 0 0 4.6 15a1.8 1.8 0 0 0-1.65-1.08h-.1a2.15 2.15 0 1 1 0-4.3h.1A1.8 1.8 0 0 0 4.6 8.54a1.8 1.8 0 0 0-.36-1.98l-.04-.04a2.15 2.15 0 1 1 3.04-3.04l.04.04a1.8 1.8 0 0 0 1.98.36A1.8 1.8 0 0 0 10.34 2.2V2.1a2.15 2.15 0 1 1 4.3 0v.1a1.8 1.8 0 0 0 1.08 1.65 1.8 1.8 0 0 0 1.98-.36l.04-.04a2.15 2.15 0 1 1 3.04 3.04l-.04.04a1.8 1.8 0 0 0-.36 1.98 1.8 1.8 0 0 0 1.65 1.08h.1a2.15 2.15 0 1 1 0 4.3h-.1A1.8 1.8 0 0 0 19.4 15Z" />
    </IconBase>
  );
}

function TrashIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <IconBase {...props}>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </IconBase>
  );
}

// Match disposedRegisterOptions for registers created before categories were saved.
function kindOf(register: AssetRegisterSummary): RegisterKind {
  return register.registerKind ?? (register.isPrimary ? "business" : "client");
}

function buildOpenHref(registerId: string, registerBaseHref = '/asset-register'): string {
  return `${registerBaseHref}?registerId=${encodeURIComponent(registerId)}`;
}

function buildCombinedOpenHref(registerBaseHref = '/asset-register'): string {
  return registerBaseHref === '/asset-register' ? registerBaseHref : `${registerBaseHref}?scope=combined`;
}

function normalizeLogoUrls(value: unknown): string[] {
  const source = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const logoUrls: string[] = [];

  for (const entry of source) {
    const logoUrl = String(entry ?? "").trim();

    if (!logoUrl || seen.has(logoUrl)) {
      continue;
    }

    seen.add(logoUrl);
    logoUrls.push(logoUrl);

    if (logoUrls.length >= MAX_REGISTER_LOGOS) {
      break;
    }
  }

  return logoUrls;
}

function visibleLogoUrls(register: Pick<AssetRegisterSummary, "logoUrls" | "showLogosOnRegister">): string[] {
  if (!register.showLogosOnRegister) {
    return [];
  }

  return normalizeLogoUrls(register.logoUrls);
}

function formatUploadSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  return `${Number.isInteger(megabytes) ? megabytes.toFixed(0) : megabytes.toFixed(1)} MB`;
}

function draftFromRegister(register: AssetRegisterSummary): RegisterDraft {
  return {
    includeInCombinedTotals: register.includeInCombinedTotals !== false,
    businessName: register.businessName,
    email: register.email,
    phone: register.phone,
    addressLine1: register.addressLine1,
    logoUrls: normalizeLogoUrls(register.logoUrls),
    showLogosOnRegister: register.showLogosOnRegister,
  };
}


function vatMoney(value: number) {
  return money(summaryValueInclVat(value));
}

function money(value: unknown): string {
  const numeric = Number(value);
  const safeValue = Number.isFinite(numeric) ? numeric : 0;

  return new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 0,
  }).format(Math.round(safeValue));
}

function registerContactParts(register: AssetRegisterSummary): { primary: string; email: string } {
  const primary = [register.phone, register.addressLine1]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join(" • ");
  const email = String(register.email ?? "").trim();

  return { primary, email };
}

function contactLine(register: AssetRegisterSummary): string {
  const { primary, email } = registerContactParts(register);
  const parts = [primary, email].filter(Boolean);

  return parts.join(" • ") || "No contact details saved yet";
}

type RegisterContactDetailsProps = {
  register: AssetRegisterSummary;
  className?: string;
};

function RegisterContactDetails({ register, className = "" }: RegisterContactDetailsProps) {
  const { primary, email } = registerContactParts(register);

  if (!primary && !email) {
    return <span className={`${styles.registerContactDetails} ${className}`.trim()}>No contact details saved yet</span>;
  }

  return (
    <span className={`${styles.registerContactDetails} ${className}`.trim()}>
      {primary ? <span className={styles.registerContactPrimary}>{primary}</span> : null}
      {email ? <span className={styles.registerContactEmail}>{email}</span> : null}
    </span>
  );
}

function compactAssetMeta(asset: RegisterAsset): string {
  const parts = [
    asset.serialNumber ? `Serial: ${asset.serialNumber}` : "",
    asset.brandName,
    asset.modelName,
    asset.yearModel ? String(asset.yearModel) : "",
  ].filter(Boolean);

  return parts.join(" • ");
}

function matchesManagedAssetSearch(asset: RegisterAsset, searchTerm: string): boolean {
  const normalizedSearch = searchTerm.trim().toLowerCase();

  if (!normalizedSearch) {
    return true;
  }

  const searchableText = [
    asset.id,
    asset.title,
    compactAssetMeta(asset),
    asset.kind,
    asset.brandName,
    asset.modelName,
    asset.typedModelName,
    asset.equipmentFamilyLabel,
    asset.serialNumber,
    asset.yearModel ? String(asset.yearModel) : "",
    money(asset.value),
  ]
    .join(" ")
    .toLowerCase();

  return searchableText.includes(normalizedSearch);
}

function matchesRegisterSearch(
  register: AssetRegisterSummary,
  searchTerm: string,
): boolean {
  const normalizedSearch = searchTerm.trim().toLowerCase();

  if (!normalizedSearch) {
    return true;
  }

  const searchableText = [
    register.businessName,
    register.email,
    register.phone,
    register.addressLine1,
    normalizeLogoUrls(register.logoUrls).length ? "logo logos branding farm" : "no logo trust placeholder",
    register.showLogosOnRegister ? "show logo visible" : "hide logo hidden",
    register.isSelected ? "selected active current" : "",
    register.isPrimary ? "primary main" : "",
  ]
    .join(" ")
    .toLowerCase();

  return searchableText.includes(normalizedSearch);
}

async function readJsonPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record.error === "string" && record.error.trim())
      return record.error;
    if (typeof record.message === "string" && record.message.trim())
      return record.message;
  }

  return fallback;
}

function parseDownloadFileName(response: Response, fallback: string): string {
  const disposition = response.headers.get("content-disposition") || "";
  const quotedMatch = /filename="([^"]+)"/i.exec(disposition);
  const plainMatch = /filename=([^;]+)/i.exec(disposition);

  return (quotedMatch?.[1] || plainMatch?.[1] || fallback).trim();
}

function downloadBlob(blob: Blob, fileName: string) {
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);
}

function slugFallback(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "asset-registers"
  );
}

function buildDefaultEntityName(scope: ExportScope, selectedRegisters: AssetRegisterSummary[]): string {
  if (scope === "single" && selectedRegisters[0]?.businessName) {
    return selectedRegisters[0].businessName;
  }

  if (scope === "combined") {
    return "Merged Asset Registers";
  }

  return selectedRegisters.length === 1 && selectedRegisters[0]?.businessName
    ? selectedRegisters[0].businessName
    : "All Asset Registers";
}

function buildExportUrl(
  format: ExportFormat,
  scope: ExportScope,
  selectedRegisterIds: string[],
  entityName: string,
): string {
  const params = new URLSearchParams({
    format,
    scope,
    entityName: entityName.trim(),
  });

  // The server treats "all" as account-wide, even when IDs are supplied.
  if (scope === "all" && selectedRegisterIds.length) {
    params.set("scope", selectedRegisterIds.length === 1 ? "single" : "combined");
  }
  if (selectedRegisterIds.length) {
    params.set("registerIds", selectedRegisterIds.join(","));
  }

  return `/api/asset-register/export?${params.toString()}`;
}

function registerExportSearchText(register: AssetRegisterSummary): string {
  return [
    register.businessName,
    register.email,
    register.phone,
    register.addressLine1,
    `${register.assetCount} assets`,
    vatMoney(register.totalValue),
    vatMoney(register.totalReplacementPrice),
  ]
    .join(" ")
    .toLowerCase();
}

function matchesExportRegisterSearch(register: AssetRegisterSummary, searchTerm: string): boolean {
  const normalizedSearch = searchTerm.trim().toLowerCase();
  return !normalizedSearch || registerExportSearchText(register).includes(normalizedSearch);
}

function cleanText(value: unknown): string {
  return String(value ?? "").trim();
}

function numericValue(value: unknown): number | null {
  if (value === null || typeof value === "undefined" || value === "") return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatReportDate(value?: string | Date | null): string {
  const parsed = value instanceof Date ? value : value ? new Date(value) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  return safeDate.toLocaleDateString("en-ZA", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

function normalizeAssetStatusChoice(value: unknown, fallback: AssetStatusChoice = "unknown"): AssetStatusChoice {
  const normalized = String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

  if (["yes", "y", "true", "financed", "insured", "licensed", "licenced"].includes(normalized)) {
    return "yes";
  }

  if (["no", "n", "false", "not_financed", "not_insured", "not_licensed", "not_licenced", "unfinanced", "uninsured", "unlicensed", "unlicenced"].includes(normalized)) {
    return "no";
  }

  if (["na", "n_a", "not_applicable", "not_aplicable", "not_relevant", "does_not_apply"].includes(normalized)) {
    return "not_applicable";
  }

  if (["unknown", "not_sure", "unsure", "maybe", ""].includes(normalized)) {
    return normalized ? "unknown" : fallback;
  }

  return fallback;
}

function statusChoiceReportLabel(status: AssetStatusChoice | 'paid' | 'outright'): string {
  if (status === 'paid' || status === 'outright') return financeLabels[status];
  const normalized = normalizeAssetStatusChoice(status);
  if (normalized === "yes") return "Yes";
  if (normalized === "no") return "No";
  if (normalized === "not_applicable") return "N/A";
  return "Not sure";
}

const INSURED_VALUE_SPEC_KEYS = [
  "insuredValueExVat",
  "insured_value_ex_vat",
  "insuranceValueExVat",
  "insurance_value_ex_vat",
  "insuredValue",
  "insured_value",
  "insuranceValue",
  "insurance_value",
] as const;

function readAssetInsuredValueExVat(asset: RegisterAsset): number | null {
  const direct = numericValue(asset.insuredValueExVat);
  if (direct !== null && direct > 0) return Math.round(direct);

  const specs = isPlainRecord(asset.specsJson) ? asset.specsJson : {};

  for (const key of INSURED_VALUE_SPEC_KEYS) {
    const value = numericValue(specs[key]);
    if (value !== null && value > 0) return Math.round(value);
  }

  return null;
}

function readInsuranceStatusChoice(asset: RegisterAsset): AssetStatusChoice {
  const specs = isPlainRecord(asset.specsJson) ? asset.specsJson : {};

  return normalizeAssetStatusChoice(
    specs.insuranceStatus ?? specs.insurance_status ?? specs.insuredStatus ?? specs.insured_status,
    asset.isInsured || readAssetInsuredValueExVat(asset) !== null ? "yes" : "no",
  );
}

function readLicenseRegistrationNumber(asset: RegisterAsset): string {
  const direct = cleanText(asset.licenseRegistrationNumber).toUpperCase();
  if (direct) return direct;

  const specs = isPlainRecord(asset.specsJson) ? asset.specsJson : {};

  return cleanText(
    specs.licenseRegistrationNumber ??
      specs.license_registration_number ??
      specs.licenceRegistrationNumber ??
      specs.licence_registration_number ??
      specs.licenseRegistration ??
      specs.license_registration ??
      specs.licenceRegistration ??
      specs.licence_registration ??
      specs.registrationNumber ??
      specs.registration_number ??
      specs.numberPlate ??
      specs.number_plate ??
      specs.numberplate,
  ).toUpperCase();
}

const REPLACEMENT_PRICE_SPEC_KEYS = [
  "replacementPriceExVat",
  "replacement_price_ex_vat",
  "replacementPriceUsedExVat",
  "replacement_price_used_ex_vat",
  "userReplacementPriceExVat",
  "user_replacement_price_ex_vat",
  "officialReplacementPriceExVat",
  "official_replacement_price_ex_vat",
  "replacementPrice",
  "replacement_price",
] as const;

function readAssetReplacementPriceExVat(asset: RegisterAsset): number | null {
  const direct = numericValue(asset.replacementPriceExVat);
  if (direct !== null && direct > 0) return Math.round(direct);

  const specs = isPlainRecord(asset.specsJson) ? asset.specsJson : {};

  for (const key of REPLACEMENT_PRICE_SPEC_KEYS) {
    const value = numericValue(specs[key]);
    if (value !== null && value > 0) return Math.round(value);
  }

  return null;
}

function assetKindLabel(asset: RegisterAsset): string {
  if (asset.equipmentFamilyLabel) return asset.equipmentFamilyLabel;
  if (asset.kind === "tractor") return "Tractors";
  if (asset.kind === "property") return "Property / Land / Building";
  if (asset.kind === "vehicle") return "Vehicle";
  if (asset.kind === "tools") return "Tools";
  if (asset.kind === "stock") return "Stock";
  if (asset.kind === "equipment" || Boolean(asset.brandName && asset.modelName && asset.yearModel)) return "Equipment";
  return "Equipment";
}

function conditionLabel(value: unknown): string {
  const normalized = String(value ?? "").trim().toLowerCase();
  const labels: Record<string, string> = {
    excellent: "Excellent",
    good: "Good",
    fair: "Fair",
    used: "Used",
    serious: "Requires attention",
  };

  return labels[normalized] ?? cleanText(value);
}

function normalizeUsageMetric(asset: RegisterAsset): string {
  if (asset.kind === "vehicle") return "km";

  const specs = isPlainRecord(asset.specsJson) ? asset.specsJson : {};

  return String(
    specs.usageMetric ??
      specs.usage_metric ??
      specs.usageUnit ??
      specs.usage_unit ??
      specs.usageType ??
      specs.usage_type ??
      "",
  )
    .trim()
    .toLowerCase();
}

function buildAssetUsageValue(asset: RegisterAsset): string {
  if (asset.kind === "property") return "—";

  const specs = isPlainRecord(asset.specsJson) ? asset.specsJson : {};
  const rawUsageMode = String(
    specs.usageMode ??
      specs.usage_mode ??
      specs.usageMetricType ??
      specs.usage_metric_type ??
      specs.valuationMode ??
      specs.valuation_mode ??
      "",
  )
    .trim()
    .toLowerCase();
  const normalized = normalizeUsageMetric(asset);
  const hours = numericValue(asset.hours);
  const estimatedHours = numericValue(asset.estimatedHours);
  const lifeWorkedPercent = numericValue(asset.lifeWorkedPercent);

  if (asset.kind === "vehicle") {
    return hours !== null && hours > 0 ? `${Math.round(hours).toLocaleString("en-ZA")} km` : "—";
  }

  if (
    ["percent", "percentage", "%", "percent_used", "percent used", "life_worked_percent", "life worked percent"].includes(normalized) ||
    ["percent", "percentage", "percent_used", "percentage_depreciation", "wear_class"].includes(rawUsageMode)
  ) {
    return lifeWorkedPercent !== null ? `${Math.round(lifeWorkedPercent)}% worked` : "—";
  }

  if (hours !== null && hours > 0) {
    return `${Math.round(hours).toLocaleString("en-ZA")} hours`;
  }

  if (lifeWorkedPercent !== null) {
    return `${Math.round(lifeWorkedPercent)}% worked`;
  }

  if (estimatedHours !== null && estimatedHours > 0) {
    return `${Math.round(estimatedHours).toLocaleString("en-ZA")} hours`;
  }

  return "—";
}

function methodLabel(value: unknown): string {
  return String(value ?? "").trim().toLowerCase() === "manual" ? "Manual" : "atASSET";
}

function assetStatusDateLabel(asset: RegisterAsset): string {
  const createdDate = asset.createdAtIso ? new Date(asset.createdAtIso) : null;
  const updatedDate = asset.updatedAtIso ? new Date(asset.updatedAtIso) : null;
  const hasUpdatedDate = updatedDate && !Number.isNaN(updatedDate.getTime());
  const hasCreatedDate = createdDate && !Number.isNaN(createdDate.getTime());
  const isSavedOnly = hasCreatedDate && hasUpdatedDate && Math.abs(updatedDate.getTime() - createdDate.getTime()) < 1000;
  const label = isSavedOnly ? "Saved" : "Updated";

  return hasUpdatedDate ? `${label} ${formatReportDate(updatedDate)}` : "Saved";
}

function propertySizeDisplay(asset: RegisterAsset): string {
  const specs = isPlainRecord(asset.specsJson) ? asset.specsJson : {};
  const value = cleanText(
    specs.propertySize ??
      specs.property_size ??
      specs.size ??
      specs.sizeText ??
      specs.size_text,
  );

  return value || "—";
}

function buildReportModelName(asset: RegisterAsset): string {
  if (asset.kind === "property") return `Size: ${propertySizeDisplay(asset)}`;
  return cleanText(asset.modelName || asset.typedModelName) || "—";
}

function buildReportBrandName(asset: RegisterAsset): string {
  if (asset.kind === "property") return "—";
  return cleanText(asset.brandName) || "—";
}

function normalizePhotoUrls(value: unknown): string[] {
  const source = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of source) {
    const url = String(entry ?? "").trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    result.push(url);
  }

  return result;
}

function toAbsoluteUrl(value?: string | null): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (/^(https?:|data:|blob:)/i.test(text)) return text;
  if (typeof window === "undefined") return text;

  try {
    return new URL(text, window.location.origin).toString();
  } catch {
    return text;
  }
}

function registerLogoForReport(registers: AssetRegisterSummary[]): string {
  for (const register of registers) {
    const logo = visibleLogoUrls(register)[0];
    if (logo) return toAbsoluteUrl(logo) ?? logo;
  }

  return "";
}

type ExportRegisterBundle = {
  register: AssetRegisterSummary;
  items: RegisterAsset[];
};

function sumAssetValues(items: RegisterAsset[]): number {
  return items.reduce((sum, asset) => sum + (assetCountsTowardRegisterTotalFromMeta(asset) ? Math.round(numericValue(asset.value) ?? 0) : 0), 0);
}

function sumAssetReplacementValues(items: RegisterAsset[]): number {
  return items.reduce((sum, asset) => sum + (assetCountsTowardRegisterTotalFromMeta(asset) ? Math.round(readAssetReplacementPriceExVat(asset) ?? 0) : 0), 0);
}

function sumAssetInsuredValues(items: RegisterAsset[]): number {
  return items.reduce((sum, asset) => sum + (assetCountsTowardRegisterTotalFromMeta(asset) ? Math.round(readAssetInsuredValueExVat(asset) ?? 0) : 0), 0);
}

function countAssetsWithReplacementPrice(items: RegisterAsset[]): number {
  return items.filter((asset) => readAssetReplacementPriceExVat(asset) !== null).length;
}

function calculateAssetStats(items: RegisterAsset[], predicate: (asset: RegisterAsset) => boolean): { count: number; value: number } {
  return items.reduce(
    (stats, asset) => {
      if (!predicate(asset)) return stats;
      return {
        count: stats.count + 1,
        value: stats.value + (assetCountsTowardRegisterTotalFromMeta(asset) ? Math.round(numericValue(asset.value) ?? 0) : 0),
      };
    },
    { count: 0, value: 0 },
  );
}

function buildReportOwnerMeta(scope: ExportScope, registers: AssetRegisterSummary[], bundles: ExportRegisterBundle[]): string {
  if (scope === "single" && registers[0]) {
    return contactLine(registers[0]);
  }

  const totalAssets = bundles.reduce((sum, bundle) => sum + bundle.items.length, 0);
  const firstContact = registers[0] ? contactLine(registers[0]) : "";
  const registerSummary = `${registers.length} asset register${registers.length === 1 ? "" : "s"} • ${totalAssets} asset${totalAssets === 1 ? "" : "s"}`;

  return [registerSummary, firstContact].filter(Boolean).join(" • ");
}

function buildReportOwnerRows(scope: ExportScope, registers: AssetRegisterSummary[], entityName: string): ReportKeyValue[] {
  if (scope === "single" && registers[0]) {
    const register = registers[0];

    return [
      { label: "Name", value: register.businessName || entityName },
      { label: "Business email", value: register.email || "—" },
      { label: "Phone", value: register.phone || "—" },
      { label: "Address", value: register.addressLine1 || "—" },
    ];
  }

  return [
    { label: "Report name", value: entityName },
    { label: "Included registers", value: registers.map((register) => register.businessName).filter(Boolean).join(", ") || "—" },
    { label: "Primary contact", value: registers[0] ? contactLine(registers[0]) : "—" },
  ];
}

function buildExportReportRows(bundles: ExportRegisterBundle[], scope: ExportScope, licenceDetails: Awaited<ReturnType<typeof loadOwnerLicenceFacts>>, formatValue: (value: number) => string): AssetRegisterSummaryRow[] {
  return bundles.flatMap((bundle) =>
    bundle.items.map((asset) => {
      const replacementPrice = readAssetReplacementPriceExVat(asset);
      const insuredValue = readAssetInsuredValueExVat(asset);
      const sourcePrefix = scope === "single" ? "" : `Source: ${bundle.register.businessName} · `;
      const documentsCount = Array.isArray(asset.documents) ? asset.documents.length : 0;
      const photoUrl = toAbsoluteUrl(normalizePhotoUrls(asset.photos)[0] ?? null);
      const status = assetLicenceStatus(asset);
      const licenseRegistrationNumber = readLicenseRegistrationNumber(asset);

      return {
        countsInRegisterTotal: assetCountsTowardRegisterTotalFromMeta(asset),
        asset: cleanText(asset.title) || "Asset",
        type: `${sourcePrefix}${assetKindLabel(asset)}`,
        method: methodLabel(asset.selectedMethod),
        detail: compactAssetMeta(asset),
        value: formatValue(asset.value),
        replacementPrice: replacementPrice !== null ? formatValue(replacementPrice) : "Not set",
        status: assetStatusDateLabel(asset),
        brand: buildReportBrandName(asset),
        model: buildReportModelName(asset),
        year: asset.yearModel ? String(asset.yearModel) : "—",
        usage: buildAssetUsageValue(asset),
        condition: conditionLabel(asset.condition) || "—",
        serial: asset.kind === "property" ? "—" : asset.serialNumber || "—",
        insured: statusChoiceReportLabel(readInsuranceStatusChoice(asset)),
        insuredValue: insuredValue !== null ? formatValue(insuredValue) : "—",
        financed: statusChoiceReportLabel(assetFinanceStatus(asset)),
        licensed: licenceLabels[status],
        licenceFacts: licenceDetails.get(asset.id),
        licenseRegistrationNumber: licenceShowsRegistration(status) ? licenseRegistrationNumber || undefined : undefined,
        documents: documentsCount ? `${documentsCount} saved` : "None",
        updated: assetStatusDateLabel(asset),
        photoUrl,
      };
    }),
  );
}

function buildExportReportTitle(scope: ExportScope): string {
  if (scope === "combined") return "Merged Asset Register Report";
  return "Full Asset Register Report";
}

function buildExportAssetSectionTitle(scope: ExportScope): string {
  if (scope === "combined") return "Merged Asset Register";
  return "Asset Register";
}

type RegisterLogoBlockProps = {
  register: AssetRegisterSummary;
  isUploading: boolean;
  disabled: boolean;
  logoRevision: number;
  onUpload: (
    register: AssetRegisterSummary,
    event: ChangeEvent<HTMLInputElement>,
  ) => void;
};

function imageUrlWithRevision(url: string, revision: number): string {
  const trimmedUrl = String(url ?? "").trim();

  if (
    !trimmedUrl ||
    revision <= 0 ||
    trimmedUrl.startsWith("data:") ||
    trimmedUrl.startsWith("blob:")
  ) {
    return trimmedUrl;
  }

  return `${trimmedUrl}${trimmedUrl.includes("?") ? "&" : "?"}v=${encodeURIComponent(String(revision))}`;
}

function RegisterLogoBlock({
  register,
  isUploading,
  disabled,
  logoRevision,
  onUpload,
}: RegisterLogoBlockProps) {
  const logoUrl = visibleLogoUrls(register)[0] ?? "";
  const logoImageSrc = imageUrlWithRevision(logoUrl, logoRevision);
  const hasHiddenLogo = normalizeLogoUrls(register.logoUrls).length > 0 && !register.showLogosOnRegister;
  const uploadDisabled = disabled || isUploading;
  const uploadLabel = isUploading ? "Uploading logo..." : logoUrl ? "Replace logo" : "Upload logo";

  return (
    <label
      className={`${styles.registerLogoPanel} ${isUploading ? styles.registerLogoPanelUploading : ""} ${uploadDisabled ? styles.registerLogoPanelDisabled : ""}`}
      aria-label={`${uploadLabel} for ${register.businessName}`}
      data-tooltip={uploadDisabled ? "Logo upload is temporarily unavailable" : uploadLabel}
    >
      <input
        className={styles.cardLogoUploadInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => onUpload(register, event)}
        disabled={uploadDisabled}
      />

      {logoUrl ? (
        <div className={`${styles.registerLogoGrid} ${styles.registerLogoGridSingle}`}>
          <div className={styles.registerLogoTile}>
            <img
              key={`${register.id}-${logoUrl}-${logoRevision}`}
              src={logoImageSrc}
              alt={`${register.businessName} logo`}
            />
          </div>
        </div>
      ) : (
        <div className={styles.registerLogoPlaceholder}>
          <span>Logo</span>
          <small>{hasHiddenLogo ? "Hidden on cards" : "Optional"}</small>
        </div>
      )}

      <span className={styles.cardLogoHoverOverlay} aria-hidden="true">
        <PlusIcon className={styles.buttonIcon} />
        <span>{isUploading ? "Uploading..." : logoUrl ? "Replace logo" : "Upload logo"}</span>
        <small>JPG, PNG or WEBP</small>
      </span>
    </label>
  );
}

export default function AssetRegistersClient({
  showAppHeader = true,
  registerBaseHref = '/asset-register',
  showCombinedRegister = true,
  businessRegisters = false,
  canChoosePrimary = false,
  disposedAssetCount: accountDisposedCount,
  disposedByKind,
}: {

  showAppHeader?: boolean;
  registerBaseHref?: string;
  showCombinedRegister?: boolean;
  businessRegisters?: boolean;
  canChoosePrimary?: boolean;
  disposedAssetCount?: number | null;
  disposedByKind?: Record<RegisterKind, number>;
} = {}) {
  const router = useRouter();
  const registersApiUrl = "/api/asset-registers";
  const registerItemsApiUrl = (registerId: string) => `/api/asset-register?registerId=${encodeURIComponent(registerId)}`;
  const [allRegisters, setAllRegisters] = useState<AssetRegisterSummary[]>([]);
  const [registerKind, setRegisterKind] = useState<RegisterKind>();
  const [switching, setSwitching] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const grouped = useMemo(() => {
    const groups: Record<RegisterKind, AssetRegisterSummary[]> = {business: [], client: []};
    for (const register of allRegisters) groups[kindOf(register)].push(register);
    return groups;
  }, [allRegisters]);
  const registers = businessRegisters ? (registerKind ? grouped[registerKind] : []) : allRegisters;
  const category = registerKind ?? "";
  const disposedAssetCount = registerKind && disposedByKind ? disposedByKind[registerKind] : accountDisposedCount;
  const [createDraft, setCreateDraft] =
    useState<RegisterDraft>(emptyRegisterDraft);
  const [makePrimary, setMakePrimary] = useState(false);
  const [editDraft, setEditDraft] = useState<RegisterDraft>(emptyRegisterDraft);
  const [registerSearchTerm, setRegisterSearchTerm] = useState("");
  const hasDisposedRegister = disposedAssetCount !== undefined;
  const showDisposedCard = hasDisposedRegister
    && DISPOSED_REGISTER_NAME.toLowerCase().includes(registerSearchTerm.trim().toLowerCase());
  const [showDisposedPicker,setShowDisposedPicker] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [showMoveList, setShowMoveList] = useState(false);
  const menuTitleRef = useRef<HTMLHeadingElement>(null);
  const [managedRegisterId, setManagedRegisterId] = useState("");
  const [managedAssets, setManagedAssets] = useState<RegisterAsset[]>([]);
  const [managedAssetSearchTerm, setManagedAssetSearchTerm] = useState("");
  const [isEditDetailsModalOpen, setIsEditDetailsModalOpen] = useState(false);
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [isChoosingDestination, setIsChoosingDestination] = useState(false);
  const assetSearchRef = useRef<HTMLInputElement>(null);
  const [moveError, setMoveError] = useState("");
  const [choosingAssetAction, setChoosingAssetAction] = useState(false);
  const actionTitleRef = useRef<HTMLHeadingElement>(null);
  const moveTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [deleteCandidateRegister, setDeleteCandidateRegister] =
    useState<AssetRegisterSummary | null>(null);
  const [deleteStep, setDeleteStep] = useState<"intent" | "choice" | "move" | "dispose" | "empty">("intent");
  const [confirmation, setConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const deleteHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (deleteCandidateRegister && !isChoosingDestination) deleteHeading.current?.focus();
  }, [deleteCandidateRegister, deleteStep, isChoosingDestination]);
  const [deleteTargetRegisterId, setDeleteTargetRegisterId] = useState("");
  const [notice, setNotice] = useState<{
    tone: NoticeTone;
    message: string;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [uploadingRegisterLogoId, setUploadingRegisterLogoId] = useState<string | null>(null);
  const [logoRevisions, setLogoRevisions] = useState<Record<string, number>>({});
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [manageSaveState, setManageSaveState] = useState<"idle" | "saved">("idle");
  const [isLoadingManagedAssets, setIsLoadingManagedAssets] = useState(false);
  const [selectingRegisterId, setSelectingRegisterId] = useState<string | null>(
    null,
  );
  const [isMoving, setIsMoving] = useState(false);
  const [removingRegisterId, setRemovingRegisterId] = useState<string | null>(
    null,
  );
  const [pdfIncludesVat, setPdfIncludesVat] = useState(true);
  const [exportAudience, setExportAudience] = useState<Audience>("Owner");
  const [exportDate, setExportDate] = useState("");
  const [exportError, setExportError] = useState("");
  const [directExport, setDirectExport] = useState(false);
  const [exportStep, setExportStep] = useState<ExportFlowStep>("closed");
  const [exportScope, setExportScope] = useState<ExportScope>("all");
  const [exportEntityName, setExportEntityName] = useState("");
  const [exportRegisterSearch, setExportRegisterSearch] = useState("");
  const [selectedExportRegisterIds, setSelectedExportRegisterIds] = useState<string[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrAssets, setQrAssets] = useState<QrLabelAsset[]>([]);
  const [selectedQrAssetIds, setSelectedQrAssetIds] = useState<string[]>([]);
  const [qrLayout, setQrLayout] = useState<QrLabelLayout | null>(null);
  const [qrAssetSearch, setQrAssetSearch] = useState("");
  const [isLoadingQrAssets, setIsLoadingQrAssets] = useState(false);
  const [isGeneratingQrPdf, setIsGeneratingQrPdf] = useState(false);
  const [qrError, setQrError] = useState("");
  const qrTitleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (isQrModalOpen) qrTitleRef.current?.focus();
  }, [isQrModalOpen, qrLayout]);
  const manageIntentHandledRef = useRef(false);

  const combinedRegister = useMemo<AssetRegisterSummary | null>(() => {
    if (!showCombinedRegister || !registers.length) return null;

    const newestUpdatedAt = registers.reduce(
      (latest, register) => register.updatedAtIso > latest ? register.updatedAtIso : latest,
      registers[0]?.updatedAtIso ?? new Date(0).toISOString(),
    );

    return {
      id: COMBINED_REGISTER_ID,
      userId: registers[0]?.userId ?? "",
      businessName: "Combined Asset Registers",
      email: "",
      phone: "",
      addressLine1: "All asset registers on this account",
      logoUrls: [],
      showLogosOnRegister: false,
      isPrimary: false,
      isSelected: false,
      assetCount: registers.reduce((sum, register) => sum + register.assetCount, 0),
      totalValue: registers.reduce((sum, register) => sum + (register.includeInCombinedTotals === false ? 0 : register.totalValue), 0),
      totalReplacementPrice: registers.reduce((sum, register) => sum + (register.includeInCombinedTotals === false ? 0 : register.totalReplacementPrice), 0),
      createdAtIso: registers[0]?.createdAtIso ?? newestUpdatedAt,
      updatedAtIso: newestUpdatedAt,
    };
  }, [registers, showCombinedRegister]);

  const managedRegister = useMemo(
    () => managedRegisterId === COMBINED_REGISTER_ID
      ? combinedRegister
      : registers.find((register) => register.id === managedRegisterId) ?? null,
    [combinedRegister, managedRegisterId, registers],
  );
  const isManagingCombined = managedRegisterId === COMBINED_REGISTER_ID;
  const selectedAssets = managedAssets.filter((asset) => selectedAssetIds.has(asset.id));
  const singleAsset = selectedAssetIds.size === 1 && selectedAssets.length === 1 ? selectedAssets[0] : null;
  const showAssetActions = choosingAssetAction && singleAsset !== null && !isChoosingDestination;

  useEffect(() => {
    if (showAssetActions) actionTitleRef.current?.focus();
  }, [showAssetActions]);

  function backToAssetSelection() {
    setChoosingAssetAction(false);
    window.requestAnimationFrame(() => moveTriggerRef.current?.focus());
  }

  function continueWithSelection() {
    if (!selectedAssets.length || selectedAssets.length !== selectedAssetIds.size) return;
    setMoveError("");
    if (singleAsset) setChoosingAssetAction(true);
    else setIsChoosingDestination(true);
  }

  function reviewAssetOutcome() {
    if (!singleAsset?.registerId || !showAssetActions) return;
    const href = buildOpenHref(singleAsset.registerId, registerBaseHref);
    router.push(href + "&action=dispose&assetId=" + encodeURIComponent(singleAsset.id));
  }

  const moveRegisterOptions = allRegisters.filter((register) =>
    selectedAssets.some((asset) => asset.registerId !== register.id),
  );

  function closeMoveDialog() {
    if (isMoving || isCreating) return;
    setIsChoosingDestination(false);
    window.requestAnimationFrame(() => moveTriggerRef.current?.focus());
  }

  const visibleManagedAssets = useMemo(
    () =>
      managedAssets.filter((asset) =>
        matchesManagedAssetSearch(asset, managedAssetSearchTerm),
      ),
    [managedAssetSearchTerm, managedAssets],
  );
  const allVisibleAssetsSelected = visibleManagedAssets.length > 0
    && visibleManagedAssets.every((asset) => selectedAssetIds.has(asset.id));

  function toggleVisibleAssetSelection() {
    setSelectedAssetIds((current) => {
      const next = new Set(current);
      for (const { id } of visibleManagedAssets) {
        if (allVisibleAssetsSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  const visibleRegisters = useMemo(
    () =>
      registers.filter((register) =>
        matchesRegisterSearch(register, registerSearchTerm),
      ),
    [registerSearchTerm, registers],
  );
  const visibleQrAssets = useMemo(() => {
    const query = qrAssetSearch.trim().toLowerCase();
    if (!query) return qrAssets;

    return qrAssets.filter((asset) => [
      asset.title,
      asset.plateLabel,
      asset.publicAssetCode,
      asset.registerName,
    ].some((value) => value.toLowerCase().includes(query)));
  }, [qrAssetSearch, qrAssets]);
  const exportPickerRegisters = useMemo(
    () =>
      registers.filter((register) =>
        matchesExportRegisterSearch(register, exportRegisterSearch),
      ),
    [exportRegisterSearch, registers],
  );
  const selectedExportRegisters = useMemo(
    () =>
      selectedExportRegisterIds
        .map((registerId) => registers.find((register) => register.id === registerId) ?? null)
        .filter((register): register is AssetRegisterSummary => Boolean(register)),
    [registers, selectedExportRegisterIds],
  );
  const selectedExportRegisterCount = selectedExportRegisters.length;
  const isExportFlowOpen = exportStep !== "closed";
  const showManagePanel = Boolean(managedRegister) && !isChoosingDestination && !showAssetActions &&
    !isEditDetailsModalOpen && !isQrModalOpen && !isExportFlowOpen;

  useEffect(() => {
    if (!showManagePanel) return;
    if (showMoveList) assetSearchRef.current?.focus({ preventScroll: true });
    else menuTitleRef.current?.focus({ preventScroll: true });
  }, [showManagePanel, showMoveList]);
  const isSinglePicker = exportStep === "single-picker";
  const canContinuePicker = isSinglePicker
    ? selectedExportRegisterCount === 1
    : exportStep === "combined-picker" && selectedExportRegisterCount >= 2;
  const allVisibleSelected = exportPickerRegisters.length > 0 &&
    exportPickerRegisters.every(({ id }) => selectedExportRegisterIds.includes(id));
  const exportTitle = exportStep === "choice"
    ? category ? `Download ${category} registers` : "Download asset registers"
    : exportStep === "single-picker"
      ? "Choose a register"
      : exportStep === "combined-picker"
        ? "Select registers"
        : exportScope === "all"
          ? category ? `Export all ${category} registers` : "Export All Asset Registers"
          : exportScope === "combined"
            ? "Export selected registers"
            : "Export Asset Register";
  const exportIntro = exportStep === "choice"
    ? "Which registers should the export include?"
    : exportStep === "single-picker"
      ? "Choose one register to export."
      : exportStep === "combined-picker"
        ? "Choose two or more registers to combine."
        : "Name the report and choose a format.";
  const deleteMoveTargets = useMemo(
    () =>
      deleteCandidateRegister
        ? allRegisters.filter(
            (register) => register.id !== deleteCandidateRegister.id,
          )
        : [],
    [deleteCandidateRegister, allRegisters],
  );
  const isBlockingModalOpen =
    showDisposedPicker || isCreateModalOpen ||
    Boolean(managedRegister) ||
    isEditDetailsModalOpen ||
    Boolean(deleteCandidateRegister) ||
    isExportFlowOpen ||
    isQrModalOpen;

  async function refreshRegisters(
    showLoading = false,
  ): Promise<AssetRegisterSummary[]> {
    if (showLoading) { setLoadFailed(false); setIsLoading(true); }

    try {
      const response = await fetch(registersApiUrl, {
        cache: "no-store",
        credentials: "include",
      });
      const payload = await readJsonPayload(response);
      const data = (payload ?? null) as AssetRegistersApiResponse | null;

      if (!response.ok || !data?.ok || !Array.isArray(data.registers)) {
        throw new Error(
          extractErrorMessage(payload, "Failed to load asset registers."),
        );
      }

      setAllRegisters(data.registers);
      setLoadFailed(false);
      return data.registers;
    } catch (error) {
      if (showLoading) setLoadFailed(true);
      setNotice({
        tone: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to load asset registers.",
      });
      return [];
    } finally {
      if (showLoading) setIsLoading(false);
    }
  }

  useEffect(() => {
    void refreshRegisters(true);
  }, []);

  useEffect(() => {
    if (!hasDisposedRegister) return;
    function refreshOnReturn() {
      if (document.visibilityState === "visible") {
        router.refresh();
        void refreshRegisters();
      }
    }
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => document.removeEventListener("visibilitychange", refreshOnReturn);
  }, [hasDisposedRegister, router]);

  useEffect(() => {
    if (isLoading || manageIntentHandledRef.current || typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const requestedManageTarget = String(params.get("manage") ?? "").trim();

    if (!requestedManageTarget) {
      return;
    }

    const targetRegister = requestedManageTarget === "combined"
      ? combinedRegister
      : allRegisters.find((register) => register.id === requestedManageTarget) ?? null;

    if (!targetRegister) {
      return;
    }

    manageIntentHandledRef.current = true;
    if (businessRegisters) setRegisterKind(kindOf(targetRegister));
    openManagePanel(targetRegister, String(params.get("assetId") ?? "").trim());
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [allRegisters, businessRegisters, combinedRegister, isLoading]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => {
    if (!isBlockingModalOpen) {
      return undefined;
    }

    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isChoosingDestination) {
          closeMoveDialog();
          return;
        }
        if (showAssetActions) {
          backToAssetSelection();
          return;
        }
        if (isQrModalOpen && !isGeneratingQrPdf) {
          closeQrModal();
          return;
        }

        if (isExportFlowOpen && !isExporting) {
          closeExportFlow();
          return;
        }

        if (isEditDetailsModalOpen && !isSavingDetails) {
          closeManagedEditModal();
          return;
        }

        if (deleteCandidateRegister && !removingRegisterId) {
          closeDeleteRegisterDialog();
          return;
        }

        if (isCreateModalOpen && !isCreating) {
          closeCreateModal();
          return;
        }

        if (showManagePanel && showMoveList && !isMoving) {
          returnToManageMenu();
          return;
        }
        if (managedRegister && !isSavingDetails && !isMoving && !isGeneratingQrPdf && !isExporting) {
          closeManagePanel();
        }
      }
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.removeEventListener("keydown", handleEscape);
    };
  }, [
    deleteCandidateRegister,
    isBlockingModalOpen,
    isCreateModalOpen,
    isCreating,
    isEditDetailsModalOpen,
    isExportFlowOpen,
    isExporting,
    isGeneratingQrPdf,
    isQrModalOpen,
    isSavingDetails,
    managedRegister,
    isMoving,
    isChoosingDestination,
    showAssetActions,
    showMoveList,
    showManagePanel,
    removingRegisterId,
  ]);

  async function loadManagedAssets(register: AssetRegisterSummary, focusAssetId = "") {
    setIsLoadingManagedAssets(true);
    setManagedAssets([]);
    setManagedAssetSearchTerm("");
    setSelectedAssetIds(new Set());
    setChoosingAssetAction(false);
    setIsChoosingDestination(false);

    try {
      const targetRegisters = register.id === COMBINED_REGISTER_ID ? registers : [register];
      const bundles = await Promise.all(targetRegisters.map(async (targetRegister) => {
        const response = await fetch(registerItemsApiUrl(targetRegister.id), {
          cache: "no-store",
          credentials: "include",
        });
        const payload = await readJsonPayload(response);
        const data = (payload ?? null) as AssetRegisterItemsApiResponse | null;

        if (!response.ok || !data?.ok) {
          throw new Error(
            extractErrorMessage(payload, `Failed to load assets for ${targetRegister.businessName}.`),
          );
        }

        const items = Array.isArray(data.items)
          ? data.items
          : Array.isArray(data.assets)
            ? data.assets
            : [];

        return items.map((asset) => ({
          ...asset,
          registerId: asset.registerId || targetRegister.id,
          registerName: targetRegister.businessName,
        }));
      }));

      const loadedAssets = bundles.flat();
      setManagedAssets(loadedAssets);

      if (focusAssetId && loadedAssets.some((asset) => asset.id === focusAssetId)) {
        setManagedAssetSearchTerm(focusAssetId);
      }
    } catch (error) {
      setNotice({
        tone: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to load register assets.",
      });
    } finally {
      setIsLoadingManagedAssets(false);
    }
  }

  function chooseRegisterKind(kind: RegisterKind) {
    setRegisterKind(kind);
    setRegisterSearchTerm("");
    setSwitching(false);
    setNotice(null);
  }

  function openCreateModal() {
    if (businessRegisters && !registerKind) return;
    setIsCreateModalOpen(true);
  }

  function closeCreateModal() {
    if (isCreating) return;
    setIsCreateModalOpen(false);
    setCreateDraft(emptyRegisterDraft);
  }

  function openManagePanel(register: AssetRegisterSummary, focusAssetId = "") {
    setManagedRegisterId(register.id);
    setEditDraft(draftFromRegister(register));
    setManageSaveState("idle");
    setShowMoveList(Boolean(focusAssetId));
    if (focusAssetId) void loadManagedAssets(register, focusAssetId);
  }

  function openCombinedRegister() {
    router.push(buildCombinedOpenHref(registerBaseHref));
  }

  function closeManagePanel() {
    if (isSavingDetails || isMoving) return;
    setShowMoveList(false);
    setManagedRegisterId("");
    setEditDraft(emptyRegisterDraft);
    setManageSaveState("idle");
    setManagedAssets([]);
    setManagedAssetSearchTerm("");
    setSelectedAssetIds(new Set());
    setChoosingAssetAction(false);
    setIsChoosingDestination(false);
    setIsEditDetailsModalOpen(false);
  }

  function returnToManageMenu() {
    setShowMoveList(false);
    setManagedAssetSearchTerm("");
    setSelectedAssetIds(new Set());
    setMoveError("");
  }

  function openManagedEditModal() {
    if (!managedRegister) return;
    setMakePrimary(false);
    setEditDraft(draftFromRegister(managedRegister));
    setManageSaveState("idle");
    setIsEditDetailsModalOpen(true);
  }

  function closeManagedEditModal() {
    if (isSavingDetails) return;
    setIsEditDetailsModalOpen(false);
    setManageSaveState("idle");
  }

  function applyEditDraftChange(updater: (current: RegisterDraft) => RegisterDraft) {
    setManageSaveState("idle");
    setEditDraft(updater);
  }

  function openRegister(register: AssetRegisterSummary) {
    if (register.isSelected) {
      router.push(buildOpenHref(register.id, registerBaseHref));
      return;
    }

    void handleSelectRegister(register, true);
  }

  function openDeleteRegisterDialog(register: AssetRegisterSummary) {
    if (allRegisters.length <= 1) {
      setNotice({
        tone: "error",
        message: "You must keep at least one asset register.",
      });
      return;
    }

    setMoveError("");
    setDeleteStep("intent");
    setConfirmation("");
    setDeleteError("");
    setDeleteCandidateRegister(register);
    setDeleteTargetRegisterId("");
  }

  function closeDeleteRegisterDialog() {
    if (removingRegisterId) return;
    setDeleteCandidateRegister(null);
    setDeleteTargetRegisterId("");
  }

  function startExport(direct: boolean) {
    setDirectExport(direct);
    setExportError("");
    setExportStep("audience");
  }

  const allRegistersReportName = category && registers.length > 1 ? `All ${category} registers` : buildDefaultEntityName("all", registers);

  function openExportChoiceModal() {
    setExportScope("all");
    setExportEntityName(allRegistersReportName);
    setSelectedExportRegisterIds([]);
    setExportRegisterSearch("");
    startExport(false);
  }

  function openSpecificRegisterExportModal(register: AssetRegisterSummary, direct = false) {
    setExportScope("single");
    setSelectedExportRegisterIds([register.id]);
    setExportRegisterSearch("");
    setExportEntityName(buildDefaultEntityName("single", [register]));
    if (direct) startExport(true);
    else setExportStep("format");
  }

  function resetExportFlowState() {
    setPdfIncludesVat(true);
    setExportStep("closed");
    setExportScope("all");
    setExportEntityName("");
    setExportRegisterSearch("");
    setSelectedExportRegisterIds([]);
  }

  function closeExportFlow() {
    if (isExporting) return;
    resetExportFlowState();
    if (managedRegister) closeManagePanel();
  }

  function openAllRegistersExport() {
    setExportScope("all");
    setSelectedExportRegisterIds([]);
    setExportRegisterSearch("");
    setExportEntityName(allRegistersReportName);
    setExportStep("format");
  }

  function openSingleRegisterPicker() {
    setExportScope("single");
    setSelectedExportRegisterIds([]);
    setExportRegisterSearch("");
    setExportStep("single-picker");
  }

  function openCombinedRegisterPicker() {
    setExportScope("combined");
    setSelectedExportRegisterIds([]);
    setExportRegisterSearch("");
    setExportStep("combined-picker");
  }

  function toggleCombinedRegister(registerId: string) {
    setSelectedExportRegisterIds((current) =>
      current.includes(registerId)
        ? current.filter((id) => id !== registerId)
        : [...current, registerId],
    );
  }

  function toggleVisibleRegisters() {
    const visible = new Set(exportPickerRegisters.map(({ id }) => id));
    setSelectedExportRegisterIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !visible.has(id))
        : Array.from(new Set([...current, ...visible])),
    );
  }

  function continueRegisterPicker() {
    if (!canContinuePicker) return;
    setExportEntityName(buildDefaultEntityName(exportScope, selectedExportRegisters));
    setExportStep("format");
  }

  function goBackInExportFlow() {
    if (isExporting) return;

    setExportError("");
    if (directExport || exportStep === "choice") {
      setExportStep("audience");
      return;
    }
    if (exportStep === "format") {
      setExportStep(exportScope === "single" ? "single-picker" : exportScope === "combined" ? "combined-picker" : "choice");
      return;
    }

    if (exportStep === "single-picker" || exportStep === "combined-picker") {
      setExportStep("choice");
    }
  }

  function selectedRegistersForExport(): AssetRegisterSummary[] {
    if (exportScope === "all") {
      return registers;
    }

    return selectedExportRegisterIds
      .map((registerId) => registers.find((register) => register.id === registerId) ?? null)
      .filter((register): register is AssetRegisterSummary => Boolean(register));
  }

  async function loadExportRegisterBundles(targetRegisters: AssetRegisterSummary[]): Promise<ExportRegisterBundle[]> {
    const bundles = await Promise.all(
      targetRegisters.map(async (register) => {
        const response = await fetch(registerItemsApiUrl(register.id), {
          cache: "no-store",
          credentials: "include",
        });
        const payload = await readJsonPayload(response);
        const data = (payload ?? null) as AssetRegisterItemsApiResponse | null;

        if (!response.ok || !data?.ok) {
          throw new Error(
            extractErrorMessage(payload, `Failed to load assets for ${register.businessName}.`),
          );
        }

        const items = Array.isArray(data.items)
          ? data.items
          : Array.isArray(data.assets)
            ? data.assets
            : [];

        return { register: data.register ?? register, items: decorateAssetsWithGroups(items, data.groups ?? []) };
      }),
    );

    return bundles;
  }

  async function handlePrintablePdfExport(entityName: string) {
    const targetRegisters = selectedRegistersForExport();

    if (exportScope === "single" && targetRegisters.length !== 1) {
      throw new Error("Choose one asset register to download.");
    }

    if (exportScope === "combined" && targetRegisters.length < 2) {
      throw new Error("Select at least two asset registers to merge.");
    }

    if (!targetRegisters.length) {
      throw new Error("No asset registers were found to export.");
    }

    const bundles = await loadExportRegisterBundles(targetRegisters);
    bundles.forEach(bundle => { bundle.items = bundle.items.map(item => ({ ...item, registerIncludedInCombinedTotals: exportScope === 'single' || bundle.register.includeInCombinedTotals !== false })); });
    const allAssets = bundles.flatMap((bundle) => bundle.items);
    const reportValue = sumAssetValues(allAssets);
    const reportValueInclVat = summaryValueInclVat(reportValue);
    const reportReplacementValue = sumAssetReplacementValues(allAssets);
    const reportReplacementPricedCount = countAssetsWithReplacementPrice(allAssets);
    const reportInsuredValue = sumAssetInsuredValues(allAssets);
    const reportInsuredValueInclVat = summaryValueInclVat(reportInsuredValue);
    const reportAim4priceStats = calculateAssetStats(allAssets, (asset) => methodLabel(asset.selectedMethod) !== "Manual");
    const reportInsuredStats = calculateAssetStats(allAssets, (asset) => readInsuranceStatusChoice(asset) === "yes");
    const reportFinancedStats = calculateAssetStats(allAssets, (asset) => assetFinanceStatus(asset) === "yes");
    const reportLicensedStats = calculateAssetStats(allAssets, (asset) => assetLicenceStatus(asset) === "yes");
    const licenceDetails = await loadOwnerLicenceFacts(allAssets.map(asset=>asset.id));
    const formatValue = pdfIncludesVat ? vatMoney : money;
    const rows = buildExportReportRows(bundles, exportScope, licenceDetails, formatValue);
    const reportName = entityName || buildDefaultEntityName(exportScope, targetRegisters);
    const reportTitle = buildExportReportTitle(exportScope);
    const didOpen = openAssetRegisterSummaryPrint({
      logoUrl: registerLogoForReport(targetRegisters),
      generatedAt: formatReportDate(new Date()),
      reportTitle,
      reportSubtitle: "atASSET asset register",
      valueLabel: exportScope === "combined" ? "Merged Register Value" : "Register Value",
      assetSectionTitle: buildExportAssetSectionTitle(exportScope),
      emptyStateMessage: "No saved assets are currently available for this report.",
      ownerName: reportName,
      ownerMeta: buildReportOwnerMeta(exportScope, targetRegisters, bundles),
      intro:
        exportScope === "single"
          ? "Complete saved asset register snapshot."
          : `Complete saved asset register snapshot across ${targetRegisters.length} asset register${targetRegisters.length === 1 ? "" : "s"}.`,
      valuesIncludeVat: pdfIncludesVat,
      registerValue: formatValue(reportValue),
      registerValueNote: pdfIncludesVat ? "VAT included" : "VAT excluded",
      ownerRows: buildReportOwnerRows(exportScope, targetRegisters, reportName),
      stats: [
        {
          label: "Assets",
          value: String(rows.length),
          note: exportScope === "single" ? "Saved register items." : "Merged saved register items.",
        },
        { label: "Value ex VAT", value: money(reportValue), note: "Filtered report total excluding VAT." },
        { label: "Value incl VAT", value: money(reportValueInclVat), note: "Filtered report total including 15% VAT." },
        { label: "Replacement value", value: formatValue(reportReplacementValue), note: `${reportReplacementPricedCount} assets with replacement prices.` },
        { label: "atASSET values", value: String(reportAim4priceStats.count), note: `${formatValue(reportAim4priceStats.value)} total value.` },
        { label: "Insured assets", value: String(reportInsuredStats.count), note: `${money(reportInsuredValue)} insured value excl. VAT · ${money(reportInsuredValueInclVat)} incl. VAT.` },
        { label: "Financed assets", value: String(reportFinancedStats.count), note: `${formatValue(reportFinancedStats.value)} marked financed.` },
        { label: "Licensed assets", value: String(reportLicensedStats.count), note: `${formatValue(reportLicensedStats.value)} marked licensed.` },
      ],
      rows,
      footerNote:
        `Values are indicative estimates based on saved atASSET asset-register information and available pricing inputs. Values ${pdfIncludesVat ? "include" : "exclude"} VAT unless stated otherwise. This is not a certified valuation, inspection report or guarantee of selling price. Final values remain subject to physical inspection, documents, attachments, condition, location and live market demand.`,
    });

    if (!didOpen) {
      throw new Error("Unable to open the asset register PDF. Please allow pop-ups and try again.");
    }
  }

  async function downloadSpecialistReport(format: ExportFormat, targetRegisters: AssetRegisterSummary[], reportName: string) {
    if (!exportDate) throw new Error("Choose a reporting date.");
    const preview = format === "pdf" ? window.open("", "_blank") : null;
    if (format === "pdf" && !preview) throw new Error("Allow pop-ups to open your PDF report.");
    try {
      if (preview) {
        preview.opener = null;
        preview.document.body.textContent = "Preparing your report…";
      }
      const requestReport = (options: Record<string, unknown>) => fetch("/api/asset-register/audience-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audience: exportAudience, date: exportDate, ...options }),
      });
      const bundles = await loadExportRegisterBundles(targetRegisters);
      const ids = new Set(bundles.flatMap(({ items }) => items.map(asset => asset.id)));
      if (exportAudience === "Accountant") {
        const response = await requestReport({
          ids: [], registerIds: targetRegisters.map(register => register.id), disposals: true,
        });
        if (!response.ok) throw new Error("Could not load disposals for this reporting date.");
        const { assets } = await response.json() as { assets: { id: string }[] };
        for (const asset of assets) ids.add(asset.id);
      }
      if (!ids.size) throw new Error("No assets match this selection.");
      const response = await requestReport({ ids: [...ids], reportName, format });
      if (!response.ok) throw new Error("Could not download this report. Please try again.");
      const blob = await response.blob();
      const type = format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      if (!blob.size || !blob.type.includes(type)) throw new Error("The report file could not be prepared.");
      const name = slugFallback(reportName + "-" + audienceDisplayLabel(exportAudience)) + "." + format;
      if (preview) {
        const url = URL.createObjectURL(new File([blob], name, { type }));
        preview.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        downloadBlob(blob, name);
      }
    } catch (error) {
      preview?.close();
      throw error;
    }
  }

  async function handleExportDownload(exportFormat: ExportFormat) {
    if (isExporting) return;

    const targetRegisters = selectedRegistersForExport();
    const selectedIds = exportScope === "all" && !businessRegisters ? [] : targetRegisters.map(register => register.id);
    const entityName = exportEntityName.trim() || buildDefaultEntityName(exportScope, targetRegisters);

    if (exportScope === "single" && selectedIds.length !== 1) {
      setExportError("Choose one asset register to download.");
      return;
    }

    if (exportScope === "combined" && selectedIds.length < 2) {
      setExportError("Select at least two asset registers to merge.");
      return;
    }

    if (!targetRegisters.length) {
      setExportError("No asset registers were found to export.");
      return;
    }

    setExportError("");
    setIsExporting(true);

    try {
      if (exportAudience !== "Owner") {
        await downloadSpecialistReport(exportFormat, targetRegisters, entityName);
        setNotice({ tone: "success", message: exportFormat === "pdf" ? "Report PDF opened." : "Report XLSX downloaded." });
      } else if (exportFormat === "pdf") {
        await handlePrintablePdfExport(entityName);
        setNotice({
          tone: "success",
          message: "Asset registers PDF opened.",
        });
      } else {
        const response = await fetch(buildExportUrl(exportFormat, exportScope, selectedIds, entityName), {
          cache: "no-store",
          credentials: "include",
        });

        if (!response.ok) {
          const payload = await readJsonPayload(response);
          throw new Error(extractErrorMessage(payload, "Failed to export asset registers."));
        }

        const blob = await response.blob();
        const date = new Date().toISOString().slice(0, 10);
        const fallbackName = `atASSET-asset-registers-${slugFallback(entityName)}-${date}.xlsx`;
        const fileName = parseDownloadFileName(response, fallbackName);

        downloadBlob(blob, fileName);
        setNotice({ tone: "success", message: "Asset registers XLSX downloaded." });
      }

      resetExportFlowState();
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Failed to export asset registers.");
    } finally {
      setIsExporting(false);
    }
  }

  function openCombinedDownload() {
    setExportScope("all");
    setSelectedExportRegisterIds([]);
    setExportRegisterSearch("");
    setExportEntityName("Combined Asset Registers");
    startExport(true);
  }

  async function openQrModal() {
    if (!managedRegister || isLoadingQrAssets) return;

    setIsQrModalOpen(true);
    setQrAssets([]);
    setSelectedQrAssetIds([]);
    setQrLayout(null);
    setQrAssetSearch("");
    setQrError("");
    setIsLoadingQrAssets(true);

    try {
      const params = new URLSearchParams();
      if (!isManagingCombined) params.set("registerId", managedRegister.id);
      const suffix = params.toString() ? `?${params.toString()}` : "";
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(managedRegister.userId)}/qr-labels${suffix}`,
        { cache: "no-store", credentials: "include" },
      );
      const payload = (await response.json().catch(() => null)) as QrLabelsApiResponse | null;

      if (!response.ok || !payload?.ok) {
        throw new Error(payload?.error || "Failed to load QR labels.");
      }

      const assets = Array.isArray(payload.assets) ? payload.assets : [];
      setQrAssets(assets);
      setSelectedQrAssetIds(assets.filter((asset) => asset.hasQr).map((asset) => asset.id));
    } catch (error) {
      setQrError(error instanceof Error ? error.message : "Failed to load QR labels.");
    } finally {
      setIsLoadingQrAssets(false);
    }
  }

  function cancelQrFlow() {
    closeQrModal();
    closeManagePanel();
  }

  function closeQrModal() {
    setIsQrModalOpen(false);
    setQrAssets([]);
    setSelectedQrAssetIds([]);
    setQrAssetSearch("");
    setQrError("");
  }

  function toggleQrAsset(assetId: string) {
    setSelectedQrAssetIds((current) => current.includes(assetId)
      ? current.filter((id) => id !== assetId)
      : [...current, assetId]);
  }

  function selectVisibleQrAssets() {
    setSelectedQrAssetIds((current) => Array.from(new Set([
      ...current,
      ...visibleQrAssets.filter((asset) => asset.hasQr).map((asset) => asset.id),
    ])));
  }

  async function generateQrLabelsPdf() {
    if (!managedRegister || !qrLayout || isGeneratingQrPdf) return;

    const selectedIds = selectedQrAssetIds.filter((assetId) =>
      qrAssets.some((asset) => asset.id === assetId && asset.hasQr),
    );

    if (!selectedIds.length) {
      setQrError("Select at least one asset with a QR code.");
      return;
    }

    setQrError("");
    setIsGeneratingQrPdf(true);

    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(managedRegister.userId)}/qr-labels`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            layout: qrLayout,
            assetIds: selectedIds,
            registerId: isManagingCombined ? null : managedRegister.id,
            fileNameBase: managedRegister.businessName,
          }),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as QrLabelsApiResponse | null;
        throw new Error(payload?.error || "Failed to generate QR label PDF.");
      }

      const blob = await response.blob();
      const layoutName = qrLayout === "small-qr-25mm" ? "25mm" : "full-labels";
      const fallbackName = `${slugFallback(managedRegister.businessName)}-qr-codes-${layoutName}.pdf`;
      downloadBlob(blob, parseDownloadFileName(response, fallbackName));
      setNotice({
        tone: "success",
        message: `QR label PDF generated for ${selectedIds.length} asset${selectedIds.length === 1 ? "" : "s"}.`,
      });
      closeQrModal();
    } catch (error) {
      setQrError(error instanceof Error ? error.message : "Failed to generate QR label PDF.");
    } finally {
      setIsGeneratingQrPdf(false);
    }
  }

  async function uploadRegisterLogoFiles(registerId: string, files: File[]): Promise<RegisterLogoUploadResult> {
    if (!files.length) {
      return { logoUrls: [] };
    }

    if (files.length > MAX_REGISTER_LOGOS) {
      throw new Error("Choose one logo only. Uploading a new logo will replace the current logo.");
    }

    for (const file of files) {
      const fileType = String(file.type ?? "").trim().toLowerCase();

      if (!ALLOWED_REGISTER_LOGO_TYPES.has(fileType)) {
        throw new Error("Upload a JPG, PNG or WEBP logo only.");
      }

      if (!file.size) {
        throw new Error("The selected logo file is empty.");
      }

      if (file.size > MAX_REGISTER_LOGO_UPLOAD_BYTES) {
        throw new Error(`The logo must be ${formatUploadSize(MAX_REGISTER_LOGO_UPLOAD_BYTES)} or smaller.`);
      }
    }

    const formData = new FormData();
    formData.append("uploadType", "register-logo");
    formData.append("registerId", registerId);
    files.forEach((file) => formData.append("files", file));

    const uploadUrl = "/api/asset-register/uploads";
    const response = await fetch(uploadUrl, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    const payload = await readJsonPayload(response);
    const data = (payload ?? null) as AssetUploadApiResponse | null;

    if (!response.ok || !data?.ok || !Array.isArray(data.uploads)) {
      throw new Error(extractErrorMessage(payload, "Failed to upload the register logo."));
    }

    const uploadedLogoUrls = data.uploads
      .map((upload) => String(upload.url ?? "").trim())
      .filter(Boolean)
      .slice(0, MAX_REGISTER_LOGOS);

    if (!uploadedLogoUrls.length) {
      throw new Error("No logo URL was returned after upload.");
    }

    return { logoUrls: uploadedLogoUrls, register: data.register };
  }

  async function handleCardLogoUpload(
    register: AssetRegisterSummary,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const selectedFiles = Array.from(event.target.files ?? []) as File[];
    event.target.value = "";

    if (!selectedFiles.length) {
      return;
    }

    if (uploadingRegisterLogoId) {
      return;
    }

    setUploadingRegisterLogoId(register.id);

    try {
      const uploadResult = await uploadRegisterLogoFiles(register.id, selectedFiles);

      if (!uploadResult.logoUrls.length) {
        return;
      }

      const updatedRegister: AssetRegisterSummary = {
        ...(uploadResult.register ?? register),
        logoUrls: normalizeLogoUrls(uploadResult.register?.logoUrls ?? uploadResult.logoUrls),
        showLogosOnRegister: true,
      };
      const logoRevision = Date.now();

      setAllRegisters((currentRegisters) =>
        currentRegisters.map((entry) =>
          entry.id === updatedRegister.id ? { ...entry, ...updatedRegister } : entry,
        ),
      );
      setLogoRevisions((currentRevisions) => ({
        ...currentRevisions,
        [updatedRegister.id]: logoRevision,
      }));

      if (managedRegisterId === updatedRegister.id) {
        setEditDraft(draftFromRegister(updatedRegister));
      }

      setNotice({ tone: "success", message: "Register logo uploaded and saved." });
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Failed to update the register logo.",
      });
    } finally {
      setUploadingRegisterLogoId(null);
    }
  }

  async function createRegister(draft: RegisterDetailsDraft) {
    setIsCreating(true);

    try {
      const response = await fetch(registersApiUrl, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...emptyRegisterDraft, ...draft, registerKind }),
      });
      const payload = await readJsonPayload(response);
      const data = (payload ?? null) as AssetRegistersApiResponse | null;

      if (
        !response.ok ||
        !data?.ok ||
        !data.register ||
        !Array.isArray(data.registers)
      ) {
        throw new Error(
          extractErrorMessage(payload, "Failed to create asset register."),
        );
      }

      setAllRegisters(data.registers);
    } finally {
      setIsCreating(false);
    }
  }

  async function handleCreateRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!createDraft.businessName.trim()) {
      setNotice({ tone: "error", message: "Business name is required." });
      return;
    }

    try {
      await createRegister(createDraft);
      if (businessRegisters) setRegisterSearchTerm("");
      setCreateDraft(emptyRegisterDraft);
      setIsCreateModalOpen(false);
      setNotice({
        tone: "success",
        message:
          "Asset register created. Open it from this page when you want to work in it.",
      });
    } catch (error) {
      setNotice({
        tone: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to create asset register.",
      });
    }
  }

  async function handleSelectRegister(
    register: AssetRegisterSummary,
    openAfterSelect: boolean,
  ) {
    setSelectingRegisterId(register.id);

    try {
      const response = await fetch(registersApiUrl, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "select", registerId: register.id }),
      });
      const payload = await readJsonPayload(response);
      const data = (payload ?? null) as AssetRegistersApiResponse | null;

      if (
        !response.ok ||
        !data?.ok ||
        !data.register ||
        !Array.isArray(data.registers)
      ) {
        throw new Error(
          extractErrorMessage(payload, "Failed to select asset register."),
        );
      }

      setAllRegisters(data.registers);
      setNotice({
        tone: "success",
        message: `${data.register.businessName} selected. The Asset Register page will show only this register until you select another one here.`,
      });

      if (openAfterSelect) {
        router.push(buildOpenHref(data.register.id, registerBaseHref));
      }
    } catch (error) {
      setNotice({
        tone: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to select asset register.",
      });
    } finally {
      setSelectingRegisterId(null);
    }
  }

  async function handleUpdateRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!managedRegister) return;

    if (!editDraft.businessName.trim()) {
      setNotice({ tone: "error", message: "Business name is required." });
      return;
    }

    setManageSaveState("idle");
    setIsSavingDetails(true);

    try {
      const response = await fetch(registersApiUrl, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registerId: managedRegister.id, ...editDraft, makePrimary }),
      });
      const payload = await readJsonPayload(response);
      const data = (payload ?? null) as AssetRegistersApiResponse | null;

      if (
        !response.ok ||
        !data?.ok ||
        !data.register ||
        !Array.isArray(data.registers)
      ) {
        throw new Error(
          extractErrorMessage(payload, "Failed to update asset register."),
        );
      }

      setAllRegisters(data.registers);
      setMakePrimary(false);
      setEditDraft(draftFromRegister(data.register));
      setManageSaveState("saved");
      setNotice({ tone: "success", message: "Asset register details saved." });
    } catch (error) {
      setNotice({
        tone: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to update asset register.",
      });
    } finally {
      setIsSavingDetails(false);
    }
  }

  async function handleMoveAssets(targetRegisterId: string) {
    const assetsToMove = selectedAssets.filter((asset) => asset.registerId !== targetRegisterId);
    if (!managedRegister || !moveRegisterOptions.some((register) => register.id === targetRegisterId) || !assetsToMove.length || isMoving) return;

    const assetIds = assetsToMove.map((asset) => asset.id);
    setMoveError("");
    setIsMoving(true);
    const targetRegister = allRegisters.find((target) => target.id === targetRegisterId);

    try {
      const moveApiUrl = "/api/asset-registers/move-assets";
      const response = await fetch(moveApiUrl, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assetIds, targetRegisterId }),
      });
      const payload = await readJsonPayload(response);
      const data = (payload ?? null) as AssetRegistersApiResponse | null;

      if (!response.ok || !data?.ok) {
        throw new Error(extractErrorMessage(payload, "Failed to move the selected assets."));
      }

      if (data.movedCount !== assetIds.length) {
        await loadManagedAssets(managedRegister);
        await refreshRegisters(false);
        setNotice({ tone: "error", message: `${data.movedCount ?? 0} of ${assetIds.length} assets moved. Review the refreshed list.` });
        return;
      }

      const movedIds = new Set(assetIds);
      setManagedAssets((current) => isManagingCombined
        ? current.map((entry) => movedIds.has(entry.id)
          ? { ...entry, registerId: targetRegisterId, registerName: targetRegister?.businessName ?? entry.registerName }
          : entry)
        : current.filter((entry) => !movedIds.has(entry.id)));
      setIsChoosingDestination(false);
      setSelectedAssetIds(new Set());
      setChoosingAssetAction(false);
      window.requestAnimationFrame(() => assetSearchRef.current?.focus());
      setNotice({
        tone: "success",
        message: `${assetIds.length === 1 ? assetsToMove[0].title : `${assetIds.length} assets`} moved to ${targetRegister?.businessName ?? "the selected register"}.`,
      });
      await refreshRegisters(false);
    } catch (error) {
      setMoveError(error instanceof Error ? error.message : "Failed to move the selected assets.");
      setNotice({
        tone: "error",
        message:
          error instanceof Error ? error.message : "Failed to move the selected assets.",
      });
    } finally {
      setIsMoving(false);
    }
  }

  const deleteDestination = deleteMoveTargets.find(register => register.id === deleteTargetRegisterId);
  const isFinalDelete = deleteStep === "move" || deleteStep === "dispose" || deleteStep === "empty";
  const deleteCount = deleteCandidateRegister?.assetCount ?? 0;
  const deleteAssetsLabel = deleteCount === 1 ? "1 asset" : `${deleteCount} assets`;
  const canDelete = isFinalDelete && confirmation === "DELETE" && !removingRegisterId &&
    (deleteStep !== "move" || Boolean(deleteDestination));

  function backFromDelete() {
    setConfirmation("");
    setDeleteError("");
    setDeleteStep(deleteStep === "choice" || !deleteCount ? "intent" : "choice");
  }

  async function handleConfirmRemoveRegister() {
    if (!deleteCandidateRegister || !canDelete) return;
    setDeleteError("");
    const targetRegisterId = deleteStep === "move" ? deleteTargetRegisterId : null;
    setRemovingRegisterId(deleteCandidateRegister.id);

    try {
      const response = await fetch(registersApiUrl, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation,
          expectedAssetCount: deleteCount,
          disposeAssets: deleteStep === "dispose",
          registerId: deleteCandidateRegister.id,
          targetRegisterId: targetRegisterId || null,
        }),
      });
      const payload = await readJsonPayload(response);
      const data = (payload ?? null) as AssetRegistersApiResponse | null;

      if (!response.ok || !data?.ok || !Array.isArray(data.registers)) {
        throw new Error(
          extractErrorMessage(payload, "Failed to delete asset register."),
        );
      }

      setAllRegisters(data.registers);

      if (managedRegisterId === deleteCandidateRegister.id) {
        closeManagePanel();
      }

      setDeleteCandidateRegister(null);
      setDeleteTargetRegisterId("");
      setConfirmation("");
      router.refresh();
      setNotice({ tone: "success", message: "Asset register deleted." });
    } catch (error) {
      setConfirmation("");
      setDeleteError(error instanceof Error ? error.message : "Failed to delete asset register.");
      void refreshRegisters();
    } finally {
      setRemovingRegisterId(null);
    }
  }

  const choosingKind = businessRegisters && (!registerKind || switching);
  return (
    <>
      {choosingKind && <ManageRegisterDialog
        counts={isLoading ? undefined : {business: grouped.business.length, client: grouped.client.length}}
        onRetry={loadFailed ? () => void refreshRegisters(true) : undefined}
        onChoose={chooseRegisterKind}
        onClose={() => registerKind ? setSwitching(false) : router.push("/workspace")}
      />}
      {notice ? (
        <div
          className={styles.toastViewport}
          aria-live={notice.tone === "success" ? "polite" : "assertive"}
          aria-atomic="true"
        >
          <div
            className={`${styles.toast} ${notice.tone === "success" ? styles.toastSuccess : styles.toastError}`}
            role={notice.tone === "success" ? "status" : "alert"}
          >
            <span className={styles.toastDot} aria-hidden="true" />
            <span>{notice.message}</span>
          </div>
        </div>
      ) : null}

      <main className={styles.page}>
        {showAppHeader ? <AppHeader active="none" /> : null}

        <section className={styles.shell}>
          <section className={styles.managementPanel}>
            <div className={styles.panelHeader}>
              <div className={styles.pageTitleBlock}>
                <PageHelpHeading inset topic="registers"><h1>{category ? `MANAGE ${category.toUpperCase()} REGISTERS` : "MANAGE ASSET REGISTERS"}</h1></PageHelpHeading>
              </div>

              <div className={styles.toolbar} data-dealer={businessRegisters || undefined}>
                <label className={styles.searchWrap}>
                  <SearchIcon className={styles.searchIcon} />
                  <input
                    className={styles.searchInput}
                    data-tooltip="Find a register by business name, email, phone number or address."
                    data-tooltip-style="description"
                    value={registerSearchTerm}
                    onChange={(event) =>
                      setRegisterSearchTerm(event.target.value)
                    }
                    placeholder="Search by register, email, phone or address"
                  />
                  {registerSearchTerm.trim() ? (
                    <button
                      type="button"
                      className={styles.clearSearchButton}
                      data-tooltip="Clear the filter and show all registers."
                      data-tooltip-style="description"
                      onClick={() => setRegisterSearchTerm("")}
                      aria-label="Clear search"
                    >
                      ×
                    </button>
                  ) : null}
                </label>

                {businessRegisters && <button type="button" className={`${styles.secondaryButton} ${styles.toolbarPrimaryButton}`}
                  aria-haspopup="dialog" data-tooltip="Switch between My Business and Clients"
                  onClick={() => setSwitching(true)} disabled={Boolean(selectingRegisterId || uploadingRegisterLogoId)}>
                  <IconBase className={styles.buttonIcon}><path d="M4 7h16l-4-4M20 17H4l4 4"/></IconBase>
                  Switch registers
                </button>}
                <button
                  type="button"
                  className={`${styles.secondaryButton} ${styles.toolbarPrimaryButton} ${styles.topAddButton}`}
                  data-tooltip="Create a separate register for a farm, business or site."
                  data-tooltip-style="description"
                  onClick={openCreateModal}
                >
                  <PlusIcon className={styles.buttonIcon} />
                  <span>Add Register</span>
                </button>

                <button
                  type="button"
                  className={`${styles.primaryButton} ${styles.toolbarPrimaryButton} ${styles.topDownloadButton}`}
                  data-tooltip="Choose which registers to export as PDF or Excel."
                  data-tooltip-style="description"
                  onClick={() => openExportChoiceModal()}
                  disabled={isLoading || !registers.length}
                >
                  <DownloadIcon className={styles.buttonIcon} />
                  <span>Download</span>
                </button>
              </div>
            </div>

            {businessRegisters && !registerKind ? null : isLoading ? (
              <div className={styles.emptyState}>
                <strong>Loading asset registers...</strong>
              </div>
            ) : !registers.length ? (
              <div className={styles.emptyState}>
                <strong>No {category || "asset"} registers found yet.</strong>
                <span>{category ? `Add your first ${category} register.` : "Add your first register for the account."}</span>
                <button
                  type="button"
                  className={styles.primaryButton}
                  data-tooltip="Create a separate register for a farm, business or site."
                  data-tooltip-style="description"
                  onClick={openCreateModal}
                >
                  <PlusIcon className={styles.buttonIcon} />
                  <span>Add Register</span>
                </button>
              </div>
            ) : (
              <div className={styles.registerList}>
                {combinedRegister ? (
                  <article className={`${styles.registerCard} ${styles.combinedRegisterCard}`}>
                    <div className={styles.combinedRegisterGraphic} aria-hidden="true">
                      <RegisterListIcon />
                    </div>

                    <div className={styles.registerInfo}>
                      <div className={styles.registerTitleBlock}>
                        <h2>{combinedRegister.businessName}</h2>
                        <div className={styles.registerDetails}>
                          <span>One live book containing every asset register on this account.</span>
                        </div>
                      </div>

                      <div className={styles.statGrid}>
                        <div data-tooltip="Number of assets across all registers, including registers excluded from value totals." data-tooltip-style="description">
                          <span>Assets</span>
                          <strong>{combinedRegister.assetCount}</strong>
                        </div>
                        <div data-tooltip="Current value of assets that count towards combined totals." data-tooltip-style="description">
                          <span>Register value</span>
                          <strong>{vatMoney(combinedRegister.totalValue)}</strong>
                        </div>
                        <div data-tooltip="Replacement cost of assets that count towards combined totals." data-tooltip-style="description">
                          <span>Replacement value</span>
                          <strong>{vatMoney(combinedRegister.totalReplacementPrice)}</strong>
                        </div>
                      </div>
                    </div>

                    <div className={styles.registerAside}>
                      <div className={styles.badgeStack}>
                        <span className={styles.combinedBadge} data-tooltip="Includes assets from every register on this account.">All registers</span>
                      </div>
                      <div className={styles.unitActions}>
                        <button
                          type="button"
                          className={`${styles.unitButton} ${styles.openRegisterButton}`}
                          data-tooltip="View assets from every register together."
                          data-tooltip-style="description"
                          onClick={openCombinedRegister}
                        >
                          <OpenIcon className={styles.buttonIcon} />
                          <span>Open</span>
                        </button>
                        <button
                          type="button"
                          className={`${styles.unitButton} ${styles.manageUnitButton}`}
                          data-tooltip="Move assets between registers or create QR labels across registers."
                          data-tooltip-style="description"
                          onClick={() => openManagePanel(combinedRegister)}
                          disabled={isLoadingManagedAssets}
                        >
                          <GearIcon className={styles.buttonIcon} />
                          <span>Manage</span>
                        </button>
                        <button
                          type="button"
                          className={`${styles.unitButton} ${styles.combinedDownloadButton}`}
                          data-tooltip="Export all registers together as PDF or Excel."
                          data-tooltip-style="description"
                          onClick={openCombinedDownload}
                          disabled={isExporting}
                        >
                          <DownloadIcon className={styles.buttonIcon} />
                          <span>Download</span>
                        </button>
                      </div>
                    </div>
                  </article>
                ) : null}

                {visibleRegisters.map((register) => {
                  const isBusySelecting = selectingRegisterId === register.id;
                  const isBusyRemoving = removingRegisterId === register.id;
                  const isLogoUploading = uploadingRegisterLogoId === register.id;
                  const isLogoUploadDisabled = Boolean(uploadingRegisterLogoId) && !isLogoUploading;

                  return (
                    <article
                      key={register.id}
                      className={`${styles.registerCard} ${register.isSelected ? styles.registerCardSelected : ""}`}
                    >
                      <RegisterLogoBlock
                        register={register}
                        isUploading={isLogoUploading}
                        disabled={isLogoUploadDisabled || Boolean(removingRegisterId) || Boolean(selectingRegisterId)}
                        logoRevision={logoRevisions[register.id] ?? 0}
                        onUpload={handleCardLogoUpload}
                      />

                      <div className={styles.registerInfo}>
                        <div className={styles.registerTitleBlock}>
                          <h2>{register.businessName}</h2>{register.includeInCombinedTotals === false ? <small data-tooltip="This register keeps its own totals. Change this setting under Manage → Edit register.">Excluded from combined totals</small> : null}
                          <div className={styles.registerDetails}>
                            <RegisterContactDetails register={register} />
                          </div>
                        </div>

                        <div className={styles.statGrid}>
                          <div data-tooltip="Number of assets in this register." data-tooltip-style="description">
                            <span>Assets</span>
                            <strong>{register.assetCount}</strong>
                          </div>
                          <div data-tooltip="Current value of assets that count towards this register’s total." data-tooltip-style="description">
                            <span>Register value</span>
                            <strong>{vatMoney(register.totalValue)}</strong>
                          </div>
                          <div data-tooltip="Replacement cost of assets that count towards this register’s total." data-tooltip-style="description">
                            <span>Replacement value</span>
                            <strong>
                              {vatMoney(register.totalReplacementPrice)}
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className={styles.registerAside}>
                        <div className={styles.badgeStack}>
                          {register.isSelected ? (
                            <span className={styles.selectedBadge} data-tooltip="The register currently selected on this account.">
                              Selected
                            </span>
                          ) : null}
                          {register.isPrimary ? (
                            <span className={styles.primaryBadge} data-tooltip="The primary asset register for this account.">Primary</span>
                          ) : null}
                        </div>

                        <div className={styles.unitActions}>
                          <button
                            type="button"
                            className={`${styles.unitButton} ${styles.openRegisterButton}`}
                            data-tooltip="Open the assets in this register."
                            data-tooltip-style="description"
                            onClick={() => openRegister(register)}
                            disabled={isBusySelecting}
                          >
                            <OpenIcon className={styles.buttonIcon} />
                            <span>
                              {isBusySelecting ? "Opening..." : "Open"}
                            </span>
                          </button>
                          <button
                            type="button"
                            className={`${styles.unitButton} ${styles.manageUnitButton}`}
                            data-tooltip="Edit register details, move assets, create QR labels or export records."
                            data-tooltip-style="description"
                            onClick={() => openManagePanel(register)}
                            disabled={isLoadingManagedAssets}
                          >
                            <GearIcon className={styles.buttonIcon} />
                            <span>Manage</span>
                          </button>
                          <button
                            type="button"
                            className={`${styles.unitButton} ${styles.deleteUnitButton}`}
                            data-tooltip="Review this register and choose where its assets go before deletion."
                            data-tooltip-style="description"
                            onClick={() => openDeleteRegisterDialog(register)}
                            disabled={allRegisters.length <= 1 || isBusyRemoving}
                          >
                            <TrashIcon className={styles.buttonIcon} />
                            <span>
                              {isBusyRemoving ? "Deleting..." : "Delete"}
                            </span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}

                {showDisposedCard ? (
                  <article className={`${styles.registerCard} ${styles.disposedRegisterCard}`}>
                    <div className={`${styles.combinedRegisterGraphic} ${styles.disposedRegisterGraphic}`} aria-hidden="true">
                      <IconBase>
                        <rect x="3" y="3" width="18" height="5" rx="1.5" />
                        <path d="M5 8v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" />
                      </IconBase>
                    </div>
                    <div className={styles.registerInfo}>
                      <div className={styles.registerTitleBlock}>
                        <h2>{DISPOSED_REGISTER_NAME}</h2>
                        <div className={styles.registerDetails}>{category ? `Assets disposed of across ${category} registers.` : "Assets disposed of across this account’s registers."}</div>
                      </div>
                      <div className={styles.statGrid}>
                        <div><span>Disposed assets</span><strong>{disposedAssetCount ?? "Unavailable"}</strong></div>
                      </div>
                    </div>
                    {businessRegisters ? <button type="button"
                      className={`${styles.unitButton} ${styles.openRegisterButton} ${styles.disposedRegisterOpen}`}
                      onClick={()=>setShowDisposedPicker(true)}>
                      <OpenIcon className={styles.buttonIcon} />
                      <span>Open</span>
                    </button> : <a
                      className={`${styles.unitButton} ${styles.openRegisterButton} ${styles.disposedRegisterOpen}`}
                      href="/disposed-assets"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open Disposed Asset Register in a new tab"
                    >
                      <OpenIcon className={styles.buttonIcon} />
                      <span>Open</span>
                    </a>}
                  </article>
                ) : null}

                {!visibleRegisters.length && !showDisposedCard ? (
                  <div className={styles.emptyState}>
                    <strong>No individual asset register matches the search.</strong>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      data-tooltip="Clear the filter and show all registers."
                      data-tooltip-style="description"
                      onClick={() => setRegisterSearchTerm("")}
                    >
                      Clear search
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </section>
        </section>
      </main>

      {exportStep === "audience" ? (
        <AudiencePicker onClose={closeExportFlow} onSelect={audience => {
          setExportAudience(audience);
          setExportDate(new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" }));
          setExportStep(directExport ? "format" : "choice");
        }} />
      ) : isExportFlowOpen ? (
        <div
          className={`${styles.modalOverlay} ${styles.exportFlowOverlay} ${downloadStyles.backdrop}`} data-website-overlay
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-registers-title"
        >
          <section
            className={`${styles.modalCard} ${styles.accountRegisterModal} ${styles.exportFlowModal} ${
              exportStep === "choice" ? styles.exportChoiceModal : ""
            } ${
              exportStep === "format" ? styles.exportFormatModal : ""
            } ${
              exportStep === "single-picker" || exportStep === "combined-picker"
                ? styles.exportPickerModal
                : ""
            } ${exportStep === "single-picker" || exportStep === "combined-picker" ? "" : downloadStyles.dialog}`} data-download-dialog="true"
          >
            <div className={styles.modalHeader} data-download-header="true">
              <div>
                <h2 id="export-registers-title">{exportTitle}</h2>
                <p className={styles.modalIntro}>{audienceDisplayLabel(exportAudience)} · {exportIntro}</p>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                onClick={closeExportFlow}
                disabled={isExporting}
                aria-label="Close download asset registers modal"
                data-modal-close="true"
              >
                ×
              </button>
            </div>

            {exportStep === "choice" ? (
              <>
                <div className={`${styles.modalBody} ${styles.exportFlowBody}`} data-download-body="true">
                  <div className={styles.registerScopeGrid} role="group" aria-label="Registers to export">
                    <ScopeChoice
                      colour="green"
                      icon={<RegisterActionIcon action="all" />}
                      label={category ? `All ${category} registers` : "All registers"}
                      description={category ? `Include every ${category} register.` : "Include every register."}
                      onClick={openAllRegistersExport}
                      disabled={isExporting || !registers.length}
                    />
                    <ScopeChoice
                      colour="blue"
                      icon={<RegisterFolderIcon />}
                      label={category ? `One ${category} register` : "One register"}
                      description={category ? `Choose a single ${category} register.` : "Choose a single register."}
                      onClick={openSingleRegisterPicker}
                      disabled={isExporting || !registers.length}
                    />
                    {showCombinedRegister && (
                      <ScopeChoice
                        colour="purple"
                        icon={<RegisterActionIcon action="selected" />}
                        label="Selected registers"
                        description="Combine into one file."
                        onClick={openCombinedRegisterPicker}
                        disabled={isExporting || registers.length < 2}
                      />
                    )}
                  </div>
                </div>

                <div className={`${styles.modalFooter} ${styles.exportModalFooter}`} data-download-footer="true">
                  <button data-export-back type="button" className={styles.secondaryButton} onClick={goBackInExportFlow}>
                    Back
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={closeExportFlow}
                    disabled={isExporting}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : null}

            {exportStep === "single-picker" || exportStep === "combined-picker" ? (
              <>
                <div className={`${styles.modalBody} ${styles.exportFlowBody} ${styles.registerPickerBody}`} data-download-body="true">
                  <div className={styles.registerPickerControls}>
                    <div className={styles.registerPickerToolbar}>
                      <label className={styles.exportSearchWrap}>
                        <SearchIcon className={styles.searchIcon} />
                        <input
                          value={exportRegisterSearch}
                          aria-label="Search asset registers"
                          type="search"
                          onChange={(event) => setExportRegisterSearch(event.target.value)}
                          placeholder="Search registers..."
                        />
                      </label>
                      {!isSinglePicker && (
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={toggleVisibleRegisters}
                          disabled={!exportPickerRegisters.length || isExporting}
                        >
                          {allVisibleSelected ? "Deselect" : "Select"} {exportRegisterSearch.trim() ? "visible" : "all"}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className={styles.registerPickerList} role="region" aria-label="Asset registers" tabIndex={0}>
                    {exportPickerRegisters.length ? (
                      exportPickerRegisters.map((register) => {
                        const isSelected = selectedExportRegisterIds.includes(register.id);

                        return (
                          <button
                            key={register.id}
                            type="button"
                            className={`${styles.registerPickerRow} ${
                              isSelected ? styles.registerPickerRowSelected : ""
                            }`}
                            onClick={() =>
                              isSinglePicker
                                ? openSpecificRegisterExportModal(register)
                                : toggleCombinedRegister(register.id)
                            }
                            aria-pressed={isSelected}
                            disabled={isExporting}
                          >
                            <span className={styles.registerPickerCheckbox} data-single={isSinglePicker} aria-hidden="true">
                              {isSelected ? "✓" : ""}
                            </span>
                            <span className={styles.registerPickerInfo}>
                              <strong>{register.businessName}</strong>
                              <small>
                                {register.assetCount} asset{register.assetCount === 1 ? "" : "s"}
                              </small>
                            </span>

                            <span className={styles.registerPickerValue}>
                              <span>
                                <small>Register value</small>
                                <strong>{vatMoney(register.totalValue)}</strong>
                              </span>
                              <span>
                                <small>Replacement value</small>
                                <strong>{vatMoney(register.totalReplacementPrice)}</strong>
                              </span>
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <div className={styles.registerPickerNoResults}>
                        <strong>No asset registers match the search.</strong>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => setExportRegisterSearch("")}
                          disabled={isExporting}
                        >
                          Clear search
                        </button>
                      </div>
                    )}
                  </div>

                </div>

                <div className={`${styles.modalFooter} ${styles.exportModalFooter}`} data-download-footer="true">
                  <span className={styles.selectedCount} role="status">
                    {selectedExportRegisterCount} of {registers.length} selected
                  </span>
                  <button
                    type="button"
                    className={`${styles.secondaryButton} ${styles.assetActionBack}`}
                    onClick={goBackInExportFlow}
                    disabled={isExporting}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={closeExportFlow}
                    disabled={isExporting}
                  >
                    Cancel
                  </button>
                  {!isSinglePicker && <button
                    type="button"
                    className={`${styles.primaryButton} ${styles.exportNextButton}`}
                    onClick={continueRegisterPicker}
                    disabled={!canContinuePicker || isExporting}
                    data-download-primary="true"
                  >
                    Next
                  </button>}
                </div>
              </>
            ) : null}

            {exportStep === "format" ? (
              <>
                <div className={`${styles.modalBody} ${styles.exportSetupBody}`} data-download-body="true">
                  <label className={`${styles.field} ${styles.exportNameField}`}>
                    <span>Entity / report name</span>
                    <input
                      value={exportEntityName}
                      onChange={(event) => setExportEntityName(event.target.value)}
                      placeholder="Enter the entity or report name"
                      disabled={isExporting}
                    />
                  </label>

                  {exportAudience === "Accountant" && (
                    <label className={styles.field}>
                      <span>Reporting date</span>
                      <DateInput value={exportDate} onValueChange={setExportDate} disabled={isExporting} required />
                    </label>
                  )}
                  {exportAudience === "Owner" && (
                    <label className={styles.pdfVat}>
                      <input type="checkbox" checked={pdfIncludesVat} disabled={isExporting}
                        onChange={event => setPdfIncludesVat(event.target.checked)} />
                      Include VAT in PDF values
                    </label>
                  )}
                  {exportError && <p role="alert" className={styles.deleteWarning}>{exportError}</p>}
                  <ExportFormatCards disabled={isExporting} onChoose={format => void handleExportDownload(format)} />
                </div>

                <div className={`${styles.modalFooter} ${styles.exportModalFooter}`} data-download-footer="true">
                  <button data-export-back
                    type="button"
                    className={styles.secondaryButton}
                    onClick={goBackInExportFlow}
                    disabled={isExporting}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={closeExportFlow}
                    disabled={isExporting}
                  >
                    Cancel
                  </button>
                  {isExporting && <span role="status">Preparing export…</span>}
                </div>
              </>
            ) : null}
          </section>
        </div>
      ) : null}

      {managedRegister && showAssetActions && singleAsset ? (
        <div className={`${styles.modalOverlay} ${styles.manageModalOverlay}`} data-website-overlay
          role="dialog" aria-modal="true" aria-labelledby="manage-asset-title" aria-describedby="manage-asset-name">
          <section className={`${styles.modalCard} ${styles.accountRegisterModal} ${styles.qrLabelsModal} ${pickerStyles.modal}`}
            data-asset-choice-surface="true" data-asset-choice-modal="true">
            <div className={styles.modalHeader} data-asset-choice-header="true">
              <div>
                <h2 id="manage-asset-title" ref={actionTitleRef} tabIndex={-1}>Manage asset</h2>
                <p className={styles.modalIntro} id="manage-asset-name">{singleAsset.title}</p>
              </div>
              <button type="button" className={styles.closeButton} onClick={closeManagePanel}
                aria-label="Close manage asset modal" data-modal-close="true">×</button>
            </div>
            <div className={styles.registerActionGrid} role="group" aria-label="Asset actions">
              <ScopeChoice
                colour="green"
                icon={<RegisterActionIcon action="move" />}
                label="Move to another register"
                description="Transfer this asset to a different register."
                onClick={() => setIsChoosingDestination(true)}
              />
              <ScopeChoice
                colour="red"
                icon={<TrashIcon strokeWidth="1.8" />}
                label="Dispose / Delete"
                description="Record a disposal or delete this asset."
                onClick={reviewAssetOutcome}
                disabled={!singleAsset.registerId}
              />
            </div>
            <div className={`${styles.modalFooter} ${styles.exportModalFooter}`} data-asset-choice-footer="true">
              <button type="button" className={`${styles.secondaryButton} ${styles.assetActionBack}`} onClick={backToAssetSelection}>Back</button>
              <button type="button" className={styles.secondaryButton} onClick={closeManagePanel}>Cancel</button>
            </div>
          </section>
        </div>
      ) : null}

      {managedRegister && showManagePanel && !showMoveList ? (
        <div className={`${choice.page} ${choice.modalBackdrop} ${choice.maintenanceChoiceBackdrop}`}
          data-website-overlay data-dialog-initial-focus role="dialog" aria-modal="true"
          aria-labelledby="register-menu-title" style={{ zIndex: 26000 }}>
          <section className={`${choice.formModal} ${choice.maintenanceStepModal} ${choice.schedulingDialog} ${capture.captureDialog}`}
            data-bulk-choices={isManagingCombined ? undefined : true}
            data-three-choices={isManagingCombined ? true : undefined}>
            <header className={choice.modalHeader}>
              <div>
                <h2 ref={menuTitleRef} tabIndex={-1} id="register-menu-title">{managedRegister.businessName}</h2>
                <p>What would you like to do with {isManagingCombined ? "these registers" : "this register"}?</p>
              </div>
              <button type="button" className={`${account.modalCloseButton} ${account.passwordModalCloseButton}`}
                onClick={closeManagePanel} aria-label="Close register menu" data-modal-close="true"><span aria-hidden="true">×</span></button>
            </header>
            <div className={choice.modalDivider} />
            <div className={choice.maintenanceChoiceBody}>
              <WholeRowGrid className={`${choice.maintenanceChoiceGrid} ${capture.cards}`}>
                {!isManagingCombined && (
                  <button type="button" className={choice.maintenanceChoiceCard} data-tone="orange" onClick={openManagedEditModal}>
                    <span className={choice.maintenanceChoiceIcon}><EditIcon /></span>
                    <strong>Edit register</strong>
                    <small>Update business and contact details.</small>
                  </button>
                )}
                <button type="button" className={choice.maintenanceChoiceCard} data-tone="purple"
                  onClick={() => isManagingCombined ? openCombinedDownload() : openSpecificRegisterExportModal(managedRegister, true)}>
                  <span className={choice.maintenanceChoiceIcon}><DownloadIcon /></span>
                  <strong>Download</strong>
                  <small>{isManagingCombined ? "Download all registers together." : "Download a copy of this register."}</small>
                </button>
                <button type="button" className={choice.maintenanceChoiceCard} data-tone="green"
                  disabled={isLoadingQrAssets || isLoadingManagedAssets}
                  onClick={() => { void loadManagedAssets(managedRegister); void openQrModal(); }}>
                  <span className={choice.maintenanceChoiceIcon}><QrCodeIcon /></span>
                  <strong>QR Codes</strong>
                  <small>Create and print asset labels.</small>
                </button>
                <button type="button" className={choice.maintenanceChoiceCard} data-tone="blue"
                  disabled={isLoadingManagedAssets}
                  onClick={() => { setShowMoveList(true); void loadManagedAssets(managedRegister); }}>
                  <span className={choice.maintenanceChoiceIcon}><RegisterActionIcon action="move" /></span>
                  <strong>Move assets</strong>
                  <small>Move assets to another register.</small>
                </button>
              </WholeRowGrid>
            </div>
            <footer className={choice.modalFooter}>
              <button type="button" className={dialog.cancelAction} onClick={closeManagePanel}>Cancel</button>
            </footer>
          </section>
        </div>
      ) : null}

      {managedRegister && showManagePanel && showMoveList ? (
        <div
          className={`${styles.modalOverlay} ${styles.manageModalOverlay}`} data-website-overlay
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-register-title"
        >
          <section data-tooltip-boundary className={`${styles.modalCard} ${styles.accountRegisterModal} ${styles.manageModalCard}`}>
            <div className={styles.modalHeader}>
              <div>
                <h2 id="manage-register-title">
                  {managedRegister.businessName}
                </h2>
                <p className={styles.modalIntro}>
                  Select the assets you would like to move.
                </p>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                onClick={closeManagePanel}
                disabled={isSavingDetails || isMoving}
                aria-label="Close manage asset register modal"
                data-modal-close="true"
              >
                ×
              </button>
            </div>

            <div className={styles.manageWorkspace}>
              <div className={styles.manageActionPanel}>
                <label className={`${styles.searchWrap} ${styles.manageAssetSearchWrap}`}>
                  <SearchIcon className={styles.searchIcon} />
                  <input
                    className={styles.searchInput}
                    ref={assetSearchRef}
                    value={managedAssetSearchTerm}
                    onChange={(event) => setManagedAssetSearchTerm(event.target.value)}
                    placeholder="Search assets..."
                    aria-label="Search assets"
                  />
                  <span className={styles.manageAssetCount}>{visibleManagedAssets.length} asset{visibleManagedAssets.length === 1 ? "" : "s"}</span>
                  {managedAssetSearchTerm.trim() ? (
                    <button
                      type="button"
                      className={styles.clearSearchButton}
                      onClick={() => setManagedAssetSearchTerm("")}
                      aria-label="Clear asset search"
                    >
                      ×
                    </button>
                  ) : null}
                </label>
              </div>

              <div className={`${styles.assetMovePanel} ${styles.manageAssetScroller}`} data-asset-choice-surface="true" tabIndex={0} role="region" aria-label="Assets">
                {isLoadingManagedAssets ? (
                  <p className={styles.loading}>Loading assets...</p>
                ) : managedAssets.length ? (
                  visibleManagedAssets.length ? (
                    <div className={styles.assetMoveList}>
                      {visibleManagedAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        className={`${styles.assetMoveRow} ${styles.standardAssetChoice}`}
                        data-asset-choice-row="true"
                        role="checkbox"
                        aria-checked={selectedAssetIds.has(asset.id)}
                        aria-label={`Select ${asset.title}${asset.serialNumber ? `, ${asset.serialNumber}` : ""}`}
                        disabled={isMoving}
                        onClick={() => setSelectedAssetIds((current) => {
                          const next = new Set(current);
                          if (next.has(asset.id)) next.delete(asset.id);
                          else next.add(asset.id);
                          return next;
                        })}
                      >
                        <span className={styles.assetMoveCopy} data-asset-choice-copy="true">
                          <strong>{asset.title}</strong>
                          <small data-asset-choice-meta="true">
                            {registerAssetDetailLine(asset)}
                          </small>
                          <AssetPickerDetail>{assetKindLabel(asset)} · {methodLabel(asset.selectedMethod)}</AssetPickerDetail>
                          <AssetSerialNumber value={asset.serialNumber} />
                          {isManagingCombined ? <small className={styles.assetChoiceRegister}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="3" width="15" height="18" rx="2" /><path d="M5 7H3m2 5H3m2 5H3M9 7h7m-7 5h7m-7 5h4" /></svg>
                            <span>{asset.registerName || managedRegister.businessName}</span>
                          </small> : null}
                        </span>
                        <span className={styles.assetSelectionCheck} aria-hidden="true">{selectedAssetIds.has(asset.id) ? "✓" : ""}</span>
                      </button>
                    ))}
                    </div>
                  ) : (
                    <p className={styles.loading}>
                      No assets match the search in this register.
                    </p>
                  )
                ) : (
                  <p className={styles.loading}>
                    No assets saved in this register yet.
                  </p>
                )}


              </div>
              <div className={styles.moveSelectionBar}>
                <button type="button" className={styles.secondaryButton} onClick={returnToManageMenu}>Back</button>
                {managedAssets.length > 0 && <>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={isMoving || !visibleManagedAssets.length}
                    onClick={toggleVisibleAssetSelection}
                  >
                    {allVisibleAssetsSelected ? "Deselect all" : "Select all"}{managedAssetSearchTerm.trim() && " results"}
                  </button>
                  <strong aria-live="polite">{selectedAssetIds.size} selected</strong>
                  <button type="button" ref={moveTriggerRef} className={styles.primaryButton}
                    disabled={!selectedAssets.length || selectedAssets.length !== selectedAssetIds.size}
                    onClick={continueWithSelection}>
                    Next
                  </button>
                </>}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {isChoosingDestination && (managedRegister || deleteCandidateRegister) ? (
        <AddAssetRegisterPicker
          options={(deleteCandidateRegister ? deleteMoveTargets : moveRegisterOptions).map((register) => {
            const count = register.assetCount;
            const alreadyHere = isManagingCombined
              ? selectedAssets.filter((asset) => asset.registerId === register.id).length
              : 0;
            return {
              value: register.id,
              label: register.businessName,
              description: `${count} asset${count === 1 ? "" : "s"}${alreadyHere ? ` · ${alreadyHere} selected already here` : ""}`,
              searchText: registerExportSearchText(register),
              currentValueInclVat: summaryValueInclVat(register.totalValue),
            };
          })}
          description={deleteCandidateRegister
            ? `Choose where to move the assets from ${deleteCandidateRegister.businessName}.`
            : selectedAssets.length === 1 ? selectedAssets[0].title : `${selectedAssets.length} assets selected`}
          initialSelectedId={deleteCandidateRegister ? deleteTargetRegisterId : ""}
          confirmLabel={deleteCandidateRegister ? undefined : (id) => {
            if (isMoving) return "Moving...";
            const count = selectedAssets.filter((asset) => asset.registerId !== id).length;
            return `Move ${count} asset${count === 1 ? "" : "s"}`;
          }}
          selectionError={moveError}
          onClose={closeMoveDialog}
          onCreate={createRegister}
          busy={isCreating || isMoving}
          onSelect={(id) => {
            if (deleteCandidateRegister) {
              setDeleteTargetRegisterId(id);
              closeMoveDialog();
              setDeleteStep("move");
            } else {
              void handleMoveAssets(id);
            }
          }}
        />
      ) : null}

      {isQrModalOpen && managedRegister ? (
        <div
          className={`${styles.modalOverlay} ${styles.qrLabelsOverlay}`} data-website-overlay
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-labels-title"
        >
          <section
            className={`${styles.modalCard} ${styles.accountRegisterModal} ${styles.qrLabelsModal} ${pickerStyles.modal}`}
            data-asset-choice-surface="true"
            data-asset-choice-modal="true"
          >
            <div className={styles.modalHeader} data-asset-choice-header="true">
              <div>
                <h2 id="qr-labels-title" ref={qrTitleRef} tabIndex={-1} aria-describedby="qr-labels-instructions">Bulk QR Codes</h2>
                <p id="qr-labels-instructions" className={styles.modalIntro}>
                  {qrLayout
                    ? `Choose assets for ${qrLayout === "small-qr-25mm" ? "25 mm small labels" : "full labels"} · ${managedRegister.businessName}`
                    : "Which label size would you like to print?"}
                </p>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                onClick={cancelQrFlow}
                disabled={isGeneratingQrPdf}
                aria-label="Close Bulk QR Codes modal"
                data-modal-close="true"
              >
                ×
              </button>
            </div>

            <div className={`${styles.modalBody} ${styles.qrLabelsBody}`}>
              {!qrLayout ? (
                <div className={styles.registerActionGrid} role="group" aria-label="QR label size">
                  <ScopeChoice
                    colour="green"
                    icon={<QrCodeIcon strokeWidth="1.5" />}
                    label="25 mm small labels"
                    description="QR stickers with asset names."
                    onClick={() => setQrLayout("small-qr-25mm")}
                  />
                  <ScopeChoice
                    colour="blue"
                    icon={<LabelSheetIcon />}
                    label="Full labels"
                    description="10 plate labels per A4 page."
                    onClick={() => setQrLayout("full-labels-10-per-page")}
                  />
                </div>
              ) : (
                <>
                  <div className={styles.qrAssetToolbar} data-asset-choice-toolbar="true">
                    <label className={`${styles.searchWrap} ${styles.qrAssetSearchWrap}`}>
                      <SearchIcon className={styles.searchIcon} />
                      <input
                        className={styles.searchInput}
                        value={qrAssetSearch}
                        onChange={(event) => setQrAssetSearch(event.target.value)}
                        type="search"
                        aria-label="Search assets, QR codes or registers"
                        placeholder="Search assets, QR codes or registers..."
                        disabled={isLoadingQrAssets || isGeneratingQrPdf}
                      />
                    </label>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={selectVisibleQrAssets}
                      disabled={isLoadingQrAssets || isGeneratingQrPdf || !visibleQrAssets.some((asset) => asset.hasQr)}
                    >
                      Select all visible
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => setSelectedQrAssetIds([])}
                      disabled={isGeneratingQrPdf || !selectedQrAssetIds.length}
                    >
                      Clear
                    </button>
                  </div>

                  <div className={styles.qrAssetList} data-asset-choice-list="true">
                    {isLoadingQrAssets ? (
                      <div className={styles.qrAssetEmpty}>Loading QR Codes...</div>
                    ) : visibleQrAssets.length ? (
                      visibleQrAssets.map((asset) => {
                        const isSelected = selectedQrAssetIds.includes(asset.id);
                        const details = managedAssets.find((item) => item.id === asset.id);
                        return (
                          <label
                            key={asset.id}
                            className={`${styles.qrAssetRow} ${isSelected ? styles.qrAssetRowSelected : ""} ${!asset.hasQr ? styles.qrAssetRowDisabled : ""}`}
                            data-asset-choice-row="true"
                            data-asset-choice-selected={isSelected ? "true" : undefined}
                          >
                            <input
                              type="checkbox"
                              className={pickerStyles.checkbox}
                              checked={isSelected}
                              onChange={() => toggleQrAsset(asset.id)}
                              disabled={!asset.hasQr || isGeneratingQrPdf}
                            />
                            <span className={styles.qrAssetCopy} data-asset-choice-copy="true">
                              <strong>{asset.title}</strong>
                              {details ? <small data-asset-choice-meta="true">{registerAssetDetailLine(details)}</small> : null}
                              <AssetPickerDetail>{details ? `${assetKindLabel(details)} · ${methodLabel(details.selectedMethod)}` : asset.registerName}</AssetPickerDetail>
                              <AssetSerialNumber value={details?.serialNumber} />
                              <small className={styles.qrChoiceCode}>{asset.hasQr ? `QR: ${asset.plateLabel || asset.publicAssetCode}` : 'QR code not available'}{isManagingCombined ? ` · ${asset.registerName}` : ''}</small>
                            </span>
                            <span data-asset-choice-value="true"><span className={`${pickerStyles.select} ${pickerStyles.multi}`}><i aria-hidden="true">{isSelected ? '✓' : ''}</i><strong>{!asset.hasQr ? 'Unavailable' : isSelected ? 'Selected' : 'Select'}</strong></span></span>
                          </label>
                        );
                      })
                    ) : (
                      <div className={styles.qrAssetEmpty}>No assets match this search.</div>
                    )}
                  </div>

                  {qrError ? <p className={styles.exportValidation}>{qrError}</p> : null}
                </>
              )}
            </div>

            <div className={`${styles.modalFooter} ${styles.exportModalFooter}`} data-asset-choice-footer="true">
              {qrLayout ? (
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setQrLayout(null)}
                  disabled={isGeneratingQrPdf}
                >
                  Back
                </button>
              ) : (
                <button type="button" className={styles.secondaryButton} onClick={closeQrModal}>Back</button>
              )}
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={cancelQrFlow}
                disabled={isGeneratingQrPdf}
              >
                Cancel
              </button>
              {qrLayout && (
                <button
                  type="button"
                  className={styles.primaryButton}
                  data-asset-choice-action="primary"
                  onClick={() => void generateQrLabelsPdf()}
                  disabled={!qrLayout || isLoadingQrAssets || isGeneratingQrPdf || !selectedQrAssetIds.length}
                >
                  <DownloadIcon className={styles.buttonIcon} />
                  <span>{isGeneratingQrPdf ? "Preparing PDF..." : `Download ${selectedQrAssetIds.length || ""} PDF`}</span>
                </button>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {managedRegister && isEditDetailsModalOpen ? (
        <div
          className={`${styles.modalOverlay} ${styles.editDetailsOverlay}`} data-website-overlay
          role="dialog"
          aria-modal="true"
          data-hide-scrollbars
          aria-labelledby="edit-register-title"
        >
          <form
            className={`${styles.modalCard} ${styles.accountRegisterModal} ${styles.editDetailsModalCard}`}
            onSubmit={handleUpdateRegister}
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id="edit-register-title">Edit asset register</h2>
                <p className={styles.modalIntro}>
                  Update your register details and settings.
                </p>
              </div>
              <button
                type="button"
                className={styles.closeButton}
                onClick={closeManagePanel}
                disabled={isSavingDetails}
                aria-label="Close edit asset register modal"
                data-modal-close="true"
              >
                ×
              </button>
            </div>

            <div className={styles.formGrid}>
              <label className={styles.field}>
                <span>Business name</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="business" />
                  <input
                    value={editDraft.businessName}
                    onChange={(event) =>
                      applyEditDraftChange((current) => ({
                        ...current,
                        businessName: event.target.value,
                      }))
                    }
                    placeholder="Business name"
                    required
                  />
                </span>
              </label>

              <label className={styles.field}>
                <span>Email</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="email" />
                  <input
                    type="email"
                    value={editDraft.email}
                    onChange={(event) =>
                      applyEditDraftChange((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                    placeholder="Email"
                  />
                </span>
              </label>

              <label className={styles.field}>
                <span>Phone</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="phone" />
                  <input
                    type="tel"
                    value={editDraft.phone}
                    onChange={(event) =>
                      applyEditDraftChange((current) => ({
                        ...current,
                        phone: event.target.value,
                      }))
                    }
                    placeholder="Phone"
                  />
                </span>
              </label>

              <label className={styles.field}>
                <span>Address</span>
                <span className={styles.registerInputWithIcon}>
                  <SettingsDetailIcon name="location" />
                  <input type="text"
                    value={editDraft.addressLine1}
                    onChange={(event) =>
                      applyEditDraftChange((current) => ({
                        ...current,
                        addressLine1: event.target.value,
                      }))
                    }
                    placeholder="Address"
                  />
                </span>
              </label>
              {canChoosePrimary && (
                <ValueInclusionControl
                  combined
                  title="Primary register"
                  helperText="Default for new assets."
                  checked={managedRegister.isPrimary || makePrimary}
                  disabled={isSavingDetails || managedRegister.isPrimary}
                  onChange={checked => {
                    setMakePrimary(checked);
                    setManageSaveState("idle");
                  }}
                />
              )}
              <ValueInclusionControl
                combined
                helperText="Count both values in the totals."
                checked={editDraft.includeInCombinedTotals !== false}
                onChange={checked => applyEditDraftChange(current => ({ ...current, includeInCombinedTotals: checked }))}
                disabled={isSavingDetails}
              />
            </div>
            <div className={styles.modalFooter}>
              <button type="button" className={`${styles.modalCancelButton} ${styles.registerBack}`}
                onClick={closeManagedEditModal} disabled={isSavingDetails}>Back</button>
              <button
                type="button"
                className={styles.modalCancelButton}
                onClick={closeManagePanel}
                disabled={isSavingDetails}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`${styles.modalPrimaryButton} ${manageSaveState === "saved" ? styles.manageSaveButtonSaved : ""}`}
                disabled={isSavingDetails}
              >
                {isSavingDetails ? "Saving..." : manageSaveState === "saved" ? "Saved" : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {businessRegisters && showDisposedPicker && <BusinessRegisterDialog initialKind={registerKind} onClose={()=>setShowDisposedPicker(false)}/>}
      {isCreateModalOpen ? (
        <CreateAssetRegisterModal registerKind={registerKind} draft={createDraft} onChange={details => setCreateDraft(current => ({ ...current, ...details }))} onSubmit={handleCreateRegister} onClose={closeCreateModal} busy={isCreating} />
      ) : null}

      {deleteCandidateRegister && !isChoosingDestination ? (
        <div
          className={`${styles.modalOverlay} ${styles.deleteConfirmOverlay}`} data-website-overlay
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-register-title"
          aria-describedby="delete-register-copy"
        >
          <section className={`${styles.modalCard} ${styles.accountRegisterModal} ${styles.qrLabelsModal} ${pickerStyles.modal} ${styles.registerDeletion}`}
            data-asset-choice-surface="true" data-asset-choice-modal="true">
            <div className={styles.modalHeader} data-asset-choice-header="true">
              <div>
                <h2 id="delete-register-title" ref={deleteHeading} tabIndex={-1}>
                  {isFinalDelete ? "Permanently delete register?" : deleteStep === "intent" ? "Delete asset register?" : "Manage assets"}
                </h2>
                <p id="delete-register-copy" className={styles.modalIntro}>
                  {isFinalDelete ? <strong className={styles.deleteWarning}>This action cannot be undone.</strong>
                    : deleteStep === "intent" ? `Are you sure you want to delete ${deleteCandidateRegister.businessName}?`
                    : `What should happen to the ${deleteAssetsLabel} in ${deleteCandidateRegister.businessName}?`}
                </p>
              </div>
              <button type="button" className={styles.closeButton} onClick={closeDeleteRegisterDialog}
                aria-label="Close delete confirmation" disabled={Boolean(removingRegisterId)} data-modal-close="true">×</button>
            </div>
            {deleteStep === "choice" ? (
              <div className={styles.registerActionGrid} role="group" aria-label="Asset actions">
                <ScopeChoice colour="green" icon={<RegisterActionIcon action="move" />}
                  label="Move assets" description="Move to another register."
                  onClick={() => setIsChoosingDestination(true)} />
                <ScopeChoice colour="red" icon={<IconBase>
                  <rect x="3" y="3" width="18" height="5" rx="1.5" />
                  <path d="M5 8v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" />
                </IconBase>}
                  label="Dispose assets" description="Keep their history in Disposed Assets."
                  onClick={() => { setDeleteTargetRegisterId(""); setDeleteStep("dispose"); }} />
              </div>
            ) : (
              <div className={styles.deleteReview}>
                <div className={styles.deleteSummary}>
                  <RegisterFolderIcon />
                  <div><strong>{deleteCandidateRegister.businessName}</strong>
                    <div>{deleteAssetsLabel} · {vatMoney(deleteCandidateRegister.totalValue)} register value incl. VAT</div>
                  </div>
                </div>
                {isFinalDelete && <>
                  {deleteStep === "move" && <p>{deleteAssetsLabel} will move to <strong>{deleteDestination?.businessName}</strong>.</p>}
                  {deleteStep === "dispose" && <p>{deleteAssetsLabel} will be marked as disposed today under <strong>Other</strong>. Their history will remain in the Disposed Asset Register.</p>}
                  <label>Type <strong className={styles.deleteWarning}>DELETE</strong> to confirm
                    <input type="text" autoComplete="off" spellCheck={false} disabled={Boolean(removingRegisterId)}
                      value={confirmation} onChange={event => setConfirmation(event.target.value)} />
                  </label>
                  {deleteError && <p role="alert" className={styles.deleteWarning}>{deleteError}</p>}
                </>}
              </div>
            )}
            <div className={styles.modalFooter}>
              {deleteStep === "intent" ? <>
                <button type="button" className={styles.secondaryButton} onClick={closeDeleteRegisterDialog}>No</button>
                <button type="button" className={styles.primaryButton} onClick={() => setDeleteStep(deleteCount ? "choice" : "empty")}>Yes</button>
              </> : <>
                <button type="button" className={`${styles.secondaryButton} ${styles.registerBack}`}
                  onClick={backFromDelete} disabled={Boolean(removingRegisterId)}>Back</button>
                {isFinalDelete ? (
                  <button type="button" className={`${styles.primaryButton} ${styles.deleteConfirmButton}`}
                    onClick={() => void handleConfirmRemoveRegister()} disabled={!canDelete}>
                    {removingRegisterId ? "Deleting..." : "Delete register"}
                  </button>
                ) : <button type="button" className={styles.secondaryButton} onClick={closeDeleteRegisterDialog}>Cancel</button>}
              </>}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}

/** Same card grid and contact details as Manage Asset Registers. No active-register mutations. */
export function DisposedRegisters({registers}:{registers:(AssetRegisterSummary & {missingAmounts:number})[]}) {
  const [search,setSearch]=useState('');
  const query=search.trim().toLowerCase();
  const combined = {
    ...registers[0],id:'combined',businessName:'Combined Asset Registers',
    assetCount:registers.reduce((sum,row)=>sum+row.assetCount,0),
    totalValue:registers.reduce((sum,row)=>sum+Math.round(row.totalValue*100),0)/100,
    missingAmounts:registers.reduce((sum,row)=>sum+row.missingAmounts,0),
  };
  const visible=registers.filter(row=>[row.businessName,row.email,row.addressLine1,row.phone].some(field=>field?.toLowerCase().includes(query)));
  const cards=registers.length && !query ? [combined,...visible] : visible;
  return <main className={styles.page}>
    <AppHeader active="disposed-assets"/>
    <section className={styles.shell}><section className={styles.managementPanel}>
      <div className={styles.panelHeader}>
        <div className={styles.pageTitleBlock}>
          <PageHelpHeading inset topic="registers"><h1>Disposed asset registers</h1></PageHelpHeading>
          <p className={styles.vatNote}>Proceeds exclude VAT.</p>
        </div>
        <div className={styles.toolbar}>
          <label className={styles.searchWrap}>
            <SearchIcon className={styles.searchIcon}/>
            <input className={styles.searchInput} value={search} onChange={event=>setSearch(event.target.value)}
              placeholder="Search by register, email, phone or address" aria-label="Search disposed asset registers"/>
            {search && <button type="button" className={styles.clearSearchButton} onClick={()=>setSearch('')} aria-label="Clear search">×</button>}
          </label>
        </div>
      </div>
      <div className={styles.registerList}>
        {cards.map(row=>{
          const all=row===combined;
          const logo=visibleLogoUrls(row)[0];
          return <article key={row.id} className={styles.registerCard+' '+(all?styles.combinedRegisterCard:'')}>
            {all || !logo ? <div className={styles.combinedRegisterGraphic} aria-hidden="true"><RegisterListIcon/></div> :
              <div className={styles.registerLogoPanel}><div className={styles.registerLogoGrid+' '+styles.registerLogoGridSingle}>
                <div className={styles.registerLogoTile}><img src={logo} alt=""/></div>
              </div></div>}
            <div className={styles.registerInfo}>
              <div className={styles.registerTitleBlock}><h2>{row.businessName}</h2>
                <div className={styles.registerDetails}>{all ? 'Disposed assets across all registers.' : <RegisterContactDetails register={row}/>}</div>
              </div>
              <div className={styles.statGrid}>
                <div><span>Disposed assets</span><strong>{row.assetCount}</strong></div>
                <div><span>Proceeds excl. VAT</span><strong>{row.missingAmounts===row.assetCount?'Not recorded':disposalMoney(row.totalValue,false)}</strong></div>
              </div>
            </div>
            <div className={styles.registerAside}>
              <div className={styles.badgeStack}>{all?<span className={styles.combinedBadge}>All registers</span>:row.isPrimary?<span className={styles.primaryBadge}>Primary</span>:null}</div>
              <div className={styles.unitActions}>
                <a className={styles.unitButton+' '+styles.openRegisterButton} href={all?'/disposed-assets?scope=combined':'/disposed-assets?registerId='+encodeURIComponent(row.id)}>
                  <OpenIcon className={styles.buttonIcon}/><span>Open</span>
                </a>
              </div>
            </div>
          </article>;
        })}
        {!cards.length && <div className={styles.emptyState}>{query?'No registers match your search.':'Registers will appear here when you dispose of an asset.'}</div>}
      </div>
    </section></section>
  </main>;
}
