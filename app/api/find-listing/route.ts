import { NextRequest, NextResponse } from "next/server";

const SITE_ORIGIN = "https://shop247cars.com";
const LOCATION_SLUGS = ["larwill", "goshen", "warsaw", "fort-wayne"];

type FindListingRequest = {
  vin?: string;
  stockNumber?: string;
  title?: string;
};

function cleanToken(value = "") {
  return value.replace(/[^a-z0-9]/gi, "").toUpperCase();
}

function slugify(value = "") {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function fetchText(url: string) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "Shiftly local listing lookup"
    },
    cache: "no-store"
  });

  if (!response.ok) return "";
  return response.text();
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url, {
    headers: {
      "user-agent": "Shiftly local listing lookup",
      accept: "application/json"
    },
    cache: "no-store"
  });

  if (!response.ok) return null;

  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function absoluteUrl(value: string) {
  try {
    return new URL(value, SITE_ORIGIN).toString();
  } catch {
    return "";
  }
}

function extractDetailLinks(html: string) {
  const links = Array.from(html.matchAll(/href\s*=\s*["']([^"']*\/vehicle-details\/[^"']+)["']/gi)).map((match) => absoluteUrl(match[1]));
  return Array.from(new Set(links.filter(Boolean)));
}

function exactMatch(html: string, vin: string, stockNumber: string) {
  const normalizedHtml = html.toUpperCase();
  const cleanHtml = cleanToken(html);
  const cleanVin = cleanToken(vin);
  const cleanStock = cleanToken(stockNumber);

  if (cleanVin && (cleanHtml.includes(cleanVin) || normalizedHtml.includes(cleanVin))) return "vin";
  if (cleanStock && cleanHtml.includes(cleanStock)) return "stock";
  return "";
}

async function verifyListing(url: string, vin: string, stockNumber: string) {
  const html = await fetchText(url);
  if (!html) return null;

  const matchType = exactMatch(html, vin, stockNumber);
  return matchType ? { url, matchType } : null;
}

async function findByDirectVin(vin: string, title: string, stockNumber: string) {
  const cleanVin = cleanToken(vin).toLowerCase();
  const titleSlug = slugify(title);
  if (!cleanVin || !titleSlug) return null;

  for (const location of LOCATION_SLUGS) {
    const url = `${SITE_ORIGIN}/vehicle-details/used-${titleSlug}-${cleanVin}-in-${location}-in/`;
    const verified = await verifyListing(url, vin, stockNumber);
    if (verified) return verified;
  }

  return null;
}

async function findFromInventoryPages(vin: string, stockNumber: string) {
  const inventoryUrls = [
    `${SITE_ORIGIN}/inventory/`,
    ...Array.from({ length: 14 }).flatMap((_, index) => {
      const page = index + 2;
      return [
        `${SITE_ORIGIN}/inventory/page/${page}/`,
        `${SITE_ORIGIN}/inventory/?sf_paged=${page}`,
        `${SITE_ORIGIN}/inventory/?_paged=${page}`,
        `${SITE_ORIGIN}/inventory/?paged=${page}`
      ];
    })
  ];

  const checkedLinks = new Set<string>();

  for (const inventoryUrl of inventoryUrls) {
    const html = await fetchText(inventoryUrl);
    if (!html) continue;

    const pageMatchType = exactMatch(html, vin, stockNumber);
    const detailLinks = extractDetailLinks(html);
    const likelyLinks = detailLinks.filter((link) => {
      const cleanLink = cleanToken(link);
      const cleanVin = cleanToken(vin);
      return cleanVin ? cleanLink.includes(cleanVin) : true;
    });

    for (const link of likelyLinks.length ? likelyLinks : detailLinks) {
      if (checkedLinks.has(link)) continue;
      checkedLinks.add(link);

      const verified = await verifyListing(link, vin, stockNumber);
      if (verified) return verified;
    }

    if (pageMatchType === "stock") {
      for (const link of detailLinks) {
        if (checkedLinks.has(link)) continue;
        checkedLinks.add(link);

        const verified = await verifyListing(link, vin, stockNumber);
        if (verified) return verified;
      }
    }
  }

  return null;
}

async function findFromSiteSearch(vin: string, stockNumber: string) {
  const tokens = [vin, stockNumber].map((value) => value.trim()).filter(Boolean);
  const checkedLinks = new Set<string>();

  for (const token of tokens) {
    const encoded = encodeURIComponent(token);
    const searchUrls = [
      `${SITE_ORIGIN}/?s=${encoded}`,
      `${SITE_ORIGIN}/inventory/?s=${encoded}`,
      `${SITE_ORIGIN}/inventory/?keyword=${encoded}`,
      `${SITE_ORIGIN}/inventory/?search=${encoded}`
    ];

    for (const searchUrl of searchUrls) {
      const html = await fetchText(searchUrl);
      if (!html) continue;

      const links = extractDetailLinks(html);
      for (const link of links) {
        if (checkedLinks.has(link)) continue;
        checkedLinks.add(link);

        const verified = await verifyListing(link, vin, stockNumber);
        if (verified) return verified;
      }

      if (searchUrl.includes("/vehicle-details/")) {
        const verified = await verifyListing(searchUrl, vin, stockNumber);
        if (verified) return verified;
      }
    }

    const searchResults = await fetchJson<Array<{ url?: string }>>(`${SITE_ORIGIN}/wp-json/wp/v2/search?search=${encoded}&per_page=20`);
    for (const item of searchResults ?? []) {
      const link = item.url ? absoluteUrl(item.url) : "";
      if (!link || !link.includes("/vehicle-details/") || checkedLinks.has(link)) continue;
      checkedLinks.add(link);

      const verified = await verifyListing(link, vin, stockNumber);
      if (verified) return verified;
    }
  }

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as FindListingRequest;
    const vin = body.vin?.trim() ?? "";
    const stockNumber = body.stockNumber?.trim() ?? "";
    const title = body.title?.trim() ?? "";

    if (!vin && !stockNumber) {
      return NextResponse.json({ ok: false, error: "VIN or stock number is required.", listingUrl: "" }, { status: 400 });
    }

    const directMatch = vin ? await findByDirectVin(vin, title, stockNumber) : null;
    const searchMatch = directMatch ?? (await findFromSiteSearch(vin, stockNumber));
    const inventoryMatch = searchMatch ?? (await findFromInventoryPages(vin, stockNumber));

    if (!inventoryMatch) {
      return NextResponse.json({ ok: true, listingUrl: "", matchType: "", message: "No listing found." });
    }

    return NextResponse.json({
      ok: true,
      listingUrl: inventoryMatch.url,
      matchType: inventoryMatch.matchType,
      message: "Listing found."
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Could not search the 24/7 Cars website.",
        listingUrl: ""
      },
      { status: 500 }
    );
  }
}
