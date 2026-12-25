"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { nodeIsOnScreen } from "@/lib/visible-play";

export function useOnScreen(active = true) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!active || !node) {
      setOnScreen(false);
      return;
    }
    const update = () => setOnScreen(nodeIsOnScreen(node));
    const observer = new IntersectionObserver(() => update(), { threshold: [0, 0.25, 0.45, 0.6, 1] });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("resize", update);
    };
  }, [active]);

  return { ref, onScreen };
}

export function VisibleVideo({
  src,
  className,
  controls = true,
}: {
  src: string;
  className?: string;
  controls?: boolean;
}) {
  const { ref, onScreen } = useOnScreen();
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const node = video.current;
    if (!node) return;
    if (!onScreen) {
      node.pause();
      node.removeAttribute("src");
      node.load();
      return;
    }
    if (node.getAttribute("src") !== src) node.src = src;
  }, [onScreen, src]);

  return (
    <div ref={ref} className={className} data-visible={onScreen ? "true" : "false"}>
      <video ref={video} controls={controls} playsInline preload="none" />
    </div>
  );
}

export function useNeedWhenVisible(id: string, wait: boolean, onNeed?: (id: string) => void) {
  const { ref, onScreen } = useOnScreen();
  useEffect(() => {
    if (!onNeed) return;
    if (wait && !onScreen) return;
    onNeed(id);
  }, [id, onNeed, onScreen, wait]);
  return ref as RefObject<HTMLDivElement | null>;
}
