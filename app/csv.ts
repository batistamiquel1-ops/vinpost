import Papa from "papaparse";
import * as XLSX from "xlsx";
import { InventoryImportResult, Vehicle } from "./types";

type InventoryRow = Record<string, unknown>;

const makeNames = [
  "acura",
  "audi",
  "bmw",
  "buick",
  "cadillac",
  "chevrolet",
  "chevy",
  "chrysler",
  "dodge",
  "ford",
  "gmc",
  "honda",
  "hyundai",
  "infiniti",
  "jeep",
  "kia",
  "lexus",
  "lincoln",
  "mazda",
  "mercedes",
  "mercedes-benz",
  "mitsubishi",
  "nissan",
  "ram",
  "subaru",
  "tesla",
  "toyota",
  "volkswagen",
  "vw"
];

const aliases: Record<keyof Pick<
  Vehicle,
  | "year"
  | "make"
  | "model"
  | "trim"
  | "mileage"
  | "price"
  | "vin"
  | "stockNumber"
  | "exteriorColor"
  | "interiorColor"
  | "engine"
  | "transmission"
  | "drivetrain"
  | "fuelType"
  | "description"
  | "vehicleUrl"
  | "photoCount"
  | "internalLocation"
>, string[]> = {
  year: ["year"],
  make: ["make"],
  model: ["model", "model vin stock", "model vin stock#", "model/vin/stock#", "vehicle", "vehicle title"],
  trim: ["trim", "style"],
  mileage: ["mileage", "miles", "odometer", "odo"],
  price: ["price", "internet price", "sale price", "list price", "asking price"],
  vin: ["vin", "vin number"],
  stockNumber: ["stock number", "stock", "stock #", "stock#", "stock no", "stockno", "stock num", "stocknum"],
  exteriorColor: ["exterior color", "ext color", "color", "exterior"],
  interiorColor: ["interior color", "int color", "interior"],
  engine: ["engine"],
  transmission: ["transmission", "trans"],
  drivetrain: ["drivetrain", "drive train", "drive type"],
  fuelType: ["fuel type", "fuel"],
  description: ["vehicle description", "description", "comments", "details"],
  vehicleUrl: ["vehicle url", "url", "link", "vdp url", "vdp"],
  photoCount: ["photo count", "pic count", "piccount", "photos", "photo", "pics", "pictures", "image count"],
  internalLocation: ["location", "store location", "store", "lot", "dealer location"]
};

const headerHints = [
  "year",
  "model",
  "vin",
  "stock",
  "stock#",
  "odo",
  "mileage",
  "price",
  "age",
  "lead",
  "vdp",
  "location",
  "store"
];

const photoAliases = ["photo urls", "photo url", "image urls", "image url", "images", "picture urls", "picture url"];

