#!/usr/bin/env node
// Local stdio MCP helper. Grok Bot talks to this process; this process talks only
// to the Smooth Orion bridge on this computer, using the scoped token.

import { stdin, stdout } from "node:process";

const endpoint = process.env.ORION_MCP_URL || "";
const token = process.env.ORION_MCP_TOKEN || "";

const local = endpoint.startsWith("http://127.0.0.1/") || endpoint.startsWith("http://localhost/");
const remote = endpoint.startsWith("https://") && !/^https:\/\/(\d{1,3}\.){3}\d{1,3}([/:]|$)/.test(endpoint);
if (!local && !remote) {
  stderr("Set ORION_MCP_URL to the Smooth Orion MCP address from Account linking.");
  process.exit(1);
}
if (token.length < 8) {
  stderr("Set ORION_MCP_TOKEN to the scoped token from Account linking.");
  process.exit(1);
}

let buffer = "";
stdin.setEncoding("utf8");
stdin.on("data", (chunk) => {
  buffer += chunk;
  let cut = buffer.indexOf("\n");
  while (cut >= 0) {
    const line = buffer.slice(0, cut).trim();
    buffer = buffer.slice(cut + 1);
    if (line) void forward(line);
    cut = buffer.indexOf("\n");
  }
});

async function forward(line) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: line,
    });
    const text = await response.text();
    if (text.trim()) stdout.write(`${text.trim()}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The bridge did not answer.";
    stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message } })}\n`);
  }
}

function stderr(text) {
  process.stderr.write(`${text}\n`);
}
