"use client";

import { useState } from "react";
import { shareMark, shareableAddresses } from "@/lib/relay-share";

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "-9999px";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    field.remove();
    return ok;
  }
}

export default function RelayShare({ addresses, title = "Credentials", note }: { addresses: { label: string; url: string }[]; title?: string; note?: string }) {
  const [copied, setCopied] = useState("");
  const shareable = shareableAddresses(addresses.map((item) => item.url));

  async function copy(value: string) {
    const ok = await copyText(value);
    setCopied(ok ? value : "");
  }

  if (!addresses.length) return null;

  return (
    <section className="relay-share" aria-label={`${title} for this relay`}>
      <header>
        <strong>{title}</strong>
        <em>{shareable.length ? `${shareable.length} address${shareable.length === 1 ? "" : "es"} can be shared` : "No shareable address on this computer"}</em>
      </header>
      <p>{note || "New clients paste a shareable address into Join relay. This computer only stays on this machine."}</p>
      <ul>
        {addresses.map((item) => {
          const mark = shareMark(item.url);
          return (
            <li key={item.url} data-share={mark.share ? "yes" : "no"}>
              <div>
                <strong>{mark.label}</strong>
                <em>{mark.note}</em>
                <code>{item.url}</code>
              </div>
              {mark.share ? (
                <button type="button" onClick={() => void copy(item.url)}>{copied === item.url ? "Copied" : "Copy"}</button>
              ) : (
                <span>Not for sharing</span>
              )}
            </li>
          );
        })}
      </ul>
      {shareable.length ? (
        <button type="button" className="relay-share-all" onClick={() => void copy(shareable.join("\n"))}>{copied === shareable.join("\n") ? "Copied shareable addresses" : "Copy shareable addresses"}</button>
      ) : null}
    </section>
  );
}
