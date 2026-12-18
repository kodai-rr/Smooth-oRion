import { createHash, randomBytes } from "crypto";
import type { Creds } from "./session";
import { bump } from "./stats";
import type { SessionData, XUser } from "./types";

const AUTHORIZE = "https://x.com/i/oauth2/authorize";
const TOKEN = "https://api.x.com/2/oauth2/token";
const API = "https://api.x.com/2";

export const SCOPES = "tweet.read tweet.write users.read offline.access";

export class XError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
};

export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(16).toString("hex");
  return { verifier, challenge, state };
}

export function authorizeUrl(clientId: string, redirectUri: string, challenge: string, state: string) {
  const query = [
    `response_type=code`,
    `client_id=${encodeURIComponent(clientId)}`,
    `redirect_uri=${encodeURIComponent(redirectUri)}`,
    `scope=${encodeURIComponent(SCOPES)}`,
    `state=${encodeURIComponent(state)}`,
    `code_challenge=${encodeURIComponent(challenge)}`,
    `code_challenge_method=S256`,
  ].join("&");
  return `${AUTHORIZE}?${query}`;
}

function basic(creds: Creds) {
  if (!creds.xClientSecret) return null;
  return `Basic ${Buffer.from(`${creds.xClientId}:${creds.xClientSecret}`).toString("base64")}`;
}

async function tokenRequest(creds: Creds, body: URLSearchParams): Promise<TokenResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  const authorization = basic(creds);
  if (authorization) headers.Authorization = authorization;
  body.set("client_id", creds.xClientId);

  const response = await fetch(TOKEN, { method: "POST", headers, body });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new XError(readXError(payload) || "X refused the login.", response.status);
  }
  return payload as TokenResponse;
}

export function exchangeCode(creds: Creds, code: string, verifier: string, redirectUri: string) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
  return tokenRequest(creds, body);
}

export function refreshAccess(creds: Creds, refreshToken: string) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  return tokenRequest(creds, body);
}

export async function fetchMe(token: string): Promise<XUser> {
  const response = await fetch(`${API}/users/me?user.fields=profile_image_url`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new XError(readXError(payload) || "Could not read the X profile.", response.status);
  }
  const user = payload.data;
  if (!user?.id || !user?.username) throw new XError("X returned an incomplete profile.");
  return {
    id: user.id,
    name: user.name || user.username,
    username: user.username,
    profileImageUrl: user.profile_image_url?.replace("_normal", "_bigger"),
  };
}

export async function createPost(token: string, text: string) {
  const response = await fetch(`${API}/tweets`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new XError(readXError(payload) || "X rejected the post.", response.status);
  }
  const id = payload?.data?.id as string | undefined;
  if (!id) throw new XError("X did not return a post id.");
  return id;
}

export async function authorizedToken(session: SessionData, creds: Creds) {
  if (!session.x?.accessToken || !session.x.user) {
    throw new XError("Connect X before posting.", 401);
  }
  if (session.x.expiresAt - Date.now() > 60_000) {
    return session.x.accessToken;
  }
  if (!session.x.refreshToken) {
    throw new XError("The X session expired. Connect again.", 401);
  }
  const next = await refreshAccess(creds, session.x.refreshToken);
  session.x.accessToken = next.access_token;
  session.x.refreshToken = next.refresh_token || session.x.refreshToken;
  session.x.expiresAt = Date.now() + (next.expires_in || 7200) * 1000;
  return session.x.accessToken;
}

export function rememberPost(session: SessionData, id: string, text: string) {
  const username = session.x?.user.username;
  const url = username
    ? `https://x.com/${username}/status/${id}`
    : `https://x.com/i/web/status/${id}`;
  const post = { id, text, url, createdAt: new Date().toISOString() };
  session.posts = [post, ...(session.posts ?? [])].slice(0, 8);
  bump(session, "posts");
  return post;
}

function readXError(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as {
    detail?: string;
    title?: string;
    error_description?: string;
    errors?: { message?: string }[];
  };
  return (
    record.errors?.find((item) => item.message)?.message ||
    record.detail ||
    record.error_description ||
    record.title ||
    ""
  );
}
