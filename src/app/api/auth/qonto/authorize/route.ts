import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { buildQontoAuthUrl, isQontoConfigured } from "@/lib/qonto/oauth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  await requireActiveWorkspace(); // redirige vers /login si non authentifié

  if (!isQontoConfigured()) {
    return NextResponse.redirect(new URL("/finance/parametres?qonto_error=not_configured", request.url));
  }

  const state = randomBytes(24).toString("hex");
  const cookieStore = await cookies();
  // `secure: true` est ignoré silencieusement par le navigateur sur
  // http://localhost — sans ce garde, le cookie d'état n'est jamais posé en
  // dev local et l'échange OAuth échoue toujours avec "invalid_state".
  const isHttps = new URL(request.url).protocol === "https:";
  cookieStore.set("qonto_oauth_state", state, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });

  return NextResponse.redirect(buildQontoAuthUrl(state));
}
