"use client";

import { PostingStatus, Vehicle } from "./types";

const STORAGE_KEY = "vinpost.inventory.v1";
const LEGACY_STORAGE_KEY = "shiftly.inventory.v1";
const VALID_STATUSES = new Set([
  "Not posted",
  "Needs photos",
  "Needs review",
  "Ready to post",
  "Posted to personal page",
  "Posted to business page",
  "Posted to both"
]);

export function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value || value === "undefined" || !value.trim()) return fallback;

  try {
    const parsed = JSON.parse(value);
    return parsed === undefined || parsed === null ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

function text(value: unknown) {
  return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}

function textArray(value: unknown) {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

function numberValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(text(value).replace(/[^\d]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeVehicle(value: unknown, index: number): Vehicle | null {
  if (!value || typeof value !== "object") return null;

  const record = value as Partial<Vehicle>;
  const photoUrls = textArray(record.photoUrls);
  const uploadedPhotos = textArray(record.uploadedPhotos);
  const photoCount = numberValue(record.photoCount) || photoUrls.length || uploadedPhotos.length;
  const savedStatus = text(record.status);
  const status: PostingStatus = VALID_STATUSES.has(savedStatus)
    ? (savedStatus as PostingStatus)
    : photoCount > 0
      ? "Not posted"
      : "Needs photos";

  return {
    id: text(record.id) || crypto.randomUUID(),
    year: text(record.year),
    make: text(record.make),
    model: text(record.model),
    trim: text(record.trim),
    mileage: text(record.mileage),
    price: text(record.price),
    vin: text(record.vin),
    stockNumber: text(record.stockNumber),
    exteriorColor: text(record.exteriorColor),
    interiorColor: text(record.interiorColor),
    engine: text(record.engine),
    transmission: text(record.transmission),
    drivetrain: text(record.drivetrain),
    fuelType: text(record.fuelType),
    description: text(record.description),
    vehicleUrl: text(record.vehicleUrl),
    photoUrls,
    photoCount,
    internalLocation: text(record.internalLocation),
    uploadedPhotos,
    status,
    personalPosted: Boolean(record.personalPosted),
    businessPosted: Boolean(record.businessPosted),
    postText: text(record.postText),
    generationCount: typeof record.generationCount === "number" ? record.generationCount : index,
    lastUpdated: text(record.lastUpdated) || new Date().toISOString()
  };
}

function resetStorage() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore storage permission errors and fall back to an empty in-memory list.
  }
}

export function loadVehicles(): Vehicle[] {
  if (typeof window === "undefined") return [];

  try {
    const primaryParsed = safeJsonParse<unknown>(window.localStorage.getItem(STORAGE_KEY), []);
    const legacyParsed = safeJsonParse<unknown>(window.localStorage.getItem(LEGACY_STORAGE_KEY), []);
    const primaryList = Array.isArray(primaryParsed) ? primaryParsed : [];
    const legacyList = Array.isArray(legacyParsed) ? legacyParsed : [];
    const parsed = primaryList.length ? primaryList : legacyList;

    if (!Array.isArray(parsed)) {
      resetStorage();
      return [];
    }

    const vehicles = parsed
      .map((vehicle, index) => normalizeVehicle(vehicle, index))
      .filter((vehicle): vehicle is Vehicle => Boolean(vehicle));

    if (vehicles.length !== parsed.length) {
      saveVehicles(vehicles);
    }

    return vehicles;
  } catch {
    resetStorage();
    return [];
  }
}

export function supabaseEnvPresent() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

async function readJson<T>(response: Response, fallback: T): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    return fallback;
  }
}

export async function loadSharedVehicles() {
  if (!supabaseEnvPresent()) {
    return {
      vehicles: loadVehicles(),
      usingSupabase: false,
      setupMessage: "Supabase is not configured. VinPost is using local browser storage for this device."
    };
  }

  try {
    const response = await fetch("/api/vehicles", { cache: "no-store" });
    const result = await readJson<{ ok?: boolean; configured?: boolean; vehicles?: Vehicle[]; error?: string }>(response, {});

    if (!response.ok || result.ok === false) {
      return {
        vehicles: loadVehicles(),
        usingSupabase: false,
        setupMessage: result.error || "Supabase could not be reached. VinPost is using local browser storage for this device."
      };
    }

    const vehicles = Array.isArray(result.vehicles) ? result.vehicles : [];
    saveVehicles(vehicles);
    return {
      vehicles,
      usingSupabase: true,
      setupMessage: ""
    };
  } catch {
    return {
      vehicles: loadVehicles(),
      usingSupabase: false,
      setupMessage: "Supabase could not be reached. VinPost is using local browser storage for this device."
    };
  }
}

export function saveVehicles(vehicles: Vehicle[]) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.isArray(vehicles) ? vehicles : []));
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Storage can fail in private mode or when full. The app should keep running.
  }
}

export async function saveSharedVehicles(vehicles: Vehicle[]) {
  saveVehicles(vehicles);

  if (!supabaseEnvPresent()) return;

  try {
    await fetch("/api/vehicles", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({ vehicles })
    });
  } catch {
    // Local fallback already saved the change.
  }
}

export async function clearSavedInventory() {
  if (typeof window === "undefined") return;
  resetStorage();

  if (!supabaseEnvPresent()) return;

  try {
    await fetch("/api/vehicles", { method: "DELETE" });
  } catch {
    // Local fallback already cleared the change.
  }
}
