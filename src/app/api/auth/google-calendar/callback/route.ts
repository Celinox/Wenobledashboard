import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { exchangeCodeForTokens } from "@/lib/google-calendar/oauth";
import { encryptSecret } from "@/lib/integrations/secrets";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("google_oauth_state")?.value;
  const mode = cookieStore.get("google_oauth_mode")?.value ?? "availability_only";
  cookieStore.delete("google_oauth_state");
  cookieStore.delete("google_oauth_mode");

  if (errorParam) {
    return NextResponse.redirect(new URL(`/profil?tab=calendrier&google_error=${encodeURIComponent(errorParam)}`, request.url));
  }
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/profil?tab=calendrier&google_error=invalid_state", request.url));
  }

  try {
    const tokens = await exchangeCodeForTokens(code);
    const encryptedAccess = encryptSecret(tokens.accessToken);
    const encryptedRefresh = tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null;

    await supabase.from("external_calendar_connections").upsert(
      {
        workspace_id: workspace.id,
        user_id: user.id,
        provider: "google",
        status: "connected",
        encrypted_access_token: encryptedAccess.encryptedValue,
        access_token_iv: encryptedAccess.iv,
        access_token_auth_tag: encryptedAccess.authTag,
        encrypted_refresh_token: encryptedRefresh?.encryptedValue ?? null,
        refresh_token_iv: encryptedRefresh?.iv ?? null,
        refresh_token_auth_tag: encryptedRefresh?.authTag ?? null,
        granted_scopes: tokens.scopes,
        expires_at: tokens.expiresAt,
        last_error: null,
      },
      { onConflict: "workspace_id,user_id,provider" }
    );

    return NextResponse.redirect(new URL(`/profil?tab=calendrier&google_connected=1&mode=${mode}`, request.url));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue.";
    return NextResponse.redirect(new URL(`/profil?tab=calendrier&google_error=${encodeURIComponent(message)}`, request.url));
  }
}
