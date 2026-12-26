"use client";

import { useEffect, useState } from "react";
import { keptHandle, ownerBlock } from "@/lib/name-chain";
import { myFriendPublic } from "@/lib/chat-keep";
import { fingerprintOf, type Bond, type TrustBook } from "@/lib/trust";

type Person = { id: string; name: string };
type Tab = "friends" | "requests" | "discover" | "blocked" | "privacy";

export default function TrustPanel({
  book,
  people,
  online,
  onRequest,
  onOpen,
  onRemove,
  onBlock,
  onUnblock,
  onCancel,
  onDecline,
  onAccept,
  onPrivacy,
  onTrustPeer,
}: {
  book: TrustBook;
  people: Person[];
  online: string[];
  onRequest: (person: Person) => void;
  onOpen: (bond: Bond) => void;
  onRemove: (bond: Bond) => void;
  onBlock: (bond: Bond) => void;
  onUnblock: (bond: Bond) => void;
  onCancel: (bond: Bond) => void;
  onDecline: (bond: Bond, silent: boolean) => void;
  onAccept: (bond: Bond) => void;
  onPrivacy: (discover: TrustBook["privacy"]["discover"], silentDecline: boolean) => void;
  onTrustPeer: (bond: Bond) => void;
}) {
  const [tab, setTab] = useState<Tab>("friends");
  const [query, setQuery] = useState("");
  const [ask, setAsk] = useState<Person | null>(null);
  const [confirm, setConfirm] = useState<"" | "accept" | "decline" | "remove" | "block">("");
  const [target, setTarget] = useState<Bond | null>(null);
  const [selfSign, setSelfSign] = useState("");
  const [selfDevice, setSelfDevice] = useState("");

  useEffect(() => {
    const name = keptHandle();
    const block = name ? ownerBlock(name) : null;
    if (block) void fingerprintOf(block.owner).then((mark) => setSelfSign(mark.fingerprint));
    void myFriendPublic().then((raw) => fingerprintOf(raw).then((mark) => setSelfDevice(mark.fingerprint)));
  }, []);

  const needle = query.trim().toLowerCase();
  const friends = book.bonds.filter((item) => item.state === "accepted" && (!needle || `${item.display} ${item.name} ${item.fingerprint}`.toLowerCase().includes(needle)));
  const outgoing = book.bonds.filter((item) => item.state === "outgoing");
  const blocked = book.bonds.filter((item) => item.state === "blocked");
  const incoming = book.bonds.filter((item) => item.state === "incoming");
  const onlineCount = friends.filter((item) => online.includes(item.name)).length;
  const known = new Set(book.bonds.filter((item) => item.state === "accepted" || item.state === "blocked" || item.state === "outgoing").map((item) => item.name));

  return (
    <div className="trust-panel">
      <header>
        <strong>Your network is protected</strong>
        <em>Friendships need a signed approval from both peers. A username is not an identity.</em>
        <p>{friends.length} friends · {incoming.length + outgoing.length} requests · {onlineCount} online</p>
        {selfSign ? <code>Signing {selfSign}</code> : null}
        {selfDevice ? <code>Device {selfDevice}</code> : null}
      </header>
      <div className="chat-filters" role="tablist" aria-label="Trust">
        {([
          ["friends", "Friends"],
          ["requests", "Requests"],
          ["discover", "Discover"],
          ["blocked", "Blocked"],
          ["privacy", "Privacy"],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-active={tab === id ? "true" : "false"} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <label className="trust-search">
        <input value={query} placeholder="Search friends or fingerprint" aria-label="Search friends or fingerprint" onChange={(event) => setQuery(event.target.value)} />
      </label>
      {tab === "friends" ? friends.map((bond) => (
        <article key={bond.room || bond.name} className="trust-card">
          <strong>{bond.display || bond.name}</strong>
          <em>{online.includes(bond.name) ? "Online · connected" : "Friend · offline"}</em>
          <code>{bond.fingerprint || "Fingerprint after they accept"}</code>
          {bond.peer && bond.fingerprint && book.bonds.some((item) => item.name === bond.name && item.state === "removed") ? null : null}
          <div>
            <button className="trust-go" type="button" onClick={() => onOpen(bond)}>Message</button>
            <button className="trust-warn" type="button" onClick={() => { setTarget(bond); setConfirm("remove"); }}>Remove</button>
            <button className="trust-stop" type="button" onClick={() => { setTarget(bond); setConfirm("block"); }}>Block</button>
          </div>
        </article>
      )) : null}
      {tab === "friends" && !friends.length ? <p className="note">No friends yet. Discover someone in global chat, then both of you approve.</p> : null}
      {tab === "requests" ? (
        <>
          <h3>Incoming ({incoming.length})</h3>
          {incoming.map((bond) => (
            <article key={bond.name} className="trust-card">
              <strong>{bond.display || bond.name}</strong>
              <em>Verified only after you accept their key</em>
              <code>{bond.fingerprint || bond.name}</code>
              <div>
                <button className="trust-go" type="button" onClick={() => { setTarget(bond); setConfirm("accept"); }}>Accept</button>
                <button className="trust-warn" type="button" onClick={() => { setTarget(bond); setConfirm("decline"); }}>Decline</button>
              </div>
            </article>
          ))}
          <h3>Outgoing ({outgoing.length})</h3>
          {outgoing.map((bond) => (
            <article key={bond.room} className="trust-card">
              <strong>{bond.display || bond.name}</strong>
              <em>{bond.delivery === "waiting" ? "Waiting for peer" : bond.delivery === "sent" ? "Pending" : "Sending"}</em>
              <div><button type="button" onClick={() => onCancel(bond)}>Cancel request</button></div>
            </article>
          ))}
        </>
      ) : null}
      {tab === "discover" ? (
        <>
          <p className="note">People in global chat. The same username can belong to different keys. Compare fingerprints after they answer.</p>
          {people.filter((person) => !needle || person.name.includes(needle)).map((person) => (
            <article key={person.id} className="trust-card">
              <strong>{person.name}</strong>
              <em>{known.has(person.name) ? "Already in your network" : "Username only · not proof of identity"}</em>
              <div>{known.has(person.name) ? null : <button type="button" onClick={() => setAsk(person)}>Add</button>}</div>
            </article>
          ))}
        </>
      ) : null}
      {tab === "blocked" ? blocked.map((bond) => (
        <article key={bond.name} className="trust-card">
          <strong>{bond.display || bond.name}</strong>
          <code>{bond.fingerprint || "Blocked identity"}</code>
          <div><button type="button" onClick={() => onUnblock(bond)}>Unblock</button></div>
        </article>
      )) : null}
      {tab === "privacy" ? (
        <div className="trust-card">
          <strong>Who can find you</strong>
          {([
            ["room", "People in global chat"],
            ["id", "Only someone you already approved"],
            ["off", "Incoming requests off"],
          ] as const).map(([id, label]) => (
            <button key={id} className="trust-choice" type="button" data-active={book.privacy.discover === id ? "true" : "false"} onClick={() => onPrivacy(id, book.privacy.silentDecline)}>{label}</button>
          ))}
          <button className="trust-choice" type="button" aria-pressed={book.privacy.silentDecline} onClick={() => onPrivacy(book.privacy.discover, !book.privacy.silentDecline)}>
            Silent decline {book.privacy.silentDecline ? "on" : "off"}
          </button>
          <h3>Security activity</h3>
          {book.events.length ? book.events.slice(0, 12).map((event) => (
            <p key={event.id}><time>{new Date(event.at).toLocaleString()}</time> {event.text}</p>
          )) : <p className="note">No security events yet.</p>}
        </div>
      ) : null}
      {book.bonds.filter((item) => item.warn).map((bond) => (
        <p key={`${bond.name}-warn`} className="chat-fault" role="alert">
          {bond.display} presented a different key ({(bond.warn || "").slice(0, 8)}). Trust was not moved.
          <button type="button" onClick={() => onTrustPeer(bond)}>Keep the previous key</button>
        </p>
      ))}
      {ask ? (
        <div className="chat-banner" role="dialog" aria-label="Send friend request">
          <span>Send a friend request to {ask.name}? They must accept before a friendship exists. Their username is not their identity.</span>
          <button type="button" onClick={() => { onRequest(ask); setAsk(null); setTab("requests"); }}>Send request</button>
          <button type="button" className="quiet" onClick={() => setAsk(null)}>Cancel</button>
        </div>
      ) : null}
      {confirm === "accept" ? (
        <div className="chat-banner" role="dialog" aria-label="Accept friend request">
          <span>Accept {target?.display || "this peer"}? Both phones record the approval. Friend chat opens only after their key is verified.</span>
          <button type="button" onClick={() => { if (target) onAccept(target); setConfirm(""); }}>Confirm and accept</button>
          <button type="button" className="quiet" onClick={() => setConfirm("")}>Go back</button>
        </div>
      ) : null}
      {confirm === "decline" ? (
        <div className="chat-banner" role="dialog" aria-label="Decline friend request">
          <span>Decline this friend request? They are not blocked.</span>
          <button type="button" onClick={() => { if (target) onDecline(target, book.privacy.silentDecline); setConfirm(""); }}>Decline request</button>
          <button type="button" className="quiet" onClick={() => setConfirm("")}>Cancel</button>
        </div>
      ) : null}
      {confirm === "remove" && target ? (
        <div className="chat-banner" role="dialog" aria-label="Remove friend">
          <span>Remove {target.display}? Friend access ends on this device now. Messages stay until you delete them. A removal notice is sent when they are reachable.</span>
          <button type="button" onClick={() => { onRemove(target); setConfirm(""); }}>Remove friend</button>
          <button type="button" className="quiet" onClick={() => setConfirm("")}>Cancel</button>
        </div>
      ) : null}
      {confirm === "block" && target ? (
        <div className="chat-banner" role="dialog" aria-label="Block peer">
          <span>Block {target.display} on this device? Future requests from this key are refused. They are not told they were blocked. A new key would be a new identity.</span>
          <button type="button" onClick={() => { onBlock(target); setConfirm(""); }}>Confirm block</button>
          <button type="button" className="quiet" onClick={() => setConfirm("")}>Cancel</button>
        </div>
      ) : null}
    </div>
  );
}
