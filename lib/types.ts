export type XUser = {
  id: string;
  name: string;
  username: string;
  profileImageUrl?: string;
};

export type Posted = {
  id: string;
  text: string;
  url: string;
  createdAt: string;
};

export type DayCount = {
  replies: number;
  drafts: number;
  posts: number;
};

export type Stats = {
  replies: number;
  drafts: number;
  posts: number;
  days: Record<string, DayCount>;
};

export type SpotifyUser = {
  id: string;
  name: string;
  image?: string;
};

export type GoogleAccount = {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  linkedAt: string;
};

export type SessionData = {
  xaiApiKey?: string;
  xClientId?: string;
  xClientSecret?: string;
  spotifyClientId?: string;
  spotifyClientSecret?: string;
  provider?: string;
  model?: string;
  providerKeys?: Partial<Record<"openrouter" | "groq" | "gemini" | "openai" | "anthropic", string>>;
  oauth?: {
    state: string;
    verifier: string;
  };
  spotifyOauth?: {
    state: string;
  };
  googleOauth?: {
    state: string;
    verifier: string;
    nonce: string;
  };
  x?: {
    accessToken: string;
    refreshToken?: string;
    expiresAt: number;
    user: XUser;
  };
  spotify?: {
    accessToken: string;
    refreshToken?: string;
    expiresAt: number;
    user: SpotifyUser;
  };
  google?: GoogleAccount & {
    accessToken?: string;
  };
  posts?: Posted[];
  stats?: Stats;
  grokWebhookUrl?: string;
  grokWebhookToken?: string;
  mcpEnabled?: boolean;
  mcpToken?: string;
  notes?: { id: string; text: string; at: string }[];
};

export type PublicSession = {
  grok: boolean;
  grokSource: "saved" | "environment" | null;
  xConfigured: boolean;
  xSource: "saved" | "environment" | null;
  xConnected: boolean;
  spotifyConfigured: boolean;
  spotifySource: "saved" | "environment" | null;
  spotifyConnected: boolean;
  spotifyUser: SpotifyUser | null;
  googleConnected: boolean;
  googleUser: GoogleAccount | null;
  user: XUser | null;
  posts: Posted[];
  stats: Stats;
  provider: string;
  model: string;
  modelLabel: string;
  tier: "free" | "paid";
  llm: boolean;
  llmSource: "saved" | "environment" | null;
  keys: Record<string, boolean>;
  savedKeys: Record<string, boolean>;
  callbackUrl: string;
  spotifyCallbackUrl: string;
  googleCallbackUrl: string;
  grokBotConfigured: boolean;
  mcpEnabled: boolean;
  mcpUrl: string;
  notes: { id: string; text: string; at: string }[];
};
