"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AtSign, LoaderCircle, Send, Sparkles } from "lucide-react";
import { loadDeskChat, readChatStream, saveDeskChat, type ChatTurn } from "@/lib/studio-stream";
import GrokSend from "./grok-send";
import XPreview from "./x-preview";

type Posted = { id: string; text: string; url: string; createdAt: string };

const TONES = [
  { id: "plain", label: "Plain" },
  { id: "sharp", label: "Sharp" },
  { id: "warm", label: "Warm" },
  { id: "witty", label: "Witty" },
  { id: "bold", label: "Bold" },
] as const;

export default function StudioDesk({
  modelReady,
  modelLabel,
  xConnected,
  xHandle,
  grokReady,
  posts,
  onNeedLink,
}: {
  modelReady: boolean;
  modelLabel: string;
  xConnected: boolean;
  xHandle: string;
  grokReady: boolean;
  posts: Posted[];
  onNeedLink: () => void;
}) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState("");
  const [idea, setIdea] = useState("");
  useEffect(() => {
    const seed = window.sessionStorage.getItem("smooth-orion-studio-idea");
    if (!seed) return;
    window.sessionStorage.removeItem("smooth-orion-studio-idea");
    setIdea(seed.slice(0, 2000));
  }, []);
  const [tone, setTone] = useState<(typeof TONES)[number]["id"]>("plain");
  const [post, setPost] = useState("");
  const [postBusy, setPostBusy] = useState(false);
  const [postNote, setPostNote] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTurns(loadDeskChat());
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [turns, busy]);

  function keep(next: ChatTurn[]) {
    setTurns(next);
    saveDeskChat(next);
  }

  async function ask(event: FormEvent) {
    event.preventDefault();
    const text = draft.replace(/\s+/g, " ").trim();
    if (!text || busy) return;
    if (!modelReady) {
      setFault("Link a model in Account linking before asking the studio.");
      return;
    }
    const next = [...turns, { role: "user" as const, content: text.slice(0, 8000) }].slice(-29);
    keep(next);
    setDraft("");
    setBusy(true);
    setFault("");
    try {
      const response = await fetch("/api/grok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "chat", messages: next }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || "The model could not answer.");
      }
      let reply = "";
      keep([...next, { role: "assistant", content: "…" }]);
      reply = await readChatStream(response, (value) => {
        keep([...next, { role: "assistant", content: value }]);
      });
      if (!reply.trim()) throw new Error("The model returned an empty reply.");
      keep([...next, { role: "assistant", content: reply.trim() }]);
    } catch (error) {
      setFault(error instanceof Error ? error.message : "The model could not answer.");
      keep(next);
    } finally {
      setBusy(false);
    }
  }

  async function writeDraft(publish: boolean) {
    if (postBusy) return;
    if (!modelReady && !publish) {
      setFault("Link a model in Account linking before drafting a post.");
      return;
    }
    if (publish && !post.trim()) {
      setPostNote("Write a post before publishing.");
      return;
    }
    setPostBusy(true);
    setPostNote("");
    try {
      if (!publish || modelReady) {
        if (!idea.trim() && !post.trim()) {
          setPostNote("Give the model an idea, or write the post yourself.");
          return;
        }
        if (modelReady && (idea.trim() || post.trim()) && !publish) {
          const response = await fetch("/api/grok", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "draft", idea, tone, existing: post }),
          });
          const body = await response.json().catch(() => null) as { text?: string; error?: string } | null;
          if (!response.ok || !body?.text) throw new Error(body?.error || "The model could not draft that post.");
          setPost(body.text);
          setPostNote("Draft ready. Edit it, then publish when you want.");
          return;
        }
      }
      if (!xConnected) {
        setPostNote("Connect X in Account linking to publish.");
        return;
      }
      const response = await fetch("/api/x/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: post }),
      });
      const body = await response.json().catch(() => null) as { post?: Posted; error?: string } | null;
      if (!response.ok || !body?.post) throw new Error(body?.error || "X did not accept the post.");
      setPost("");
      setIdea("");
      setPostNote("Posted to X.");
      window.dispatchEvent(new Event("orion-session-refresh"));
    } catch (error) {
      setPostNote(error instanceof Error ? error.message : "That post could not be published.");
    } finally {
      setPostBusy(false);
    }
  }

  return (
    <section className="desk studio-board" aria-label="Studio">
      <article className="desk-think">
        <header>
          <h2><Sparkles size={18} strokeWidth={1.75} /> Think</h2>
          <p>{modelReady ? `${modelLabel} is ready on this device.` : "Link a model to ask questions here. Chat still works without it."}</p>
        </header>
        {!modelReady ? (
          <button className="primary" type="button" onClick={onNeedLink}>Link a model</button>
        ) : null}
        <div className="desk-log" ref={logRef}>
          {turns.length === 0 ? <p className="desk-empty">Ask for a plan, a rewrite, or a second look. This conversation stays in this window.</p> : null}
          {turns.map((turn, index) => (
            <article key={`${turn.role}-${index}`} data-role={turn.role}>
              <strong>{turn.role === "user" ? "You" : modelLabel}</strong>
              <p>{turn.content}</p>
            </article>
          ))}
        </div>
        {fault ? <p className="desk-fault" role="status">{fault}</p> : null}
        <form onSubmit={(event) => void ask(event)}>
          <textarea
            value={draft}
            rows={3}
            maxLength={8000}
            placeholder={modelReady ? "Ask the studio" : "Link a model to ask"}
            aria-label="Ask the studio"
            disabled={!modelReady || busy}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button className="primary" type="submit" disabled={!modelReady || busy || !draft.trim()}>
            {busy ? <LoaderCircle size={16} className="spin" /> : <Send size={16} strokeWidth={1.75} />}
            {busy ? "Thinking" : "Ask"}
          </button>
        </form>
      </article>

      <article className="desk-publish">
        <header>
          <h2><AtSign size={18} strokeWidth={1.75} /> Publish</h2>
          <p>{xConnected ? `Signed in as @${xHandle}. Draft here, then post.` : "Connect X to publish. You can still write a draft on this device."}</p>
        </header>
        {!xConnected ? (
          <button className="secondary" type="button" onClick={onNeedLink}>Connect X</button>
        ) : null}
        <label>
          Idea
          <input value={idea} maxLength={2000} placeholder="What should the post say?" aria-label="Post idea" onChange={(event) => setIdea(event.target.value)} />
        </label>
        <div className="desk-tones" role="group" aria-label="Tone">
          {TONES.map((item) => (
            <button key={item.id} type="button" data-active={tone === item.id} onClick={() => setTone(item.id)}>{item.label}</button>
          ))}
        </div>
        <label>
          Post
          <textarea value={post} rows={6} maxLength={25000} placeholder="Write or draft a post" aria-label="Post text" onChange={(event) => setPost(event.target.value)} />
        </label>
        <p className="desk-count">{post.trim().length} characters</p>
        <div className="desk-publish-actions">
          <button className="secondary" type="button" disabled={postBusy || !modelReady} onClick={() => void writeDraft(false)}>
            {postBusy ? "Working" : post.trim() ? "Rewrite draft" : "Draft with the model"}
          </button>
          <button className="primary" type="button" disabled={postBusy || !post.trim() || !xConnected} onClick={() => void writeDraft(true)}>
            Publish to X
          </button>
        </div>
        <GrokSend ready={grokReady} kind="draft" title="Studio draft" text={post || idea} onNeedLink={onNeedLink} />
        <XPreview draft={post || idea} />
        {postNote ? <p className="desk-fault" role="status">{postNote}</p> : null}
        <div className="desk-posts">
          <h3>Recent posts from this studio</h3>
          {posts.length ? (
            <ul>
              {posts.slice(0, 6).map((item) => (
                <li key={item.id}>
                  <a href={item.url} target="_blank" rel="noreferrer">{item.text}</a>
                </li>
              ))}
            </ul>
          ) : <p className="desk-empty">No posts saved from this studio yet.</p>}
        </div>
      </article>
    </section>
  );
}
