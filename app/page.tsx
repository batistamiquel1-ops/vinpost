"use client";

import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  Clipboard,
  FileUp,
  ImagePlus,
  MessageSquareText,
  RefreshCw,
  Search,
  Store,
  TextCursorInput,
  Trash2,
  UserCheck
} from "lucide-react";
import { parseInventoryFile } from "./csv";
import { generatePost } from "./postGenerator";
import { clearSavedInventory, loadSharedVehicles, saveSharedVehicles } from "./storage";
import { DashboardCounts, ImportDebugInfo, PostingStatus, Vehicle } from "./types";

const statusStyles: Record<PostingStatus, string> = {
  "Not posted": "bg-slate-100 text-slate-700 ring-slate-200",
  "Needs photos": "bg-amber-100 text-amber-800 ring-amber-200",
  "Needs review": "bg-rose-100 text-rose-800 ring-rose-200",
  "Ready to post": "bg-teal-100 text-teal-800 ring-teal-200",
  "Posted to personal page": "bg-blue-100 text-blue-800 ring-blue-200",
  "Posted to business page": "bg-indigo-100 text-indigo-800 ring-indigo-200",
  "Posted to both": "bg-emerald-100 text-emerald-800 ring-emerald-200"
};

function vehicleTitle(vehicle: Vehicle) {
  return [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(" ") || "Untitled vehicle";
}

function hasPhoto(vehicle: Vehicle) {
  return Number(vehicle.photoCount) > 0;
}

function formatDate(value: string) {
  if (!value) return "Just now";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Just now";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

function formatTableMiles(value: string) {
  const cleaned = value.replace(/[^\d]/g, "");
  if (!cleaned) return "";
  return `${new Intl.NumberFormat("en-US").format(Number(cleaned))} miles`;
}

function formatTablePrice(value: string) {
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const price = Number(cleaned);
  if (!Number.isFinite(price) || price <= 0) return "";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(price);
}

async function copyTextToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the textarea fallback when browser permission blocks clipboard access.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.includes("application/json") || text.trim().startsWith("<")) {
    throw new Error("Photo lookup failed — server returned HTML instead of JSON.");
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Photo lookup failed — server returned HTML instead of JSON.");
  }
}

function applyStatus(vehicle: Vehicle, status: PostingStatus): Vehicle {
  const next: Vehicle = {
    ...vehicle,
    status,
    lastUpdated: new Date().toISOString()
  };

  if (status === "Posted to personal page") next.personalPosted = true;
  if (status === "Posted to business page") next.businessPosted = true;
  if (status === "Not posted" || status === "Needs review" || status === "Needs photos" || status === "Ready to post") {
    next.personalPosted = false;
    next.businessPosted = false;
  }

  if (next.personalPosted && next.businessPosted) next.status = "Posted to both";
  if (!hasPhoto(next) && next.status === "Ready to post") next.status = "Needs photos";

  return next;
}

