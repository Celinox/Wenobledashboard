import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { buildGoogleAuthUrl, isGoogleCalendarConfigured, GOOGLE_SCOPES } from "@/lib/google-calendar/oauth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  await requireActiveWorkspace(); // redirige vers /login si non authentifié

  if (!isGoogleCalendarConfigured()) {
    return NextResponse.redirect(new URL("/profil?tab=calendrier&google_error=not_configured", request.url));
  }

  const url = new URL(request.url);
  const modeParam = url.searchParams.get("mode") ?? "availability_only";
  const mode = (modeParam in GOOGLE_SCOPES ? modeParam : "availability_only") as keyof typeof GOOGLE_SCOPES;

  const state = randomBytes(24).toString("hex");
  const cookieStore = await cookies();
  cookieStore.set("google_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  cookieStore.set("google_oauth_mode", mode, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });

  return NextResponse.redirect(buildGoogleAuthUrl(state, mode));
}
