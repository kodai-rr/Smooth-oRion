import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, createSign } from "node:crypto";
import test from "node:test";
import {
  DEFAULT_GOOGLE_CLIENT_ID,
  GOOGLE_AUTH,
  GOOGLE_SCOPES,
  googleAuthorizeUrl,
  googleCallbackPath,
  googleClaimsOk,
  googleNonceOk,
  googlePkcePair,
  googleStateOk,
  verifyGoogleIdToken,
  type GoogleJwk,
} from "./google-oauth.ts";

function b64url(value: Buffer | string) {
  return Buffer.from(value).toString("base64url");
}

function signJwt(payload: Record<string, unknown>, privateKey: string, kid: string) {
  const header = b64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const signingInput = `${header}.${body}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  return `${signingInput}.${signer.sign(privateKey).toString("base64url")}`;
}

test("PKCE pair uses an S256 challenge with separate state and nonce", () => {
  const pair = googlePkcePair();
  assert.equal(pair.challenge, createHash("sha256").update(pair.verifier).digest("base64url"));
  assert.ok(pair.verifier.length >= 43);
  assert.notEqual(pair.verifier, pair.state);
  assert.notEqual(pair.state, pair.nonce);
  assert.notEqual(pair.verifier, pair.nonce);
});

test("authorize URL is raw Google OAuth 2.0 PKCE with no secret or SDK", () => {
  const url = new URL(
    googleAuthorizeUrl(
      DEFAULT_GOOGLE_CLIENT_ID,
      "http://127.0.0.1:3001/api/google/callback",
      "challenge",
      "state",
      "nonce",
    ),
  );
  assert.equal(url.origin + url.pathname, GOOGLE_AUTH);
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), "challenge");
  assert.equal(url.searchParams.get("client_id"), DEFAULT_GOOGLE_CLIENT_ID);
  assert.equal(url.searchParams.get("scope"), GOOGLE_SCOPES);
  assert.equal(url.searchParams.get("state"), "state");
  assert.equal(url.searchParams.get("nonce"), "nonce");
  assert.equal(url.searchParams.get("prompt"), "select_account");
  assert.equal(url.searchParams.get("client_secret"), null);
  assert.equal(googleCallbackPath(), "/api/google/callback");
});

test("state and nonce checks reject missing or mismatched values", () => {
  assert.equal(googleStateOk({ state: "abc123" }, "abc123"), true);
  assert.equal(googleStateOk({ state: "abc123" }, "abc124"), false);
  assert.equal(googleStateOk({ state: "abc123" }, null), false);
  assert.equal(googleStateOk(undefined, "abc123"), false);
  assert.equal(googleNonceOk("nonce-1", "nonce-1"), true);
  assert.equal(googleNonceOk("nonce-1", "nonce-2"), false);
  assert.equal(googleNonceOk("nonce-1", undefined), false);
});

test("id_token claims require issuer, audience, expiry, and nonce", () => {
  const now = Date.now();
  const good = {
    iss: "https://accounts.google.com",
    aud: DEFAULT_GOOGLE_CLIENT_ID,
    exp: Math.floor(now / 1000) + 600,
    iat: Math.floor(now / 1000),
    nonce: "nonce-ok",
    sub: "google-sub-1",
    email: "pilot@example.com",
    name: "Pilot",
  };
  const claims = googleClaimsOk(good, { clientId: DEFAULT_GOOGLE_CLIENT_ID, nonce: "nonce-ok", now });
  assert.equal(claims.sub, "google-sub-1");
  assert.equal(claims.email, "pilot@example.com");

  assert.throws(() => googleClaimsOk({ ...good, iss: "https://evil.example" }, { clientId: DEFAULT_GOOGLE_CLIENT_ID, nonce: "nonce-ok", now }));
  assert.throws(() => googleClaimsOk({ ...good, aud: "other-client" }, { clientId: DEFAULT_GOOGLE_CLIENT_ID, nonce: "nonce-ok", now }));
  assert.throws(() => googleClaimsOk({ ...good, exp: Math.floor(now / 1000) - 120 }, { clientId: DEFAULT_GOOGLE_CLIENT_ID, nonce: "nonce-ok", now }));
  assert.throws(() => googleClaimsOk({ ...good, nonce: "other" }, { clientId: DEFAULT_GOOGLE_CLIENT_ID, nonce: "nonce-ok", now }));
});

test("id_token signature verifies against a local JWKS", () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" }) as GoogleJwk;
  jwk.kid = "test-key";
  jwk.alg = "RS256";
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt(
    {
      iss: "accounts.google.com",
      aud: DEFAULT_GOOGLE_CLIENT_ID,
      exp: now + 600,
      iat: now,
      nonce: "nonce-ok",
      sub: "google-sub-2",
      email: "orion@example.com",
      name: "Orion",
    },
    privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    "test-key",
  );
  const claims = verifyGoogleIdToken(token, { keys: [jwk] }, { clientId: DEFAULT_GOOGLE_CLIENT_ID, nonce: "nonce-ok" });
  assert.equal(claims.email, "orion@example.com");
  assert.throws(() =>
    verifyGoogleIdToken(`${token}x`, { keys: [jwk] }, { clientId: DEFAULT_GOOGLE_CLIENT_ID, nonce: "nonce-ok" }),
  );
});
