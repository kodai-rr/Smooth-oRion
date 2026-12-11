"use client";

import { useEffect, useState } from "react";
import pkg from "@/package.json";

type Row = { name: string; version: string; license: string; author: string; repository: string };

const MODELS = [
  ["Whisper base", "OpenAI", "MIT on github.com/openai/whisper. The Hugging Face card also says Apache-2.0.", "https://huggingface.co/Xenova/whisper-base", "Downloaded when translation is turned on. Not inside the installer."],
  ["NLLB-200", "Meta", "CC-BY-NC-4.0", "https://huggingface.co/facebook/nllb-200-distilled-600M", "Free for non-commercial use. Downloaded only for a subtitle language other than English or Original. Not inside the installer."],
  ["ONNX Runtime", "Microsoft", "MIT", "https://github.com/microsoft/onnxruntime", "Runs the Whisper model. Weights are separate."],
];

export default function OssLicences() {
  const [rows, setRows] = useState<Row[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/oss-inventory.json", { signal: ctrl.signal, cache: "no-store" })
      .then((response) => response.json())
      .then((body: { packages?: Row[] }) => setRows(Array.isArray(body.packages) ? body.packages : []))
      .catch(() => setFailed(true));
    return () => ctrl.abort();
  }, []);
  return (
    <article className="card" style={{ gridColumn: "1 / -1" }}>
      <h2>Open source licences</h2>
      <p>Smooth Orion {pkg.version}. Copyright 2026 Zyntrex Studios Ltd. The application code is Apache License 2.0, SPDX Apache-2.0. You may use Smooth Orion for free for non-commercial purposes.</p>
      <p>That licence covers Smooth Orion's own code. It does not cover the libraries or models below, and it is not a privacy policy or a claim over anyone's chats, files, or broadcasts. libvips stays LGPL-3.0-or-later.</p>
      <p>
        <a href="https://www.apache.org/licenses/LICENSE-2.0" target="_blank" rel="noreferrer">Apache License 2.0</a>
        {" · "}
        <a href="https://github.com/kodai-rr/wildcardProjectnexim" target="_blank" rel="noreferrer">Source</a>
        {" · "}
        <a href="https://github.com/kodai-rr/Smooth-oRion" target="_blank" rel="noreferrer">Releases</a>
      </p>
      <h3>AI models</h3>
      <ul className="release-list">
        {MODELS.map(([name, publisher, licence, source, note]) => (
          <li key={name}>
            <strong>{name}</strong>
            <span>{publisher} · {licence}</span>
            <span>{note}</span>
            <a href={source} target="_blank" rel="noreferrer">{source}</a>
          </li>
        ))}
      </ul>
      <h3>Third-party components</h3>
      {failed ? <p>The licence inventory could not be loaded.</p> : null}
      <ul className="release-list">
        {rows.map((row) => (
          <li key={`${row.name}@${row.version}`}>
            <strong>{row.name}</strong>
            <span>{row.version} · {row.license || "Licence not recorded"}{row.author ? ` · ${row.author}` : ""}</span>
            {row.repository ? <a href={row.repository} target="_blank" rel="noreferrer">{row.repository}</a> : null}
          </li>
        ))}
      </ul>
    </article>
  );
}
