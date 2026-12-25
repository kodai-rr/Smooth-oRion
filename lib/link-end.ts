import type { SignalMode } from "./relay-plan";

export type LinkAction = "public" | "local" | "reconnect" | "none";

export type LinkEnd = {
  happened: string;
  recommend: string;
  action: LinkAction;
};

/** What ended, and a next step this app can take. No step outside the app. */
export function linkEndReason(input: { online: boolean; mode: SignalMode; relayOpen: boolean; ice?: string }): LinkEnd {
  if (!input.online) {
    if (input.mode === "local") {
      return {
        happened: "The peer connection ended. This device is offline.",
        recommend: "Connect again.",
        action: "reconnect",
      };
    }
    return {
      happened: "The peer connection ended. This device is offline.",
      recommend: "Use Local network. It does not need an internet connection.",
      action: "local",
    };
  }
  if (!input.relayOpen) {
    if (input.mode === "custom") {
      return {
        happened: "The peer connection ended. That relay address did not connect.",
        recommend: "Use Public relays.",
        action: "public",
      };
    }
    if (input.mode === "local") {
      return {
        happened: "The peer connection ended. Local network did not connect.",
        recommend: "Use Public relays.",
        action: "public",
      };
    }
    return {
      happened: "The peer connection ended. The public relays did not connect.",
      recommend: "Use Local network.",
      action: "local",
    };
  }
  if (input.ice === "failed") {
    if (input.mode === "local") {
      return {
        happened: "The peer connection ended. Local network cannot reach that person.",
        recommend: "Use Public relays.",
        action: "public",
      };
    }
    return {
      happened: "The peer connection ended. There is no path to that person.",
      recommend: "Use Local network if they are on this network.",
      action: "local",
    };
  }
  return {
    happened: "The peer connection ended. That person left.",
    recommend: "This room stays open.",
    action: "none",
  };
}
