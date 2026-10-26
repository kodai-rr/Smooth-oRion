import { randomBytes } from "crypto";
import type { Creds } from "./session";
import type { SessionData, SpotifyUser } from "./types";

const AUTHORIZE = "https://accounts.spotify.com/authorize";
const TOKEN = "https://accounts.spotify.com/api/token";
const API = "https://api.spotify.com/v1";

export const SCOPES = [
  "user-read-currently-playing",
  "user-read-playback-state",
  "user-read-recently-played",
].join(" ");

export class SpotifyError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type NowPlaying = {
  title: string;
  artists: string;
  album: string;
  art?: string;
  url: string;
  progressMs: number;
  durationMs: number;
  isPlaying: boolean;
};

export type RecentTrack = {
  title: string;
  artists: string;
  art?: string;
  url: string;
  playedAt: string;
};

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};

export function spotifyState() {
  return randomBytes(16).toString("hex");
}

export function authorizeUrl(clientId: string, redirectUri: string, state: string) {
  const query = [
    "response_type=code",
    `client_id=${encodeURIComponent(clientId)}`,
    `redirect_uri=${encodeURIComponent(redirectUri)}`,
    `scope=${encodeURIComponent(SCOPES)}`,
    `state=${encodeURIComponent(state)}`,
  ].join("&");
  return `${AUTHORIZE}?${query}`;
}

function basic(creds: Creds) {
  return `Basic ${Buffer.from(`${creds.spotifyClientId}:${creds.spotifyClientSecret}`).toString("base64")}`;
}

async function spotifyFetch(url: string, init: RequestInit) {
  try {
    return await fetch(url, init);
  } catch (error) {
    const cause = error instanceof Error ? (error as { cause?: { code?: string } }).cause : undefined;
    const offline = cause?.code === "ENOTFOUND" || cause?.code === "EAI_AGAIN" || cause?.code === "ECONNREFUSED" || cause?.code === "ENETUNREACH";
    throw new SpotifyError(
      offline
        ? "Could not reach Spotify from this machine. Check the connection, then link again."
        : "Could not reach Spotify. Link again in a moment.",
      502,
    );
  }
}

async function tokenRequest(creds: Creds, body: URLSearchParams): Promise<TokenResponse> {
  const response = await spotifyFetch(TOKEN, {
    method: "POST",
    headers: {
      Authorization: basic(creds),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new SpotifyError(readError(payload) || "Spotify refused the connection.", response.status);
  }
  return payload as TokenResponse;
}

export function exchangeCode(creds: Creds, code: string, redirectUri: string) {
  return tokenRequest(
    creds,
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  );
}

export function refreshAccess(creds: Creds, refreshToken: string) {
  return tokenRequest(
    creds,
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
}

export async function fetchProfile(token: string): Promise<SpotifyUser> {
  const response = await spotifyFetch(`${API}/me`, { headers: { Authorization: `Bearer ${token}` } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new SpotifyError(readError(payload) || "Could not read the Spotify profile.", response.status);
  const image = Array.isArray(payload.images) ? payload.images[0]?.url : undefined;
  return {
    id: String(payload.id || ""),
    name: String(payload.display_name || payload.id || "Spotify"),
    image,
  };
}

export async function fetchNow(token: string): Promise<NowPlaying | null> {
  const response = await spotifyFetch(`${API}/me/player/currently-playing`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (response.status === 204 || !payload?.item) return null;
  if (!response.ok) throw new SpotifyError(readError(payload) || "Could not read what Spotify is playing.", response.status);
  return mapTrack(payload.item, payload.progress_ms || 0, Boolean(payload.is_playing));
}

export async function fetchRecent(token: string): Promise<RecentTrack[]> {
  const response = await spotifyFetch(`${API}/me/player/recently-played?limit=5`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) return [];
  const items = Array.isArray(payload.items) ? payload.items : [];
  return items.map((item: { track?: TrackLike; played_at?: string }) => {
    const track = mapTrack(item.track, 0, false);
    return {
      title: track.title,
      artists: track.artists,
      art: track.art,
      url: track.url,
      playedAt: item.played_at || "",
    };
  });
}

export async function spotifyToken(session: SessionData, creds: Creds) {
  if (!session.spotify?.accessToken) throw new SpotifyError("Connect Spotify first.", 401);
  if (session.spotify.expiresAt - Date.now() > 60_000) return session.spotify.accessToken;
  if (!session.spotify.refreshToken) throw new SpotifyError("The Spotify session expired. Connect again.", 401);
  const next = await refreshAccess(creds, session.spotify.refreshToken);
  session.spotify.accessToken = next.access_token;
  session.spotify.refreshToken = next.refresh_token || session.spotify.refreshToken;
  session.spotify.expiresAt = Date.now() + (next.expires_in || 3600) * 1000;
  return session.spotify.accessToken;
}

type TrackLike = {
  name?: string;
  duration_ms?: number;
  external_urls?: { spotify?: string };
  artists?: { name?: string }[];
  album?: { name?: string; images?: { url?: string }[] };
};

function mapTrack(item: TrackLike | undefined, progressMs: number, isPlaying: boolean): NowPlaying {
  const images = item?.album?.images || [];
  const art = images[1]?.url || images[0]?.url;
  return {
    title: item?.name || "Unknown track",
    artists: (item?.artists || []).map((artist) => artist.name).filter(Boolean).join(", ") || "Unknown artist",
    album: item?.album?.name || "",
    art,
    url: item?.external_urls?.spotify || "https://open.spotify.com",
    progressMs,
    durationMs: item?.duration_ms || 0,
    isPlaying,
  };
}

function readError(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as { error?: { message?: string } | string; error_description?: string };
  if (typeof record.error === "string") return record.error_description || record.error;
  return record.error?.message || record.error_description || "";
}
