import { createHash, createPublicKey, createVerify, randomBytes, timingSafeEqual } from "crypto";

export const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
export const GOOGLE_REVOKE = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_JWKS = "https://www.googleapis.com/oauth2/v3/certs";
export const GOOGLE_SCOPES = "openid email profile";
export const DEFAULT_GOOGLE_CLIENT_ID =
  "387556026108-nuhiat9umgaf5djvjrbdblssonp5oc0n.apps.googleusercontent.com";

const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const CLOCK_SKEW_SEC = 60;

export type GooglePkce = {
  verifier: string;
  challenge: string;
  state: string;
  nonce: string;
};

export type GoogleJwk = {
  kty?: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
};

export type GoogleJwks = {
  keys: GoogleJwk[];
};

export type GoogleClaims = {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  nonce: string;
  aud: string;
  iss: string;
  exp: number;
};

export function googleClientId() {
  return process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || DEFAULT_GOOGLE_CLIENT_ID;
}

export function googleClientSecret() {
  return process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || "";
}

export function googlePkcePair(): GooglePkce {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("hex");
  const nonce = randomBytes(16).toString("hex");
  return { verifier, challenge, state, nonce };
}

export function googleAuthorizeUrl(
  clientId: string,
  redirectUri: string,
  challenge: string,
  state: string,
  nonce: string,
) {
  const query = [
    "response_type=code",
    `client_id=${encodeURIComponent(clientId)}`,
    `redirect_uri=${encodeURIComponent(redirectUri)}`,
    `scope=${encodeURIComponent(GOOGLE_SCOPES)}`,
    `state=${encodeURIComponent(state)}`,
    `nonce=${encodeURIComponent(nonce)}`,
    `code_challenge=${encodeURIComponent(challenge)}`,
    "code_challenge_method=S256",
    "prompt=select_account",
  ].join("&");
  return `${GOOGLE_AUTH}?${query}`;
}

export function googleCallbackPath() {
  return "/api/google/callback";
}

export function sameSecret(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export function googleStateOk(pending: { state: string } | undefined, state: string | null) {
  return Boolean(pending && state && sameSecret(state, pending.state));
}

export function googleNonceOk(expected: string, actual: unknown) {
  return typeof actual === "string" && sameSecret(actual, expected);
}

function decodePart(part: string) {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
}

export function parseJwt(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new Error("Google returned an incomplete identity token.");
  }
  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  return {
    header,
    payload,
    signingInput: `${parts[0]}.${parts[1]}`,
    signature: parts[2],
  };
}

export function verifyRs256(signingInput: string, signature: string, jwk: GoogleJwk) {
  if (jwk.kty !== "RSA" || !jwk.n || !jwk.e) return false;
  const key = createPublicKey({ key: { kty: "RSA", n: jwk.n, e: jwk.e }, format: "jwk" });
  const verifier = createVerify("RSA-SHA256");
  verifier.update(signingInput);
  verifier.end();
  return verifier.verify(key, Buffer.from(signature, "base64url"));
}

function audienceOk(aud: unknown, clientId: string) {
  if (typeof aud === "string") return aud === clientId;
  return Array.isArray(aud) && aud.length === 1 && aud[0] === clientId;
}

export function googleClaimsOk(
  payload: Record<string, unknown>,
  expected: { clientId: string; nonce: string; now?: number },
): GoogleClaims {
  const now = Math.floor((expected.now ?? Date.now()) / 1000);
  const iss = typeof payload.iss === "string" ? payload.iss : "";
  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim() : "";
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const picture = typeof payload.picture === "string" ? payload.picture.trim() : "";
  const exp = typeof payload.exp === "number" ? payload.exp : Number(payload.exp);
  const iat = typeof payload.iat === "number" ? payload.iat : Number(payload.iat);

  if (!ISSUERS.has(iss)) throw new Error("Google identity token issuer did not match.");
  if (!audienceOk(payload.aud, expected.clientId)) throw new Error("Google identity token audience did not match.");
  if (typeof payload.azp === "string" && payload.azp !== expected.clientId) {
    throw new Error("Google identity token authorized party did not match.");
  }
  if (!Number.isFinite(exp) || exp + CLOCK_SKEW_SEC < now) throw new Error("Google identity token expired.");
  if (Number.isFinite(iat) && iat - CLOCK_SKEW_SEC > now) throw new Error("Google identity token is not valid yet.");
  if (!googleNonceOk(expected.nonce, payload.nonce)) throw new Error("Google identity token nonce did not match.");
  if (!sub) throw new Error("Google identity token is missing a subject.");
  if (!email) throw new Error("Google identity token is missing an email.");

  return {
    sub,
    email,
    name: name || email,
    picture: picture || undefined,
    nonce: expected.nonce,
    aud: expected.clientId,
    iss,
    exp,
  };
}

export function verifyGoogleIdToken(
  idToken: string,
  jwks: GoogleJwks,
  expected: { clientId: string; nonce: string; now?: number },
) {
  const parsed = parseJwt(idToken);
  if (parsed.header.alg !== "RS256") throw new Error("Google identity token used an unexpected algorithm.");
  const kid = typeof parsed.header.kid === "string" ? parsed.header.kid : "";
  const jwk = jwks.keys.find((key) => key.kid === kid && (!key.alg || key.alg === "RS256"));
  if (!jwk) throw new Error("Google identity token signing key was not found.");
  if (!verifyRs256(parsed.signingInput, parsed.signature, jwk)) {
    throw new Error("Google identity token signature did not verify.");
  }
  return googleClaimsOk(parsed.payload, expected);
}
