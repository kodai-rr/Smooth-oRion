import { httpsUrl } from "./security";
import type { GoogleAccount } from "./types";
import {
  GOOGLE_JWKS,
  GOOGLE_REVOKE,
  GOOGLE_TOKEN,
  googleClientId,
  googleClientSecret,
  verifyGoogleIdToken,
  type GoogleJwks,
} from "./google-oauth";

export class GoogleError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type TokenResponse = {
  access_token?: string;
  id_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
};

export async function exchangeGoogleCode(code: string, verifier: string, redirectUri: string) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: googleClientId(),
    code_verifier: verifier,
  });
  const secret = googleClientSecret();
  if (secret) body.set("client_secret", secret);

  const response = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const payload = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok) {
    throw new GoogleError(payload.error_description || payload.error || "Google refused the login.", response.status);
  }
  if (!payload.id_token) throw new GoogleError("Google did not return an identity token.");
  return payload;
}

export async function fetchGoogleJwks(): Promise<GoogleJwks> {
  const response = await fetch(GOOGLE_JWKS, { cache: "no-store" });
  const payload = (await response.json().catch(() => null)) as GoogleJwks | null;
  if (!response.ok || !payload || !Array.isArray(payload.keys)) {
    throw new GoogleError("Could not read Google signing keys.", response.status || 502);
  }
  return payload;
}

export async function linkedGoogleAccount(
  idToken: string,
  nonce: string,
  accessToken?: string,
): Promise<{ account: GoogleAccount; accessToken?: string }> {
  const claims = verifyGoogleIdToken(idToken, await fetchGoogleJwks(), {
    clientId: googleClientId(),
    nonce,
  });
  return {
    account: {
      sub: claims.sub,
      email: claims.email,
      name: claims.name,
      picture: httpsUrl(claims.picture),
      linkedAt: new Date().toISOString(),
    },
    accessToken: accessToken?.trim() || undefined,
  };
}

export async function revokeGoogleToken(token: string) {
  const trimmed = token.trim();
  if (!trimmed) return;
  try {
    await fetch(GOOGLE_REVOKE, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: trimmed }),
    });
  } catch {
    // Local unlink still proceeds if Google cannot be reached.
  }
}
