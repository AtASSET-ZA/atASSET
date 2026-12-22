export const interests = [
  "Hire",
  "Contracting",
  "Purchase offers",
  "General enquiries",
] as const;
export type Interest = (typeof interests)[number];
export type ListingChange = {
  ids: string[];
  visible?: boolean;
  publicPreview?: boolean;
  interests?: Interest[];
  interestChanges?: Partial<Record<Interest, boolean>>;
};

export function validChange(input: unknown): input is ListingChange {
  if (!input || typeof input !== "object") return false;
  const change = input as ListingChange;
  const patch = change.interestChanges;
  if (patch !== undefined && (
    change.interests !== undefined || !patch || typeof patch !== "object" ||
    Array.isArray(patch) || !Object.keys(patch).length ||
    !Object.entries(patch).every(([key, value]) =>
      interests.includes(key as Interest) && typeof value === "boolean")
  )) return false;
  return (
    Array.isArray(change.ids) &&
    change.ids.length > 0 &&
    change.ids.every(
      (id) =>
        typeof id === "string" &&
        /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id),
    ) &&
    new Set(change.ids.map(id => id.toLowerCase())).size === change.ids.length &&
    (change.publicPreview === undefined ||
      typeof change.publicPreview === "boolean") &&
    (change.publicPreview !== undefined ||
      change.visible !== undefined ||
      change.interests !== undefined || patch !== undefined) &&
    (change.visible === undefined || typeof change.visible === "boolean") &&
    (change.interests === undefined ||
      (Array.isArray(change.interests) &&
        change.interests.every((value) => interests.includes(value)) &&
        new Set(change.interests).size === change.interests.length))
  );
}