function normalize(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[#/]/g, " ")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stringifyCell(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim();
}

function compactRow(row: unknown[]) {
  return row.map(stringifyCell);
}

function isBlankRow(row: string[]) {
  return row.every((cell) => !cell);
}

function rowText(row: string[]) {
  return row.filter(Boolean).join(" ");
}

function getValue(row: InventoryRow, key: keyof typeof aliases) {
  const normalizedRow = Object.fromEntries(Object.entries(row).map(([column, value]) => [normalize(column), stringifyCell(value)]));

  for (const alias of aliases[key]) {
    const value = normalizedRow[normalize(alias)];
    if (value) return value;
  }

  return "";
}

function getPhotos(row: InventoryRow) {
  const normalizedRow = Object.fromEntries(Object.entries(row).map(([column, value]) => [normalize(column), stringifyCell(value)]));
  const photoText = photoAliases.map((alias) => normalizedRow[normalize(alias)]).find(Boolean) ?? "";

  return photoText
    .split(/[\n,;|]+/)
    .map((url) => url.trim())
    .filter(Boolean);
}

function detectHeaderRow(rawRows: string[][]) {
  let bestIndex: number | null = null;
  let bestScore = 0;

  rawRows.forEach((row, index) => {
    const cells = row.map((cell) => normalize(cell)).filter(Boolean);
    const joined = cells.join(" ");
    const score =
      headerHints.filter((hint) => cells.some((cell) => cell === normalize(hint) || cell.includes(normalize(hint)))).length +
      (joined.includes("model") && joined.includes("vin") ? 2 : 0) +
      (joined.includes("stock") ? 1 : 0);

    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });

  if (bestIndex !== null && bestScore >= 2) return bestIndex;
  const firstNonBlank = rawRows.findIndex((row) => !isBlankRow(row));
  return firstNonBlank >= 0 ? firstNonBlank : null;
}

function dedupeHeaders(headers: string[]) {
  const counts = new Map<string, number>();

  return headers.map((header, index) => {
    const fallback = `Column ${index + 1}`;
    const clean = header || fallback;
    const count = counts.get(clean) ?? 0;
    counts.set(clean, count + 1);
    return count ? `${clean} ${count + 1}` : clean;
  });
}

function rawRowsToObjects(rawRows: string[][], headerIndex: number | null) {
  if (headerIndex === null) return [];

  const headers = dedupeHeaders(rawRows[headerIndex] ?? []);
  return rawRows.slice(headerIndex + 1).map((row) => {
    const record: InventoryRow = {};
    headers.forEach((header, index) => {
      record[header] = row[index] ?? "";
    });
    record.__rawText = rowText(row);
    return record;
  });
}

function findYear(text: string) {
  return text.match(/\b(20[0-2][0-9])\b/)?.[1] ?? "";
}

function findVin(text: string) {
  return text.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/)?.[0] ?? "";
}

