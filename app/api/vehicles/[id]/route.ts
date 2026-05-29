import { NextRequest, NextResponse } from "next/server";
import { supabaseConfigured, supabaseRequest, vehicleToRow } from "../../supabaseRest";
import { Vehicle } from "@/app/types";

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  if (!supabaseConfigured()) {
    return NextResponse.json({ ok: false, configured: false, error: "Supabase environment variables are missing." }, { status: 503 });
  }

  const body = (await request.json()) as { vehicle?: Vehicle; updates?: Partial<Vehicle> };
  const row = body.vehicle ? vehicleToRow(body.vehicle) : body.updates ?? {};
  const result = await supabaseRequest(`vehicles?id=eq.${encodeURIComponent(params.id)}`, {
    method: "PATCH",
    body: JSON.stringify(row)
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, configured: true, error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, configured: true });
}
