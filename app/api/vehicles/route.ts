import { NextRequest, NextResponse } from "next/server";
import { supabaseConfigured, supabaseRequest, vehicleToRow, rowToVehicle } from "../supabaseRest";
import { Vehicle } from "@/app/types";

export async function GET() {
  if (!supabaseConfigured()) {
    return NextResponse.json({ ok: false, configured: false, vehicles: [], error: "Supabase environment variables are missing." });
  }

  const result = await supabaseRequest('vehicles?select=*&order="createdAt".asc');
  if (!result.ok) {
    return NextResponse.json({ ok: false, configured: true, vehicles: [], error: result.error }, { status: result.status });
  }

  const rows = Array.isArray(result.data) ? result.data : [];
  return NextResponse.json({ ok: true, configured: true, vehicles: rows.map((row, index) => rowToVehicle(row as Record<string, unknown>, index)) });
}

export async function POST(request: NextRequest) {
  if (!supabaseConfigured()) {
    return NextResponse.json({ ok: false, configured: false, error: "Supabase environment variables are missing." }, { status: 503 });
  }

  const body = (await request.json()) as { vehicles?: Vehicle[] };
  const vehicles = Array.isArray(body.vehicles) ? body.vehicles : [];
  const rows = vehicles.map(vehicleToRow);
  const result = await supabaseRequest("vehicles?on_conflict=id", {
    method: "POST",
    headers: {
      prefer: "resolution=merge-duplicates,return=representation"
    },
    body: JSON.stringify(rows)
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, configured: true, error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, configured: true, count: rows.length });
}

export async function DELETE() {
  if (!supabaseConfigured()) {
    return NextResponse.json({ ok: false, configured: false, error: "Supabase environment variables are missing." }, { status: 503 });
  }

  const result = await supabaseRequest("vehicles?id=not.is.null", {
    method: "DELETE",
    headers: {
      prefer: "return=minimal"
    }
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, configured: true, error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, configured: true });
}