function findStock(text: string) {
  const labeled = text.match(/\b(?:stock|stk|stock\s*#)\s*:?\s*#?\s*([A-Z0-9-]{3,18})\b/i)?.[1];
  if (labeled) return labeled;

  const candidates = text.match(/\b[A-Z]{0,3}\d[A-Z0-9-]{3,12}\b/gi) ?? [];
  return candidates.find((candidate) => candidate.length < 17 && !/^(20[0-2][0-9])$/.test(candidate)) ?? "";
}

function isVehicleLikeText(text: string) {
  const normalized = normalize(text);
  return makeNames.some((make) => normalized.includes(make)) || /\b(car|truck|suv|sedan|coupe|van|awd|fwd|rwd|4wd)\b/i.test(text);
}

function isFooterRow(text: string) {
  return /\b(total|summary|subtotal|average|footer|inventory count|records found|page \d+)\b/i.test(text);
}

function parsePhotoCount(value: string) {
  const parsed = Number(value.replace(/[^\d]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function cleanNumberText(value: string) {
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) return "";
  return String(Math.round(parsed));
}

function cleanVehicleTitle(text: string, year: string, vin: string, stockNumber: string) {
  return text
    .replace(vin, "")
    .replace(stockNumber, "")
    .replace(/\b(?:stock|stk|vin|odo|odometer|price|age|lead|vdp)\b\s*:?\s*#?/gi, "")
    .replace(/\$[\d,]+(?:\.\d{2})?/g, "")
    .replace(/\b\d{1,3},\d{3}\b/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(new RegExp(`^${year}\\s*`, "i"), "");
}

function splitTitle(titleText: string, year: string) {
  const parts = titleText.split(/\s+/).filter(Boolean);
  const makeIndex = parts.findIndex((part) => makeNames.includes(part.toLowerCase()));
  const startIndex = makeIndex >= 0 ? makeIndex : 0;
  const relevant = parts.slice(startIndex);

  return {
    year,
    make: relevant[0] ?? "",
    model: relevant[1] ?? "",
    trim: relevant.slice(2).join(" ")
  };
}

function shouldImportRow(row: InventoryRow) {
  const text = stringifyCell(row.__rawText) || Object.values(row).map(stringifyCell).join(" ");
  if (!text || isFooterRow(text)) return false;

  return Object.entries(row)
    .filter(([key]) => key !== "__rawText")
    .some(([, value]) => Boolean(stringifyCell(value)));
}

function rowsToVehicles(rows: InventoryRow[]) {
  const now = new Date().toISOString();

  return rows.filter(shouldImportRow).map((row, index) => {
    const combinedText = stringifyCell(row.__rawText) || Object.values(row).map(stringifyCell).join(" ");
    const vin = getValue(row, "vin") || findVin(combinedText);
    const stockNumber = getValue(row, "stockNumber") || findStock(combinedText);
    const year = getValue(row, "year") || findYear(combinedText);
    const titleCell = getValue(row, "model") || combinedText;
    const cleanTitle = cleanVehicleTitle(titleCell, year, vin, stockNumber);
    const titleParts = getValue(row, "model")
      ? { year, make: "", model: cleanTitle, trim: "" }
      : splitTitle(cleanTitle, year);
    const photoUrls = getPhotos(row);
    const parsedPhotoCount = parsePhotoCount(getValue(row, "photoCount"));
    const photoCount = parsedPhotoCount || photoUrls.length;

    const vehicle: Vehicle = {
      id: crypto.randomUUID(),
      year: titleParts.year,
      make: getValue(row, "make") || titleParts.make,
      model: titleParts.model,
      trim: getValue(row, "trim") || titleParts.trim,
      mileage: cleanNumberText(getValue(row, "mileage")),
      price: cleanNumberText(getValue(row, "price")),
      vin,
      stockNumber,
      exteriorColor: getValue(row, "exteriorColor"),
      interiorColor: getValue(row, "interiorColor"),
      engine: getValue(row, "engine"),
      transmission: getValue(row, "transmission"),
      drivetrain: getValue(row, "drivetrain"),
      fuelType: getValue(row, "fuelType"),
      description: getValue(row, "description"),
      vehicleUrl: getValue(row, "vehicleUrl"),
      photoUrls,
      photoCount,
      internalLocation: getValue(row, "internalLocation"),
      uploadedPhotos: [],
      status: photoCount > 0 ? "Not posted" : "Needs photos",
      personalPosted: false,
      businessPosted: false,
      postText: "",
      generationCount: index,
      lastUpdated: now
    };

    return vehicle;
  });
}

function buildResult(file: File, worksheetName: string, rawRows: string[][]): InventoryImportResult {
  const headerIndex = detectHeaderRow(rawRows);
  const detectedColumns = headerIndex === null ? [] : dedupeHeaders(rawRows[headerIndex] ?? []).filter(Boolean);
  const rowObjects = rawRowsToObjects(rawRows, headerIndex);
  const vehicles = rowsToVehicles(rowObjects);

  return {
    vehicles,
    debug: {
      fileName: file.name,
      worksheetName,
      totalRawRows: rawRows.length,
      rawPreviewRows: rawRows.slice(0, 10),
      detectedHeaderRow: headerIndex === null ? null : headerIndex + 1,
      detectedColumns,
      message: vehicles.length
        ? `Imported ${vehicles.length} vehicles from VINCUE.`
        : "No vehicles imported. Raw rows were found, but no vehicle rows matched."
    }
  };
}

function parseCsv(file: File): Promise<InventoryImportResult> {
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      skipEmptyLines: false,
      complete: (result) => {
        const rawRows = result.data.map((row) => compactRow(row));
        resolve(buildResult(file, "CSV", rawRows));
      },
      error: (error) => reject(error)
    });
  });
}

async function parseExcel(file: File): Promise<InventoryImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
  const firstSheetName = workbook.SheetNames[0] ?? "First worksheet";

  if (!workbook.SheetNames[0]) {
    return buildResult(file, firstSheetName, []);
  }

  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: "",
    blankrows: true,
    raw: false
  }).map((row) => compactRow(row));

  return buildResult(file, firstSheetName, rawRows);
}

export function parseInventoryFile(file: File): Promise<InventoryImportResult> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    return parseExcel(file);
  }

  return parseCsv(file);
}
