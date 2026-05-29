import { NextRequest, NextResponse } from "next/server";

const IMAGE_EXTENSIONS = /\.(?:jpg|jpeg|png|webp)(?:[?#].*)?$/i;

function unique(values: string[]) {
  return Array.from(new Set(values));
}

function toAbsoluteUrl(value: string, baseUrl: string) {
  try {
    return new URL(value, baseUrl).toString();
  } catch {
    return "";
  }
}

function fromSrcset(value: string) {
  return value
    .split(",")
    .map((part) => part.trim().split(/\s+/)[0])
    .filter(Boolean);
}

function extractAttribute(html: string, attribute: string) {
  const escaped = attribute.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`${escaped}\\s*=\\s*["']([^"']+)["']`, "gi");
  return Array.from(html.matchAll(pattern)).map((match) => match[1]);
}

function extractImages(html: string, pageUrl: string) {
  const candidates = [
    ...extractAttribute(html, "src"),
    ...extractAttribute(html, "data-src"),
    ...extractAttribute(html, "data-original"),
    ...extractAttribute(html, "data-lazy"),
    ...extractAttribute(html, "data-lazy-src"),
    ...extractAttribute(html, "content").filter((value) => IMAGE_EXTENSIONS.test(value)),
    ...extractAttribute(html, "srcset").flatMap(fromSrcset),
    ...extractAttribute(html, "data-srcset").flatMap(fromSrcset)
  ];

  return unique(
    candidates
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => toAbsoluteUrl(value, pageUrl))
      .filter((value) => IMAGE_EXTENSIONS.test(value))
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { url?: string };
    const pageUrl = body.url?.trim();

    if (!pageUrl) {
      return NextResponse.json({ ok: false, error: "Listing URL is required.", imageUrls: [] }, { status: 400 });
    }

    const response = await fetch(pageUrl, {
      headers: {
        "user-agent": "Shiftly local photo importer"
      },
      cache: "no-store"
    });

    if (!response.ok) {
      return NextResponse.json({ ok: false, error: `Listing fetch failed with status ${response.status}.`, imageUrls: [] }, { status: 400 });
    }

    const html = await response.text();
    return NextResponse.json({ ok: true, imageUrls: extractImages(html, pageUrl) });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Could not fetch listing photos.",
        imageUrls: []
      },
      { status: 500 }
    );
  }
}
