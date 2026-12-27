"use client";

import Fold from "./fold";

export default function AboutPolicy() {
  return (
    <article className="card about-policy" style={{ gridColumn: "1 / -1" }}>
      <h2>Policy</h2>
      <p>Smooth Orion is a local-first studio. This page explains, in plain English, what stays on this device, what can leave it, and how the app is licensed.</p>
      <div className="fold-stack">
        <Fold title="Local-first privacy" summary="Chats, notes, identity, and the activity log stay on this device unless you choose to send something.">
          <p>Smooth Orion works without an account. A guest name is created on this device. A permanent name, recovery key, chats, drafts, and preferences stay here unless you copy or send them yourself.</p>
          <p>The developers do not run a Smooth Orion account service that stores your chats. Relays can see who is signalling. They cannot read sealed messages.</p>
        </Fold>
        <Fold title="What stays on this device" summary="Identity, chats, files you keep, preferences, keys, and the Activity Log remain local.">
          <ul>
            <li>Profile name, picture, and recovery key</li>
            <li>Inbox messages, groups, and saved Global Chat items</li>
            <li>Studio drafts, notes, and appearance choices</li>
            <li>Linked-account tokens, stored encrypted on this device</li>
            <li>The Activity Log, including host, route, status, and latency for recorded calls</li>
          </ul>
        </Fold>
        <Fold title="Outbound network calls" summary="The app calls outside hosts only for features you open, such as headlines, sky data, streams, and release checks.">
          <p>When a feature needs the network, Smooth Orion records the host, resolved IP when the server made the call, method, route, status, and latency. Tokens and secret query values are hidden.</p>
          <ul>
            <li>World headlines from public RSS feeds</li>
            <li>Sola Skimer sky and flight pictures</li>
            <li>Live stream lists, maps, and public media</li>
            <li>Release checks against the project source</li>
          </ul>
          <p>Local-only mode pauses those outside fetches. Pages already on this device keep working. Glass Box lists the latest outside hosts from the Activity Log.</p>
        </Fold>
        <Fold title="Third-party integrations" summary="A model, X, Google, Spotify, Grok Bot, and the MCP bridge stay off until you connect them.">
          <p>Account linking is optional. The rest of the studio works without it. When you connect a service, that service receives only the request needed for the action you asked for, such as drafting, posting, now-playing, or a webhook send.</p>
          <p>Connect X uses OAuth 2.0 with PKCE. Preview and share on X can work without an API key. Google linking uses direct OAuth 2.0 + PKCE with no Google SDKs or telemetry. A Grok Bot webhook requires HTTPS, rejects IP addresses, and keeps the bearer token encrypted on this device. The MCP bridge stays off until you turn it on.</p>
        </Fold>
        <Fold title="Activity Log" summary="The log records network calls, integrations, errors, and key session or update events. Clicks and typing are not recorded.">
          <p>The Activity Log is a diagnostic record on this device. It does not record clicks, typing, or page navigation. You can search it, filter it, expand a row, and export JSON or CSV.</p>
        </Fold>
        <Fold title="Licence and publisher" summary="Smooth Orion’s own code is Apache License 2.0, copyright 2026 Zyntrex Studios Ltd.">
          <p>Smooth Orion is published by Kodai-rr of Zyntrex Studios Ltd. The application code is Apache License 2.0, SPDX Apache-2.0. You may use Smooth Orion for free for non-commercial purposes, including personal use.</p>
          <p>That licence covers Smooth Orion’s own code. It does not cover third-party libraries or AI model weights, and it is not a claim over anyone’s chats, files, or broadcasts. libvips stays LGPL-3.0-or-later. The full licence text and third-party notices are on the Licences tab.</p>
        </Fold>
      </div>
    </article>
  );
}
