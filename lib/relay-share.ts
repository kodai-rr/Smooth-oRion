export type ShareMark = {
  share: boolean;
  label: string;
  note: string;
};

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function octets(host: string) {
  const parts = host.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return parts;
}

/** Say whether a new client can use this address, and why. */
export function shareMark(url: string): ShareMark {
  const host = hostOf(url);
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return {
      share: false,
      label: "This computer only",
      note: "Do not share this address. It works only on this computer.",
    };
  }
  const parts = octets(host);
  if (parts && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) {
    return {
      share: true,
      label: "Can share",
      note: "Share with people on this overlay network.",
    };
  }
  if (parts && (parts[0] === 10 || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31))) {
    return {
      share: true,
      label: "Can share",
      note: "Share with people on this network.",
    };
  }
  return {
    share: true,
    label: "Can share",
    note: "Share with people who can reach this address.",
  };
}

export function shareableAddresses(urls: string[]) {
  return urls.filter((url) => shareMark(url).share);
}
