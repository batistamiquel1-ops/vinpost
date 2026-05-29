import { Vehicle } from "@/app/types";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function supabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function vehicleTitle(vehicle: Vehicle) {
  return [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(" ");
}

function rowTitle(row: Record<string, unknown>) {
  const year = String(row.year ?? "");
  const title = String(row.title ?? "");
  return title.replace(new RegExp(`^${year}\\s*`, "i"), "").trim();
}

export function vehicleToRow(vehicle: Vehicle) {
  return {
    id: vehicle.id,
    year: vehicle.year,
    title: vehicleTitle(vehicle),
    vin: vehicle.vin,
    stockNumber: vehicle.stockNumber,
    price: vehicle.price,
    mileage: vehicle.mileage,
    photoCount: vehicle.photoCount,
    listingUrl: vehicle.vehicleUrl,
    imageUrls: vehicle.photoUrls,
    postingStatus: vehicle.status,
    generatedCaption: vehicle.postText,
    internalLocation: vehicle.internalLocation,
    updatedAt: new Date().toISOString()
  };
}

export function rowToVehicle(row: Record<string, unknown>, index: number): Vehicle {
  return {
    id: String(row.id ?? crypto.randomUUID()),
    year: String(row.year ?? ""),
    make: "",
    model: rowTitle(row),
    trim: "",
    mileage: String(row.mileage ?? ""),
    price: String(row.price ?? ""),
    vin: String(row.vin ?? ""),
    stockNumber: String(row.stockNumber ?? ""),
    exteriorColor: "",
    interiorColor: "",
    engine: "",
    transmission: "",
    drivetrain: "",
    fuelType: "",
    description: "",
    vehicleUrl: String(row.listingUrl ?? ""),
    photoUrls: Array.isArray(row.imageUrls) ? row.imageUrls.map(String) : [],
    photoCount: Number(row.photoCount ?? 0),
    internalLocation: String(row.internalLocation ?? ""),
    uploadedPhotos: [],
    status: String(row.postingStatus ?? "Not posted") as Vehicle["status"],
    personalPosted: ["Posted to personal page", "Posted to both"].includes(String(row.postingStatus ?? "")),
    businessPosted: ["Posted to business page", "Posted to both"].includes(String(row.postingStatus ?? "")),
    postText: String(row.generatedCaption ?? ""),
    generationCount: index,
    lastUpdated: String(row.updatedAt ?? row.createdAt ?? new Date().toISOString())
  };
}

export async function supabaseRequest(path: string, init: RequestInit = {}) {
  if (!supabaseConfigured()) {
    return {
      ok: false,
      configured: false,
      status: 503,
      data: null,
      error: "Supabase environment variables are missing."
    };
  }

  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_KEY as string,
      authorization: `Bearer ${SUPABASE_KEY}`,
      "content-type": "application/json",
      prefer: "return=representation",
      ...(init.headers ?? {})
    },
    cache: "no-store"
  });
  const text = await response.text();
  let data: unknown = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  return {
    ok: response.ok,
    configured: true,
    status: response.status,
    data,
    error: response.ok ? "" : typeof data === "string" ? data : "Supabase request failed."
  };
}
