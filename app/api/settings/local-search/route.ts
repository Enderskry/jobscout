import { NextRequest, NextResponse } from "next/server";
import { getLocalSearch, setLocalSearch } from "@/lib/scan/local-search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Recherche locale des scans France Travail : { radiusKm: 30 | null, partTime: boolean }. */
export async function GET() {
  return NextResponse.json(getLocalSearch());
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Réglage invalide." }, { status: 400 });
  return NextResponse.json(setLocalSearch(body));
}
