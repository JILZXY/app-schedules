import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UpchronosIcon } from "../../components/icons";
import { useGuideStore } from "./guideStore";
import { GUIDE_STEPS, ROADMAP } from "./roadmap";

interface Spotlight { x: number; y: number; width: number; height: number; missing: boolean; vw: number; vh: number }

export function GuideOverlay() {
  const index = useGuideStore((state) => state.activeIndex);
  return index === null ? null : createPortal(<ActiveGuide index={index} />, document.body);
}

function ActiveGuide({ index }: { index: number }) {
  const step = GUIDE_STEPS[index];
  const isFirstTopic = GUIDE_STEPS[index - 1]?.stage.id !== step.stage.id;
  const isLastTopic = GUIDE_STEPS[index + 1]?.stage.id !== step.stage.id;
  const { next, previous, close, start } = useGuideStore();
  const cardRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState<Spotlight | null>(null);
  const [cardHeight, setCardHeight] = useState(360);
  const [positionReady, setPositionReady] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const app = document.querySelector<HTMLElement>(".app-shell");
    const wasInert = app?.inert ?? false;
    if (app) app.inert = true;
    return () => {
      if (app) app.inert = wasInert;
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-manual-section="${useGuideStore.getState().manualSection}"]`)?.focus());
    };
  }, []);

  useEffect(() => {
    setMore(false);
    let frame = 0;
    let initialScroll = false;
    let scrollingTarget: Element | null = null;
    const started = performance.now();
    const measure = () => {
      const target = Array.from(document.querySelectorAll<HTMLElement>(step.target))
        .find((element) => element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0);
      const fallback = document.querySelector<HTMLElement>(".page-heading");
      const element = target ?? fallback;
      if (!element) return;
      if (target && (!initialScroll || target !== scrollingTarget)) {
        initialScroll = true;
        scrollingTarget = target;
        target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "nearest", inline: "nearest" });
      }
      const bounds = element.getBoundingClientRect();
      const x = Math.max(6, bounds.left - 7);
      const y = Math.max(6, bounds.top - 7);
      const right = Math.min(innerWidth - 6, bounds.right + 7);
      const bottom = Math.min(innerHeight - 6, bounds.bottom + 7);
      const nextSpot = { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y), missing: !target, vw: innerWidth, vh: innerHeight };
      setSpot((prev) => prev && Object.keys(nextSpot).every((key) => prev[key as keyof Spotlight] === nextSpot[key as keyof Spotlight]) ? prev : nextSpot);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    // Follow the screen entrance and smooth scroll before switching to observers.
    const settle = () => { measure(); if (performance.now() - started < 900) frame = requestAnimationFrame(settle); };
    frame = requestAnimationFrame(settle);
    const observer = new MutationObserver(schedule);
    const app = document.querySelector(".page-content");
    if (app) observer.observe(app, { childList: true, subtree: true });
    const resize = new ResizeObserver(schedule);
    if (app) resize.observe(app);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); resize.disconnect();
      window.removeEventListener("scroll", schedule, true); window.removeEventListener("resize", schedule);
    };
  }, [index, step.target]);

  useEffect(() => {
    if (positionReady) closeRef.current?.focus({ preventScroll: true });
  }, [positionReady, index]);

  useLayoutEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    setCardHeight(element.offsetHeight);
    const frame = requestAnimationFrame(() => setPositionReady(true));
    const observer = new ResizeObserver(() => setCardHeight(element.offsetHeight));
    observer.observe(element);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close(true); }
      if (event.key === "Tab") {
        const controls = Array.from(cardRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select, a[href]') ?? []);
        const first = controls[0]; const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      if (event.target instanceof HTMLSelectElement) return;
      if (event.key === "ArrowRight") { event.preventDefault(); next(); }
      if (event.key === "ArrowLeft" && index > 0) { event.preventDefault(); previous(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, close, next, previous]);

  const vw = spot?.vw ?? innerWidth;
  const vh = spot?.vh ?? innerHeight;
  const width = Math.min(376, vw - 24);
  let left = vw - width - 20;
  let top = vh - cardHeight - 20;
  if (spot) {
    if (spot.x + spot.width + width + 32 < vw) { left = spot.x + spot.width + 16; top = spot.y; }
    else if (spot.x > width + 32) { left = spot.x - width - 16; top = spot.y; }
    else if (spot.y + spot.height + cardHeight + 32 < vh) { top = spot.y + spot.height + 16; }
    else if (spot.y > cardHeight + 32) { top = spot.y - cardHeight - 16; }
  }
  left = Math.max(12, Math.min(left, vw - width - 12));
  top = Math.max(12, Math.min(top, vh - cardHeight - 12));
  const hole = spot && spot.width > 0 && spot.height > 0
    ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${spot.x}px ${spot.y}px, ${spot.x}px ${spot.y + spot.height}px, ${spot.x + spot.width}px ${spot.y + spot.height}px, ${spot.x + spot.width}px ${spot.y}px, ${spot.x}px ${spot.y}px)`
    : undefined;

  return (
    <div className="guide-layer">
      <div className="guide-veil" style={{ clipPath: hole }} aria-hidden="true" />
      {spot && <div className="guide-spotlight" style={{ left: spot.x, top: spot.y, width: spot.width, height: spot.height }} aria-hidden="true" />}
      <aside ref={cardRef} role="dialog" aria-modal="true" aria-labelledby="guide-title" aria-describedby="guide-description" data-position-ready={positionReady} className="guide-toast" style={{ left, top, width }}>
        <div className="guide-toast-top">
          <span className="guide-eyebrow">AYUDA CONTEXTUAL</span>
          <button ref={closeRef} type="button" className="guide-close" onClick={() => close(true)} aria-label="Cerrar ayuda y volver al manual" title="Cerrar (Esc)"><UpchronosIcon name="x" className="h-4 w-4" /></button>
        </div>
        <select aria-label="Sección del manual" value={step.stage.id} onChange={(event) => start(GUIDE_STEPS.findIndex((item) => item.stage.id === event.target.value))} className="guide-stage-picker">
          {ROADMAP.map((stage) => <option key={stage.id} value={stage.id}>{stage.title}</option>)}
        </select>
        <div key={step.id} className="guide-toast-content" aria-live="polite">
          <h2 id="guide-title">{step.title}</h2>
          <p id="guide-description">{step.text}</p>
          {spot?.missing && <p className="guide-missing" role="status">Este control aparece al preparar los datos o abrir la sección indicada.</p>}
          <button type="button" className="guide-text-button" aria-expanded={more} aria-controls="guide-tip" onClick={() => setMore((value) => !value)}>{more ? "Ocultar detalles −" : "Más información +"}</button>
          {more && <p id="guide-tip" className="guide-tip">{step.tip}</p>}
        </div>
        <div className="guide-toast-actions">
          <button type="button" className="guide-button guide-button-secondary" disabled={isFirstTopic} onClick={previous}>← Anterior</button>
          <button type="button" className="guide-button guide-button-primary" onClick={next}>{isLastTopic ? "Volver al manual" : "Siguiente →"}</button>
        </div>
        <button type="button" className="guide-explore" onClick={() => close(false)}>Cerrar ayuda y usar esta vista <span aria-hidden="true">↗</span></button>
      </aside>
    </div>
  );
}
