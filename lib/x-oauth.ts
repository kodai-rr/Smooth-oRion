import { createHash, randomBytes } from "crypto";

export const SCOPES = "tweet.read tweet.write users.read offline.access";

export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("hex");
  return { verifier, challenge, state };
}

export function authorizeUrl(clientId: string, redirectUri: string, challenge: string, state: string) {
  const query = [
    "response_type=code",
    `client_id=${encodeURIComponent(clientId)}`,
    `redirect_uri=${encodeURIComponent(redirectUri)}`,
    `scope=${encodeURIComponent(SCOPES)}`,
    `state=${encodeURIComponent(state)}`,
    `code_challenge=${encodeURIComponent(challenge)}`,
    "code_challenge_method=S256",
  ].join("&");
  return `https://x.com/i/oauth2/authorize?${query}`;
}