export default function Home() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [query, setQuery] = useState("");
  const [copyLabel, setCopyLabel] = useState("Copy post");
  const [storageReady, setStorageReady] = useState(false);
  const [importDebug, setImportDebug] = useState<ImportDebugInfo | null>(null);
  const [showImportPreview, setShowImportPreview] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [setupMessage, setSetupMessage] = useState("");
  const [usingSupabase, setUsingSupabase] = useState(false);
  const [captionMessage, setCaptionMessage] = useState("");
  const [manualPhotoUrls, setManualPhotoUrls] = useState("");
  const [photoMessage, setPhotoMessage] = useState("");
  const [photoFetchLog, setPhotoFetchLog] = useState("");
  const [isFetchingPhotos, setIsFetchingPhotos] = useState(false);
  const [isFindingListing, setIsFindingListing] = useState(false);
  const [listingMessage, setListingMessage] = useState("");
  const [isBatchFinding, setIsBatchFinding] = useState(false);
  const [photoPanel, setPhotoPanel] = useState<"none" | "listing" | "images">("none");
  const [mode, setMode] = useState<"dashboard" | "post" | "admin">("dashboard");
  const [postView, setPostView] = useState<"list" | "prepare">("list");
  const captionRef = useRef<HTMLTextAreaElement | null>(null);
  const autoPhotoLookupIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    let mounted = true;

    loadSharedVehicles().then((result) => {
      if (!mounted) return;
      setVehicles(result.vehicles);
      setSelectedId(result.vehicles[0]?.id ?? "");
      setSetupMessage(result.setupMessage);
      setUsingSupabase(result.usingSupabase);
      setStorageReady(true);
    });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    saveSharedVehicles(vehicles);
  }, [storageReady, vehicles]);

  const selected = vehicles.find((vehicle) => vehicle.id === selectedId) ?? vehicles[0];

  useEffect(() => {
    if (!selected || !storageReady) return;
    setPhotoPanel("none");
    setManualPhotoUrls("");
    setListingMessage("");
    setPhotoMessage("");
    setPhotoFetchLog("");

    if (selected.photoCount <= 0) return;
    if ((selected.photoUrls?.length ?? 0) > 0 || (selected.uploadedPhotos?.length ?? 0) > 0) return;
    if (autoPhotoLookupIds.current.has(selected.id)) return;

    autoPhotoLookupIds.current.add(selected.id);
    setListingMessage("Looking for listing…");

    handleFindListing(selected, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, storageReady]);

  const counts: DashboardCounts = useMemo(
    () => ({
      total: vehicles.length,
      ready: vehicles.filter((vehicle) => vehicle.photoCount > 0).length,
      needsPhotos: vehicles.filter((vehicle) => !vehicle.photoCount || vehicle.photoCount <= 0).length,
      needsReview: vehicles.filter((vehicle) => vehicle.status === "Needs review").length,
      personal: vehicles.filter((vehicle) => vehicle.personalPosted).length,
      business: vehicles.filter((vehicle) => vehicle.businessPosted).length,
      notPosted: vehicles.filter((vehicle) => vehicle.status === "Not posted").length
    }),
    [vehicles]
  );

  const filteredVehicles = vehicles.filter((vehicle) => {
    const haystack = [vehicleTitle(vehicle), vehicle.vin, vehicle.stockNumber, vehicle.status].join(" ").toLowerCase();
    return haystack.includes(query.toLowerCase());
  });
  const postVehicles = vehicles.filter(
    (vehicle) =>
      vehicle.photoCount > 0 &&
      ["Ready to post", "Not posted", "Needs review"].includes(vehicle.status)
  );

  function updateVehicle(id: string, updater: (vehicle: Vehicle) => Vehicle) {
    setVehicles((current) => current.map((vehicle) => (vehicle.id === id ? updater(vehicle) : vehicle)));
  }

  async function handleInventoryUpload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setImportMessage("Importing...");

    try {
      const result = await parseInventoryFile(file);
      const importedCount = result.vehicles.length;

      setImportDebug(result.debug);
      setShowImportPreview(importedCount === 0);

      if (importedCount > 0) {
        setVehicles(result.vehicles);
        setSelectedId(result.vehicles[0]?.id ?? "");
        setImportMessage(`Imported ${importedCount} vehicles`);
        setMode("dashboard");
      } else {
        setImportMessage(`${result.debug.message} Existing inventory was kept.`);
      }
    } catch (error) {
      setImportMessage(error instanceof Error ? `Import failed: ${error.message}. Existing inventory was kept.` : "Import failed. Existing inventory was kept.");
      setShowImportPreview(false);
    } finally {
      input.value = "";
      setIsImporting(false);
    }
  }

  function handleGenerate(vehicle: Vehicle) {
    updateVehicle(vehicle.id, (current) => {
      const next = {
        ...current,
        generationCount: current.generationCount + 1,
        lastUpdated: new Date().toISOString()
      };

      return {
        ...next,
        postText: generatePost(next)
      };
    });
  }

  function handlePreparePost(vehicle: Vehicle) {
    setSelectedId(vehicle.id);
    setMode("post");
    setPostView("prepare");

    if (!vehicle.postText) {
      updateVehicle(vehicle.id, (current) => ({
        ...current,
        generationCount: current.generationCount + 1,
        postText: generatePost({ ...current, generationCount: current.generationCount + 1 }),
        lastUpdated: new Date().toISOString()
      }));
    }
  }

  async function handleCopy(vehicle: Vehicle) {
    const text = vehicle.postText || generatePost(vehicle);
    if (!vehicle.postText) {
      updateVehicle(vehicle.id, (current) => ({ ...current, postText: text }));
    }

    const copied = await copyTextToClipboard(text);
    setCopyLabel(copied ? "Caption copied." : "Copy failed — select the caption text manually.");
    setCaptionMessage(copied ? "Caption copied." : "Copy failed — select the caption text manually.");

    if (copied) {
      window.setTimeout(() => setCopyLabel("Copy post"), 1800);
    }
  }

  function handleSelectCaption(vehicle: Vehicle) {
    const text = vehicle.postText || generatePost(vehicle);
    if (!vehicle.postText) {
      updateVehicle(vehicle.id, (current) => ({ ...current, postText: text }));
    }

    window.requestAnimationFrame(() => {
      const captionBox = captionRef.current;
      if (!captionBox) return;

      captionBox.value = text;
      captionBox.focus();
      captionBox.select();
      setCaptionMessage("Caption selected — press Ctrl+C.");
    });
  }

  function handlePhotoUpload(vehicle: Vehicle, event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;

    const readers = files.map(
      (file) =>
        new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        })
    );

    Promise.all(readers).then((photos) => {
      updateVehicle(vehicle.id, (current) => ({
        ...current,
        uploadedPhotos: [...current.uploadedPhotos, ...photos],
        photoCount: Math.max(current.photoCount || 0, current.uploadedPhotos.length + photos.length),
        status: current.status === "Needs photos" ? "Not posted" : current.status,
        lastUpdated: new Date().toISOString()
      }));
    });
    event.target.value = "";
  }

  function parseManualPhotoUrls(value: string) {
    return value
      .split(/[\n,;|]+/)
      .map((url) => url.trim())
      .filter(Boolean);
  }

  function savePhotoUrls(vehicle: Vehicle, urls: string[], messagePrefix = "Saved") {
    const cleanUrls = Array.from(new Set(urls));

    if (!cleanUrls.length) {
      setPhotoMessage("No image URLs found.");
      return;
    }

    updateVehicle(vehicle.id, (current) => {
      const mergedUrls = Array.from(new Set([...(current.photoUrls ?? []), ...cleanUrls]));

      return {
        ...current,
        photoUrls: mergedUrls,
        photoCount: Math.max(current.photoCount || 0, mergedUrls.length),
        status: current.status === "Needs photos" ? "Not posted" : current.status,
        lastUpdated: new Date().toISOString()
      };
    });

    setPhotoMessage(`${messagePrefix} ${cleanUrls.length} image URL${cleanUrls.length === 1 ? "" : "s"}.`);
  }

  async function fetchPhotosForVehicle(vehicle: Vehicle, listingUrl: string, showMessages = false) {
    if (showMessages) setPhotoMessage("Fetching photos…");

    const response = await fetch("/api/fetch-photos", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({ url: listingUrl })
    });
    const result = await readJsonResponse<{ ok?: boolean; imageUrls?: string[]; error?: string }>(response);
    const imageUrls = result.imageUrls ?? [];

    if (!response.ok || result.ok === false) {
      throw new Error(result.error ?? "Could not fetch photos from that listing.");
    }

    if (imageUrls.length) {
      savePhotoUrls(vehicle, imageUrls, "Found");
    }

    return imageUrls.length;
  }

  function handleSaveManualPhotoUrls(vehicle: Vehicle) {
    savePhotoUrls(vehicle, parseManualPhotoUrls(manualPhotoUrls), "Saved");
    setPhotoFetchLog("");
    setManualPhotoUrls("");
  }

  async function handleFetchListingPhotos(vehicle: Vehicle) {
    const listingUrl = vehicle.vehicleUrl.trim();

    if (!listingUrl) {
      setPhotoMessage("Paste a listing URL first.");
      setPhotoFetchLog("Fetch result: no listing URL entered.");
      return;
    }

    setIsFetchingPhotos(true);
    setPhotoMessage("Fetching photos…");
    setPhotoFetchLog(`Fetch result: requesting ${listingUrl}`);

    try {
      const foundCount = await fetchPhotosForVehicle(vehicle, listingUrl, true);

      if (!foundCount) {
        setPhotoMessage("No photos found from that listing. Try manual image URLs.");
        setPhotoFetchLog(`Fetch result: 0 photos found from ${listingUrl}.`);
        return;
      }

      setPhotoMessage(`Photos found: ${foundCount}`);
      setPhotoFetchLog(`Fetch result: found ${foundCount} photos from ${listingUrl}.`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Could not fetch photos from that listing.";
      setPhotoMessage(errorMessage);
      setPhotoFetchLog(`Fetch result: error for ${listingUrl}. ${errorMessage}`);
    } finally {
      setIsFetchingPhotos(false);
    }
  }

  async function findListingForVehicle(vehicle: Vehicle, showMessages = true) {
    if (!vehicle.vin && !vehicle.stockNumber) {
      if (showMessages) setListingMessage("No listing found. Paste the listing URL manually.");
      return { listingUrl: "", photoCount: 0 };
    }

    if (showMessages) {
      setListingMessage(vehicle.vin ? "Searching website by VIN..." : "Searching website by stock number...");
    }

    const response = await fetch("/api/find-listing", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        vin: vehicle.vin,
        stockNumber: vehicle.stockNumber,
        title: vehicleTitle(vehicle)
      })
    });
    const result = await readJsonResponse<{ ok?: boolean; listingUrl?: string; matchType?: string; error?: string; message?: string }>(response);

    if (!response.ok || result.ok === false) {
      throw new Error(result.error ?? "Could not search the 24/7 Cars website.");
    }

    if (!result.listingUrl) {
      if (showMessages) setListingMessage("No listing found. Paste the listing URL manually.");
      return { listingUrl: "", photoCount: 0 };
    }

    updateVehicle(vehicle.id, (current) => ({
      ...current,
      vehicleUrl: result.listingUrl ?? "",
      lastUpdated: new Date().toISOString()
    }));

    if (showMessages) setListingMessage("Listing found.");

    const vehicleWithUrl = { ...vehicle, vehicleUrl: result.listingUrl };
    const foundPhotoCount = await fetchPhotosForVehicle(vehicleWithUrl, result.listingUrl, showMessages);

    if (showMessages) {
      setListingMessage(foundPhotoCount ? `Listing found. Photos found: ${foundPhotoCount}.` : "Listing found. Photos found: 0.");
      setPhotoMessage(foundPhotoCount ? `Photos found: ${foundPhotoCount}` : "No photos found from that listing. Try manual image URLs.");
      setPhotoFetchLog(`Listing lookup result: ${result.listingUrl}`);
    }

    return { listingUrl: result.listingUrl, photoCount: foundPhotoCount };
  }

  async function handleFindListing(vehicle: Vehicle, isAuto = false) {
    setIsFindingListing(true);
    setPhotoMessage("");
    setPhotoFetchLog("");
    if (isAuto) setListingMessage("Looking for listing…");

    try {
      await findListingForVehicle(vehicle);
    } catch (error) {
      setListingMessage(error instanceof Error ? error.message : "No listing found. Paste the listing URL manually.");
    } finally {
      setIsFindingListing(false);
    }
  }

  async function handleFindListingsForReadyVehicles() {
    const readyVehicles = vehicles.filter(
      (vehicle) => vehicle.photoCount > 0 && !(vehicle.photoUrls?.length || vehicle.uploadedPhotos?.length)
    );

    if (!readyVehicles.length) {
      setImportMessage("No ready vehicles need listing lookup.");
      return;
    }

    setIsBatchFinding(true);
    setImportMessage(`Finding listings for ${readyVehicles.length} ready vehicles...`);

    let listingCount = 0;
    let photoCount = 0;
    let manualNeeded = 0;

    try {
      for (const [index, vehicle] of readyVehicles.entries()) {
        setImportMessage(`Searching ${index + 1} of ${readyVehicles.length}…`);
        const result = await findListingForVehicle(vehicle, false);
        if (result.listingUrl) listingCount += 1;
        if (!result.listingUrl) manualNeeded += 1;
        photoCount += result.photoCount;
      }

      setImportMessage(`Listings found: ${listingCount}\nPhotos connected: ${photoCount}\nManual needed: ${manualNeeded}`);
    } catch (error) {
      setImportMessage(error instanceof Error ? `Find listings failed: ${error.message}` : "Find listings failed.");
    } finally {
      setIsBatchFinding(false);
    }
  }

  function markReady(vehicle: Vehicle) {
    updateVehicle(vehicle.id, (current) => applyStatus(current, hasPhoto(current) ? "Ready to post" : "Needs photos"));
  }

  async function handleClearInventory() {
    await clearSavedInventory();
    setVehicles([]);
    setSelectedId("");
    setQuery("");
  }

  function ImportPreview() {
    if (!importDebug || !showImportPreview) return null;

    const maxColumns = Math.max(1, ...importDebug.rawPreviewRows.map((row) => row.length));

    return (
      <section className="mt-6 rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-4">
          <h2 className="text-lg font-semibold text-ink">Import preview</h2>
          <p className={`mt-1 text-sm font-medium ${importDebug.message.startsWith("Imported") ? "text-teal-700" : "text-amber-700"}`}>
            {importDebug.message}
          </p>
        </div>
        <div className="grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md bg-slate-50 p-3">
            <div className="text-xs uppercase tracking-wide text-slate-400">File name</div>
            <div className="mt-1 break-words font-medium text-slate-700">{importDebug.fileName}</div>
          </div>
          <div className="rounded-md bg-slate-50 p-3">
            <div className="text-xs uppercase tracking-wide text-slate-400">Worksheet name</div>
            <div className="mt-1 font-medium text-slate-700">{importDebug.worksheetName}</div>
          </div>
          <div className="rounded-md bg-slate-50 p-3">
            <div className="text-xs uppercase tracking-wide text-slate-400">Total raw rows found</div>
            <div className="mt-1 font-medium text-slate-700">{importDebug.totalRawRows}</div>
          </div>
          <div className="rounded-md bg-slate-50 p-3">
            <div className="text-xs uppercase tracking-wide text-slate-400">Detected header row</div>
            <div className="mt-1 font-medium text-slate-700">{importDebug.detectedHeaderRow ?? "None"}</div>
          </div>
        </div>
        <div className="border-t border-slate-100 p-4">
          <h3 className="text-sm font-semibold text-ink">Detected columns</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {importDebug.detectedColumns.length ? (
              importDebug.detectedColumns.map((column) => (
                <span key={column} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                  {column}
                </span>
              ))
            ) : (
              <span className="text-sm text-slate-500">No columns detected.</span>
            )}
          </div>
        </div>
        <div className="border-t border-slate-100 p-4">
          <h3 className="text-sm font-semibold text-ink">First 10 raw rows</h3>
          <div className="mt-3 overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  {Array.from({ length: maxColumns }).map((_, index) => (
                    <th key={index} className="border-b border-slate-200 px-3 py-2">
                      Column {index + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importDebug.rawPreviewRows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {Array.from({ length: maxColumns }).map((_, cellIndex) => (
                      <td key={cellIndex} className="max-w-64 whitespace-pre-wrap px-3 py-2 text-slate-700">
                        {row[cellIndex] || ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    );
  }

  function DetailFields({ vehicle }: { vehicle: Vehicle }) {
    const fields = [
      ["Price", formatTablePrice(vehicle.price)],
      ["Mileage", formatTableMiles(vehicle.mileage)],
      ["Photo count", String(vehicle.photoCount || 0)],
      ["VIN", vehicle.vin],
      ["Stock number", vehicle.stockNumber],
      ["Exterior", vehicle.exteriorColor],
      ["Interior", vehicle.interiorColor],
      ["Engine", vehicle.engine],
      ["Transmission", vehicle.transmission],
      ["Drivetrain", vehicle.drivetrain],
      ["Fuel", vehicle.fuelType]
    ].filter(([, value]) => Boolean(value));

    return (
      <div className="grid grid-cols-2 gap-3 text-sm">
        {fields.map(([label, value]) => (
          <div key={label} className="rounded-md bg-slate-50 p-3">
            <div className="text-xs uppercase tracking-wide text-slate-400">{label}</div>
            <div className="mt-1 font-medium text-slate-700">{value}</div>
          </div>
        ))}
      </div>
    );
  }

  function stat(label: string, value: number) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="text-2xl font-semibold text-ink">{value}</div>
        <div className="mt-1 text-sm text-slate-500">{label}</div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-lane">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div>
            <p className="text-sm font-medium uppercase tracking-wide text-signal">VinPost</p>
            <h1 className="mt-1 text-3xl font-semibold text-ink">Inventory in. Posts out.</h1>
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-100 p-1">
            {[
              ["dashboard", "Dashboard"],
              ["post", "Post Mode"],
              ["admin", "Admin / Import"]
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setMode(key as "dashboard" | "post" | "admin");
                  if (key === "post") setPostView("list");
                }}
                className={`rounded-md px-3 py-2 text-sm font-semibold transition ${
                  mode === key ? "bg-white text-signal shadow-sm" : "text-slate-600 hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {stat("Total vehicles", counts.total)}
          {stat("Ready to post", counts.ready)}
          {stat("Needs photos", counts.needsPhotos)}
          {stat("Needs review", counts.needsReview)}
          {stat("Posted personal", counts.personal)}
          {stat("Posted business", counts.business)}
          {stat("Not posted", counts.notPosted)}
        </section>

        <div className={`mt-4 rounded-lg border px-4 py-3 text-sm font-medium ${usingSupabase ? "border-teal-200 bg-teal-50 text-teal-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          {usingSupabase ? "Shared Supabase storage is connected." : setupMessage}
        </div>

        {mode === "admin" && (
          <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-ink">Admin / Import</h2>
                <p className="text-sm text-slate-500">Upload inventory, inspect imports, and run listing lookups.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                {importDebug && (
                  <button
                    onClick={() => setShowImportPreview((current) => !current)}
                    className="inline-flex items-center justify-center rounded-md border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-signal hover:text-signal"
                  >
                    Show raw import preview
                  </button>
                )}
                <button
                  onClick={handleFindListingsForReadyVehicles}
                  disabled={isBatchFinding}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-signal hover:text-signal disabled:cursor-not-allowed disabled:bg-slate-100"
                >
                  {isBatchFinding ? "Finding listings..." : "Find listings for ready vehicles"}
                </button>
                <button
                  onClick={handleClearInventory}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-rose-300 hover:text-rose-700"
                >
                  <Trash2 size={18} />
                  Clear saved inventory
                </button>
                <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-signal px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800">
                  <FileUp size={18} />
                  {isImporting ? "Importing..." : "Upload CSV or Excel"}
                  <input
                    className="sr-only"
                    type="file"
                    accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={handleInventoryUpload}
                    disabled={isImporting}
                  />
                </label>
              </div>
            </div>
          </section>
        )}

        {mode === "admin" && <ImportPreview />}

        {mode === "admin" && importMessage && (
          <div
            className={`mt-6 rounded-lg border px-4 py-3 text-sm font-medium ${
              importMessage === "Importing..."
                ? "border-slate-200 bg-white text-slate-700"
                : importMessage.startsWith("Imported")
                  ? "border-teal-200 bg-teal-50 text-teal-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {importMessage.split("\n").map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </div>
        )}

        {mode === "admin" && importDebug && !showImportPreview && !importMessage && (
          <div className="mt-6 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-800">
            {importDebug.message}
          </div>
        )}

        {mode === "post" && (
          <section className="mt-6">
            {postView === "list" ? (
              <div className="space-y-4">
                <div>
                  <h2 className="text-2xl font-semibold text-ink">Post Mode</h2>
                  <p className="text-sm text-slate-500">Pick a vehicle, prepare the caption, save photos, and mark it posted.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {postVehicles.map((vehicle) => (
                    <article key={vehicle.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-lg font-semibold text-ink">{vehicleTitle(vehicle)}</h3>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${statusStyles[vehicle.status] ?? statusStyles["Not posted"]}`}>
                          {vehicle.status}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                        <div className="rounded-md bg-slate-50 p-2">
                          <div className="text-xs uppercase tracking-wide text-slate-400">Price</div>
                          <div className="font-semibold text-slate-700">{formatTablePrice(vehicle.price) || "Contact"}</div>
                        </div>
                        <div className="rounded-md bg-slate-50 p-2">
                          <div className="text-xs uppercase tracking-wide text-slate-400">Mileage</div>
                          <div className="font-semibold text-slate-700">{formatTableMiles(vehicle.mileage) || "-"}</div>
                        </div>
                        <div className="rounded-md bg-slate-50 p-2">
                          <div className="text-xs uppercase tracking-wide text-slate-400">Stock</div>
                          <div className="font-semibold text-slate-700">{vehicle.stockNumber || "-"}</div>
                        </div>
                        <div className="rounded-md bg-slate-50 p-2">
                          <div className="text-xs uppercase tracking-wide text-slate-400">Photos</div>
                          <div className="font-semibold text-slate-700">{vehicle.photoCount || 0}</div>
                        </div>
                      </div>
                      <button
                        onClick={() => handlePreparePost(vehicle)}
                        className="mt-4 w-full rounded-md bg-signal px-4 py-3 text-base font-semibold text-white transition hover:bg-teal-800"
                      >
                        Prepare Post
                      </button>
                    </article>
                  ))}
                </div>
                {!postVehicles.length && (
                  <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-slate-500">
                    {vehicles.length
                      ? "Inventory is loaded, but no vehicles currently match Post Mode filters."
                      : "No inventory is loaded yet. Upload inventory in Admin / Import."}
                  </div>
                )}
              </div>
            ) : selected ? (
              <div className="mx-auto max-w-3xl space-y-4">
                <button onClick={() => setPostView("list")} className="rounded-md border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700">
                  Back to Post Mode
                </button>
                <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <h2 className="text-2xl font-semibold text-ink">{vehicleTitle(selected)}</h2>
                  <p className="mt-1 text-sm text-slate-500">Stock {selected.stockNumber || "-"} · {formatTablePrice(selected.price) || "Contact for price"} · {formatTableMiles(selected.mileage) || "Mileage missing"}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-ink">Photos</h3>
                      <p className="text-sm text-slate-500">Tap and hold or right-click photos to save them before posting.</p>
                    </div>
                    <button onClick={() => setPhotoPanel((current) => (current === "none" ? "images" : "none"))} className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                      Photo tools
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[...(selected.uploadedPhotos ?? []), ...(selected.photoUrls ?? [])].slice(0, 9).map((url) => (
                      <img key={url} src={url} alt={vehicleTitle(selected)} className="aspect-[4/3] rounded-md bg-slate-100 object-cover" />
                    ))}
                  </div>
                  {selected.photoCount > 0 && !(selected.photoUrls?.length || selected.uploadedPhotos?.length) && (
                    <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
                      Photos exist in VINCUE, but no image URLs are connected yet.
                    </p>
                  )}
                  {(listingMessage || photoMessage) && (
                    <div className="mt-3 space-y-2">
                      {listingMessage && <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm font-medium text-slate-700">{listingMessage}</p>}
                      {photoMessage && <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm font-medium text-slate-700">{photoMessage}</p>}
                    </div>
                  )}
                  {photoPanel !== "none" && (
                    <div className="mt-3 space-y-3 rounded-md bg-slate-50 p-3">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <button onClick={() => handleFindListing(selected)} className="rounded-md border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-700">
                          🔍 Find photos
                        </button>
                        <button onClick={() => handleFindListing(selected)} className="rounded-md border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-700">
                          🔄 Refresh photos
                        </button>
                      </div>
                      {photoPanel === "images" ? (
                        <>
                          <button onClick={() => setPhotoPanel("listing")} className="text-sm font-semibold text-signal">
                            Switch to listing URL
                          </button>
                          <textarea
                            value={manualPhotoUrls}
                            onChange={(event) => setManualPhotoUrls(event.target.value)}
                            className="min-h-24 w-full resize-y rounded-md border border-slate-200 p-3 text-sm"
                            placeholder="Paste image URLs, one per line"
                          />
                          <button onClick={() => handleSaveManualPhotoUrls(selected)} className="w-full rounded-md bg-white px-4 py-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-200">
                            Save image URLs
                          </button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => setPhotoPanel("images")} className="text-sm font-semibold text-signal">
                            Switch to image URLs
                          </button>
                          <input
                            value={selected.vehicleUrl}
                            onChange={(event) =>
                              updateVehicle(selected.id, (current) => ({
                                ...current,
                                vehicleUrl: event.target.value,
                                lastUpdated: new Date().toISOString()
                              }))
                            }
                            className="w-full rounded-md border border-slate-200 px-3 py-3 text-sm"
                            placeholder="Paste listing URL"
                          />
                          <button onClick={() => handleFetchListingPhotos(selected)} className="w-full rounded-md bg-signal px-4 py-3 text-sm font-semibold text-white">
                            Fetch photos from listing URL
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-semibold text-ink">Final caption</h3>
                    <button onClick={() => handleGenerate(selected)} className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                      Generate new caption
                    </button>
                  </div>
                  <textarea
                    ref={captionRef}
                    value={selected.postText}
                    onChange={(event) =>
                      updateVehicle(selected.id, (current) => ({
                        ...current,
                        postText: event.target.value,
                        lastUpdated: new Date().toISOString()
                      }))
                    }
                    className="min-h-80 w-full resize-y rounded-md border border-slate-200 p-3 text-base leading-7 text-slate-700"
                  />
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <button onClick={() => handleCopy(selected)} className="rounded-md bg-ink px-4 py-4 text-base font-semibold text-white">
                      Copy caption
                    </button>
                    <button onClick={() => handleSelectCaption(selected)} className="rounded-md border border-slate-200 px-4 py-4 text-base font-semibold text-slate-700">
                      Select caption
                    </button>
                    <button onClick={() => updateVehicle(selected.id, (current) => applyStatus(current, "Posted to personal page"))} className="rounded-md border border-slate-200 px-4 py-4 text-sm font-semibold text-slate-700">
                      Mark posted to personal page
                    </button>
                    <button onClick={() => updateVehicle(selected.id, (current) => applyStatus(current, "Posted to business page"))} className="rounded-md border border-slate-200 px-4 py-4 text-sm font-semibold text-slate-700">
                      Mark posted to business page
                    </button>
                    <button onClick={() => updateVehicle(selected.id, (current) => applyStatus(current, "Needs review"))} className="rounded-md border border-slate-200 px-4 py-4 text-sm font-semibold text-slate-700 sm:col-span-2">
                      Mark needs review
                    </button>
                  </div>
                  {captionMessage && <p className="mt-2 text-sm font-medium text-slate-600">{captionMessage}</p>}
                </div>
              </div>
            ) : null}
          </section>
        )}

        {mode === "dashboard" && (
        <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(360px,0.8fr)]">
          <div className="min-w-0 rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-lg font-semibold text-ink">Inventory</h2>
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="w-full rounded-md border border-slate-200 py-2 pl-9 pr-3 text-sm"
                  placeholder="Search inventory"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] border-collapse text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Vehicle</th>
                    <th className="px-4 py-3">Price / miles</th>
                    <th className="px-4 py-3">VIN / stock</th>
                    <th className="px-4 py-3">Photo Count</th>
                    <th className="px-4 py-3">Photos</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVehicles.map((vehicle) => (
                    <tr key={vehicle.id} className={selected?.id === vehicle.id ? "bg-teal-50/60" : "bg-white hover:bg-slate-50"}>
                      <td className="px-4 py-4">
                        <div className="font-semibold text-ink">{vehicleTitle(vehicle)}</div>
                        <div className="mt-1 text-xs text-slate-500">{vehicle.internalLocation ? `Internal: ${vehicle.internalLocation}` : "No internal location"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-700">{formatTablePrice(vehicle.price) || "-"}</div>
                        <div className="mt-1 text-xs text-slate-500">{formatTableMiles(vehicle.mileage) || "Mileage missing"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs text-slate-700">{vehicle.vin || "-"}</div>
                        <div className="mt-1 text-xs text-slate-500">Stock {vehicle.stockNumber || "-"}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{vehicle.photoCount || 0}</td>
                      <td className="px-4 py-3">
                        <span className={hasPhoto(vehicle) ? "font-medium text-teal-700" : "font-medium text-amber-700"}>
                          {hasPhoto(vehicle) ? `Photos available (${vehicle.photoCount})` : "Needs photos (0)"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${statusStyles[vehicle.status] ?? statusStyles["Not posted"]}`}>
                          {vehicle.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{formatDate(vehicle.lastUpdated)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setSelectedId(vehicle.id)}
                          className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-signal hover:text-signal"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!vehicles.length && (
              <div className="px-6 py-14 text-center text-slate-500">
                Upload a Vincue CSV or Excel inventory file to start reviewing vehicles.
              </div>
            )}
          </div>

          <aside className="rounded-lg border border-slate-200 bg-white shadow-sm">
            {selected ? (
              <div className="flex h-full flex-col">
                <div className="border-b border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-semibold text-ink">{vehicleTitle(selected)}</h2>
                      <p className="mt-1 text-sm text-slate-500">
                        VIN {selected.vin || "-"} · Stock {selected.stockNumber || "-"}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${statusStyles[selected.status] ?? statusStyles["Not posted"]}`}>
                      {selected.status}
                    </span>
                  </div>
                </div>

                <div className="space-y-5 p-4">
                  {!hasPhoto(selected) && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
                      This vehicle needs at least 1 real photo before posting.
                    </div>
                  )}

                  <DetailFields vehicle={selected} />

                  {selected.internalLocation && (
                    <div className="rounded-md bg-slate-50 p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs uppercase tracking-wide text-slate-400">Internal location</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500 ring-1 ring-slate-200">
                          Hidden from generated posts.
                        </span>
                      </div>
                      <div className="mt-1 font-medium text-slate-700">{selected.internalLocation}</div>
                    </div>
                  )}

                  <p className="text-sm text-slate-500">More specs can be added if included in a future export or feed.</p>

                  <div className="space-y-3 rounded-md border border-slate-200 p-3">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h3 className="font-semibold text-ink">Photos</h3>
                        <p className="text-sm text-slate-500">Photo count: {selected.photoCount || 0}</p>
                      </div>
                      <span className={selected.photoCount > 0 ? "text-sm font-medium text-teal-700" : "text-sm font-medium text-amber-700"}>
                        {selected.photoCount > 0 ? "Photos available in VINCUE" : "Needs photos"}
                      </span>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-4">
                      <button
                        onClick={() => handleFindListing(selected)}
                        disabled={isFindingListing}
                        className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-signal hover:text-signal disabled:cursor-not-allowed disabled:bg-slate-100"
                      >
                        🔍 Find photos
                      </button>
                      <button
                        onClick={() => handleFindListing(selected)}
                        disabled={isFindingListing}
                        className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-signal hover:text-signal disabled:cursor-not-allowed disabled:bg-slate-100"
                      >
                        🔄 Refresh
                      </button>
                      <button
                        onClick={() => setPhotoPanel((current) => (current === "listing" ? "none" : "listing"))}
                        className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-signal hover:text-signal"
                      >
                        🔗 Paste listing URL
                      </button>
                      <button
                        onClick={() => setPhotoPanel((current) => (current === "images" ? "none" : "images"))}
                        className="rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-signal hover:text-signal"
                      >
                        🖼️ Add image URLs
                      </button>
                    </div>

                    {listingMessage && (
                      <div
                        className={`rounded-md border p-3 text-sm font-medium ${
                          listingMessage.startsWith("Listing found")
                            ? "border-teal-200 bg-teal-50 text-teal-800"
                            : listingMessage.startsWith("Searching") || listingMessage.startsWith("Looking")
                              ? "border-slate-200 bg-white text-slate-700"
                              : "border-amber-200 bg-amber-50 text-amber-900"
                        }`}
                      >
                        {listingMessage}
                      </div>
                    )}
                    {photoMessage && (
                      <div
                        className={`rounded-md border p-3 text-sm font-medium ${
                          photoMessage.startsWith("Photos found") || photoMessage.startsWith("Found")
                            ? "border-teal-200 bg-teal-50 text-teal-800"
                              : photoMessage === "Fetching photos…"
                              ? "border-slate-200 bg-white text-slate-700"
                              : "border-amber-200 bg-amber-50 text-amber-900"
                        }`}
                      >
                        {photoMessage}
                      </div>
                    )}
                    {photoFetchLog && <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">{photoFetchLog}</p>}

                    {photoPanel === "listing" && (
                      <div className="space-y-2 rounded-md bg-slate-50 p-3">
                        <label className="text-sm font-semibold text-ink" htmlFor="listing-url">
                          Vehicle photo URL / listing URL
                        </label>
                        <input
                          id="listing-url"
                          value={selected.vehicleUrl}
                          onChange={(event) =>
                            updateVehicle(selected.id, (current) => ({
                              ...current,
                              vehicleUrl: event.target.value,
                              lastUpdated: new Date().toISOString()
                            }))
                          }
                          className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                          placeholder="Paste dealership listing URL"
                        />
                        <button
                          onClick={() => handleFetchListingPhotos(selected)}
                          disabled={isFetchingPhotos}
                          className="inline-flex w-full items-center justify-center rounded-md bg-signal px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                        >
                      {isFetchingPhotos ? "Fetching photos…" : "Fetch photos from listing URL"}
                        </button>
                      </div>
                    )}

                    {photoPanel === "images" && (
                      <div className="space-y-2 rounded-md bg-slate-50 p-3">
                        <label className="text-sm font-semibold text-ink" htmlFor="manual-photo-urls">
                          Manual image URLs
                        </label>
                        <textarea
                          id="manual-photo-urls"
                          value={manualPhotoUrls}
                          onChange={(event) => setManualPhotoUrls(event.target.value)}
                          className="min-h-24 w-full resize-y rounded-md border border-slate-200 p-3 text-sm"
                          placeholder="Paste one or more image URLs, one per line"
                        />
                        <button
                          onClick={() => handleSaveManualPhotoUrls(selected)}
                          className="inline-flex w-full items-center justify-center rounded-md border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-signal hover:text-signal"
                        >
                          Save image URLs
                        </button>
                        <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:border-signal hover:text-signal">
                          <ImagePlus size={16} />
                          Upload local photos
                          <input className="sr-only" type="file" accept="image/*" multiple onChange={(event) => handlePhotoUpload(selected, event)} />
                        </label>
                      </div>
                    )}

                    {selected.photoCount > 0 && !(selected.photoUrls?.length || selected.uploadedPhotos?.length) && (
                      <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
                        Photos exist in VINCUE, but no image URLs are connected yet.
                      </div>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      {[...(selected.uploadedPhotos ?? []), ...(selected.photoUrls ?? [])].slice(0, 6).map((url) => (
                        <img key={url} src={url} alt={vehicleTitle(selected)} className="aspect-[4/3] rounded-md bg-slate-100 object-cover" />
                      ))}
                    </div>
                    <p className="text-sm text-slate-500">Automatic VINCUE photo pulling requires a feed/API/export with image URLs.</p>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="font-semibold text-ink">Generated post text</h3>
                      <button
                        onClick={() => handleGenerate(selected)}
                        className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-signal hover:text-signal"
                      >
                        <RefreshCw size={14} />
                        Generate
                      </button>
                    </div>
                    <textarea
                      ref={captionRef}
                      value={selected.postText}
                      onChange={(event) =>
                        updateVehicle(selected.id, (current) => ({
                          ...current,
                          postText: event.target.value,
                          lastUpdated: new Date().toISOString()
                        }))
                      }
                      className="min-h-72 w-full resize-y rounded-md border border-slate-200 p-3 text-sm leading-6 text-slate-700"
                      placeholder="Generate a Facebook-ready caption, then edit it here if needed."
                    />
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button
                        onClick={() => handleCopy(selected)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-ink px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
                      >
                        <Clipboard size={18} />
                        {copyLabel}
                      </button>
                      <button
                        onClick={() => handleSelectCaption(selected)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:border-signal hover:text-signal"
                      >
                        <TextCursorInput size={18} />
                        Select caption
                      </button>
                    </div>
                    {captionMessage && <p className="mt-2 text-sm font-medium text-slate-600">{captionMessage}</p>}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <button onClick={() => markReady(selected)} className="inline-flex items-center justify-center gap-2 rounded-md bg-signal px-3 py-3 text-sm font-semibold text-white hover:bg-teal-800">
                      <BadgeCheck size={17} />
                      Ready to post
                    </button>
                    <button onClick={() => updateVehicle(selected.id, (current) => applyStatus(current, "Needs review"))} className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-700 hover:border-rose-300 hover:text-rose-700">
                      <MessageSquareText size={17} />
                      Needs review
                    </button>
                    <button onClick={() => updateVehicle(selected.id, (current) => applyStatus(current, "Posted to personal page"))} className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700">
                      <UserCheck size={17} />
                      Personal posted
                    </button>
                    <button onClick={() => updateVehicle(selected.id, (current) => applyStatus(current, "Posted to business page"))} className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700">
                      <Store size={17} />
                      Business posted
                    </button>
                    <button onClick={() => updateVehicle(selected.id, (current) => applyStatus(current, "Not posted"))} className="sm:col-span-2 rounded-md border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-700 hover:border-slate-400">
                      Mark not posted
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-slate-500">Select a vehicle to review details and generate copy.</div>
            )}
          </aside>
        </section>
        )}
      </div>
    </main>
  );
}
