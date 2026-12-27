"use client";

import { useMemo, useState } from "react";
import { Newspaper } from "lucide-react";
import { LEANINGS, type Headline, type Leaning, type StoryCluster } from "@/lib/news";
import { placeForHeadline } from "@/lib/headline-place";
import { pinBrief } from "@/lib/mission-brief";

type Balance = { id: Leaning; label: string; count: number; share: number };

function leanLabel(leaning: Leaning) {
  return LEANINGS.find((item) => item.id === leaning)?.label || leaning;
}

function StoryShot({ src, source }: { src?: string; source: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className="news-fallback" aria-hidden="true">
        <Newspaper size={28} />
        <em>{source}</em>
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export default function NewsBoard({
  headlines,
  clusters,
  balance,
  paused = false,
}: {
  headlines: Headline[];
  clusters: StoryCluster[];
  balance: Balance[];
  paused?: boolean;
}) {
  const [leaning, setLeaning] = useState<Leaning | "all">("all");
  const [open, setOpen] = useState("");
  const [showAll, setShowAll] = useState(false);
  const filtered = useMemo(
    () => headlines.filter((item) => leaning === "all" || item.leaning === leaning),
    [headlines, leaning],
  );
  const visible = showAll ? filtered.slice(0, 24) : filtered.slice(0, 7);
  const lead = visible.find((item) => item.image) || visible[0];
  const rest = visible.filter((item) => item.id !== lead?.id);

  return (
    <article className="ops-card news-board">
      <header>
        <div>
          <p className="news-kicker">World desk</p>
          <h2><Newspaper size={18} /> World headlines</h2>
        </div>
        <span>{visible.length} of {filtered.length} matching stories from {new Set(headlines.map((item) => item.source)).size} outlets</span>
      </header>
      <p className="ops-note">Outlet leaning is a coverage label from public ratings. It describes the outlet, not the story.</p>
      <div className="news-balance" aria-label="Coverage balance">
        {balance.map((item) => (
          <span key={item.id} data-lean={item.id} style={{ flexGrow: Math.max(item.share, 0.04) }} title={`${item.label}: ${item.count}`}>
            {item.count ? item.label : ""}
          </span>
        ))}
      </div>
      <div className="news-filters" role="group" aria-label="Filter by leaning">
        <button type="button" data-active={leaning === "all" ? "true" : "false"} onClick={() => { setLeaning("all"); setShowAll(false); }}>All</button>
        {LEANINGS.map((item) => (
          <button key={item.id} type="button" data-lean={item.id} data-active={leaning === item.id ? "true" : "false"} onClick={() => { setLeaning(item.id); setShowAll(false); }}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="news-scroll">
      {lead ? (
        <>
          <a className="news-hero" href={lead.url} target="_blank" rel="noreferrer">
            <span className="news-hero-shot">
              <StoryShot src={lead.image} source={lead.source} />
            </span>
            <span className="news-hero-copy">
              <em><b data-lean={lead.leaning}>{leanLabel(lead.leaning)}</b> {lead.source}</em>
              <strong>{lead.title}</strong>
              {lead.summary ? <span>{lead.summary}</span> : null}
              <span className="news-hero-actions">
                <button type="button" onClick={(event) => { event.preventDefault(); pinBrief({ kind: "headline", id: lead.id, title: lead.title, detail: lead.source, href: lead.url }); event.currentTarget.textContent = "Pinned"; }}>Pin to brief</button>
                {placeForHeadline(lead.title) ? (
                  <button type="button" onClick={(event) => {
                    event.preventDefault();
                    const place = placeForHeadline(lead.title);
                    if (place) window.dispatchEvent(new CustomEvent("orion-sky-jump", { detail: place }));
                  }}>See live map</button>
                ) : null}
              </span>
            </span>
          </a>
          {rest.length ? (
            <div className="news-grid">
              {rest.map((item) => (
                <a key={item.id} className="news-card" href={item.url} target="_blank" rel="noreferrer">
                  <span className="news-card-shot">
                    <StoryShot src={item.image} source={item.source} />
                  </span>
                  <span className="news-card-copy">
                    <em><b data-lean={item.leaning}>{leanLabel(item.leaning)}</b> {item.source}</em>
                    <strong>{item.title}</strong>
                  </span>
                </a>
              ))}
            </div>
          ) : null}
        </>
      ) : <p className="ops-note">{paused ? "Local-only mode is on. Headlines stay paused until you turn it off in Glass Box." : "Headlines appear here when the news feeds can be reached."}</p>}
      {clusters.length ? (
        <div className="news-compare">
          <h3>Same story, different framing</h3>
          {clusters.slice(0, 4).map((cluster) => (
            <section key={cluster.id}>
              <button type="button" aria-expanded={open === cluster.id} onClick={() => setOpen((value) => value === cluster.id ? "" : cluster.id)}>
                {cluster.title}
              </button>
              {open === cluster.id ? (
                <div className="news-compare-grid">
                  {cluster.items.map((item) => (
                    <a key={item.id} href={item.url} target="_blank" rel="noreferrer">
                      <span className="news-compare-shot">
                        <StoryShot src={item.image} source={item.source} />
                      </span>
                      <b data-lean={item.leaning}>{leanLabel(item.leaning)}</b>
                      <strong>{item.source}</strong>
                      <span>{item.title}</span>
                    </a>
                  ))}
                </div>
              ) : null}
            </section>
          ))}
        </div>
      ) : null}
      </div>
      {filtered.length > 7 ? (
        <button type="button" className="news-more" onClick={() => setShowAll((value) => !value)}>
          {showAll ? "Show fewer stories" : `Show more stories (${Math.min(filtered.length, 24) - 7} more)`}
        </button>
      ) : null}
    </article>
  );
}
