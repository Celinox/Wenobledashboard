import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { exchangeQontoCode } from "@/lib/qonto/oauth";
import { storeQontoTokens } from "@/lib/qonto/actions";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { supabase, workspace } = await requireActiveWorkspace();
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("qonto_oauth_state")?.value;
  cookieStore.delete("qonto_oauth_state");

  if (errorParam) {
    return NextResponse.redirect(new URL(`/finance/parametres?qonto_error=${encodeURIComponent(errorParam)}`, request.url));
  }
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/finance/parametres?qonto_error=invalid_state", request.url));
  }

  try {
    const tokens = await exchangeQontoCode(code);
    await storeQontoTokens(supabase, workspace.id, tokens);
    return NextResponse.redirect(new URL("/finance/parametres?qonto_connected=1", request.url));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue.";
    return NextResponse.redirect(new URL(`/finance/parametres?qonto_error=${encodeURIComponent(message)}`, request.url));
  }
}
