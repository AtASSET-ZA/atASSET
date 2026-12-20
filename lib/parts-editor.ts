import {
  parsePartsSnapshot, parsePartNumericValue,
  partsTableCsv,
  readPartsCsv,
  type PartColumns,
} from "./parts-network-csv";
export const PART_FIELDS = [
  "partNumber",
  "description",
  "quantity",
  "price",
  "brand",
] as const;
export const PART_LABELS = [
  "Part number",
  "Description",
  "Quantity",
  "Unit price",
  "Brand",
];
export const EDITOR_COLUMNS: PartColumns = {
  partNumber: 0,
  description: 1,
  quantity: 2,
  price: 3,
  brand: 4,
};
export const blankPart = () => ["", "", "", "", ""];
export function changePartNumber(value: string, change: {
  mode: "add" | "remove";
  prefix: string;
  suffix: string;
  trim: boolean;
}) {
  let number = change.trim ? value.trim() : value;
  if (change.mode === "add") {
    // Empty sheet rows must not become parts made only from a prefix or suffix.
    return number.trim() ? `${change.prefix}${number}${change.suffix}` : number;
  }
  if (change.prefix && number.startsWith(change.prefix)) number = number.slice(change.prefix.length);
  if (change.suffix && number.endsWith(change.suffix)) number = number.slice(0, -change.suffix.length);
  return number;
}
export function pastePartsCells(
  rows: string[][],
  text: string,
  row: number,
  column: number,
  width: number = PART_FIELDS.length,
  visibleColumns = Array.from({ length: width }, (_, i) => i),
) {
  // Spreadsheet clipboard data is TSV. Never interpret a comma in a part code as a separator.
  const cells = readPartsCsv(text, {
    delimiter: "\t",
    preserveEmptyRows: true,
  });
  if (row + cells.length > 20000) throw new Error("Use at most 20,000 parts.");
  const start = visibleColumns.indexOf(column);
  if (start < 0 || cells.some(c => start + c.length > visibleColumns.length))
    throw new Error(
      "These cells extend beyond the last visible column. Add columns or import a file to match the headings.",
    );
  const next = rows.map((r) => [...r]);
  while (next.length < row + cells.length) next.push(Array(width).fill(""));
  cells.forEach((r, i) =>
    r.forEach((value, j) => {
      next[row + i][visibleColumns[start + j]] = value;
    }),
  );
  return next;
}
export function partCellErrors(rows: string[][]) {
  const errors: Record<number, Record<number, string>> = {};
  const seen = new Map<string, number>();
  rows.forEach((row, i) => {
    if (row.every((v) => !v.trim())) return;
    row.forEach((value, col) => {
      if (col >= 5) { if (value.length > 500 || /[\x00-\x1f]/.test(value)) (errors[i] ||= {})[col] = "Use at most 500 characters on one line."; return; }
      const candidate = ["VALID", "", "1", "", ""];
      candidate[col] = value;
      try {
        parsePartsSnapshot(partsTableCsv([candidate]), EDITOR_COLUMNS, {
          hasHeader: false,
        });
      } catch (e) {
        (errors[i] ||= {})[col] = (e as Error).message.replace(/^Row 1: /, "");
      }
    });
    const key = row[0].trim().toUpperCase();
    if (key && seen.has(key)) {
      const message = `Duplicate part number ${row[0]}. Edit or remove a duplicate row.`;
      (errors[i] ||= {})[0] = message;
      (errors[seen.get(key)!] ||= {})[0] = message;
    } else if (key) seen.set(key, i);
  });
  return errors;
}
export function partRowErrors(rows: string[][]) {
  return Object.fromEntries(
    Object.entries(partCellErrors(rows)).map(([i, cells]) => [
      i,
      Object.values(cells)[0],
    ]),
  );
}
export const EXAMPLE_PARTS = [
  ["001234", "Oil filter", "4", "125.50", "Landini"],
  ["JD-5678", "Seal", "2", "", "John Deere"],
];

const names = new Map<string, string>();
for (const [field, values] of Object.entries({
  brand: {
    "John Deere": ["jd", "john deere"],
    "Massey Ferguson": ["mf", "massey ferguson"],
    "New Holland": ["nh", "new holland"],
    "Case IH": ["case ih", "caseih"],
  },
  condition: {
    New: ["new", "nuut"],
    Used: ["used", "second hand", "secondhand", "gebruik", "tweedehands"],
    Reconditioned: ["reconditioned", "rebuilt", "refurbished", "herbou", "opgeknap", "gerekondisioneer"],
  },
  type: {
    OEM: ["oem", "original equipment manufacturer"],
    Genuine: ["genuine", "genuine part", "oorspronklik", "eg"],
    Aftermarket: ["aftermarket", "after market", "namark"],
    Equivalent: ["equivalent", "replacement", "ekwivalent", "vervanging"],
  },
}))
  for (const [label, aliases] of Object.entries(values))
    for (const alias of aliases) names.set(field + ":" + alias, label);

export function partAlias(field: string, value: string) {
  return (
    names.get(field + ":" + value.trim().toLowerCase().replace(/[.-]/g, " ").replace(/\s+/g, " ").trim()) ??
    value
  );
}
export const partKey = (value: string) => value.trim().toUpperCase();
export const stockMoney = new Intl.NumberFormat("af-ZA", { style: "currency", currency: "ZAR" });
export function displayPartPrice(value: string) {
  if (!value.trim()) return "";
  try {
    return stockMoney.format(parsePartNumericValue(value, 1, "unit price"));
  } catch {
    return value;
  }
}
export type StockItem = {
  part_number: string;
  quantity: number;
  price: string | null;
  details?: Record<string, string>;
  brand?: string;
  has_photo?: boolean;
  dealer_id: string;
};
export type StockAction = "add" | "replace" | "skip";
export function sheetTotals(
  rows: string[][],
  errors: ReturnType<typeof partCellErrors>,
  existing: Map<string, StockItem>,
  choices: Map<string, StockAction>,
) {
  let units = 0,
    unpriced = 0,
    cents = BigInt(0),
    matched = 0,
    skipped = 0,
    pending = 0,
    added = 0;
  rows.forEach((row, i) => {
    const key = partKey(row[0]);
    if (!key || errors[i]) return;
    const old = existing.get(key);
    if (old) {
      matched++;
      if (!choices.has(key)) pending++;
      if (choices.get(key) === "skip") {
        skipped++;
        return;
      }
    } else added++;
    const qty = parsePartNumericValue(row[2], i + 1, "quantity");
    units += qty;
    const value = row[3]?.trim() || old?.price;
    if (!value) unpriced++;
    else cents += BigInt(Math.round(parsePartNumericValue(value, i + 1, "unit price") * 100)) * BigInt(qty);
  });
  const whole = (cents / BigInt(100)).toLocaleString("af-ZA");
  const value = "R " + whole + "," + String(cents % BigInt(100)).padStart(2, "0");
  return { units, unpriced, value, matched, skipped, pending, added };
}
