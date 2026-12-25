"use client";

export default function PeerDial({ dial }: { dial?: { label: string; step: number } | null }) {
  const on = Boolean(dial);
  return (
    <div
      className="peer-dial"
      data-on={on ? "yes" : "no"}
      role="status"
      aria-live="polite"
      aria-hidden={!on}
      aria-label={dial?.label}
    >
      <span className="peer-dial-orbit" aria-hidden="true">
        <i />
        <b />
        <em />
      </span>
      <span>{dial?.label || "Connecting"}</span>
    </div>
  );
}
