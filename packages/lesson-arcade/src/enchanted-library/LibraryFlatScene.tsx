"use client";

import { useEffect, useRef } from "react";
import { getArcadeAsset } from "../contracts";
import {
  LIBRARY_STAMP_POINT, LIBRARY_VIEW, libraryArchivePoint, libraryBookPoint, libraryFlight, libraryFrameTrips,
  libraryGhostPoint, libraryLightEffect, libraryOwlPose, libraryScreenPoint, libraryShieldPoint, libraryStampLift,
  type LibraryPoint, type LibraryVisualState,
} from "../three/worlds/libraryLayout";
import { LIBRARY_PICKUP_MS, LIBRARY_STAMP_MS } from "./model";
import atlas from "./libraryAtlas.json";
import { drawLanternFlame, drawLibraryLights, drawLibraryStar } from "./libraryLights2d";
import { drawLibraryPaperMagic, drawLibrarySky } from "./libraryMagic2d";

type Sprite = { sx: number; sy: number; w: number; h: number; dx: number; dy: number; scale: number; angle: number };
type Art = { room: HTMLImageElement; cast: HTMLImageElement };
const frames: Readonly<Record<string, Sprite>> = atlas.frames;
const colors = ["#f5be58", "#74dfbb", "#ff9c85"];
const refWidth = LIBRARY_VIEW.minWidth * atlas.ppu;
const refHeight = LIBRARY_VIEW.minHeight * atlas.ppu;

function boardPoint(point: LibraryPoint) {
  const projected = libraryScreenPoint(point, refWidth, refHeight);
  return { x: (projected.x - .5) * refWidth, y: (projected.y - .5) * refHeight };
}

function paint(ctx: CanvasRenderingContext2D, art: Art, state: LibraryVisualState, motion: boolean) {
  const { width, height } = ctx.canvas;
  if (!width || !height) return;
  ctx.resetTransform();
  ctx.fillStyle = "#25243e";
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min(width / refWidth, height / refHeight);
  ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
  if (art.room.naturalWidth) {
    ctx.drawImage(art.room, -art.room.naturalWidth / 2, -art.room.naturalHeight / 2);
  } else {
    // Keep the three shelves recognizable while the room downloads.
    for (let i = 0; i < 3; i++) {
      const p = boardPoint(libraryBookPoint(i));
      ctx.fillStyle = "#95634e";
      ctx.fillRect(p.x - 35, p.y + 35, refWidth * .43, 11);
    }
  }

  function sprite(key: string, point: LibraryPoint, size?: number, tilt?: number) {
    const rect = frames[key];
    if (!rect || !art.cast.naturalWidth) return;
    const p = boardPoint(point);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (tilt !== undefined) ctx.rotate(rect.angle - tilt);
    if (size !== undefined) ctx.scale(size / rect.scale, size / rect.scale);
    ctx.drawImage(art.cast, rect.sx, rect.sy, rect.w, rect.h, rect.dx, rect.dy, rect.w, rect.h);
    ctx.restore();
  }

  if (state.flames < 3) {
    ctx.fillStyle = `rgba(18,26,56,${(3 - state.flames) * .08})`;
    ctx.fillRect(-width / (2 * scale), -height / (2 * scale), width / scale, height / scale);
  }
  const light = libraryLightEffect(state, motion);
  drawLibrarySky(ctx, boardPoint, atlas.ppu, state, motion);
  drawLibraryLights(ctx, boardPoint, atlas.ppu, state.flames, state.stars);
  if (light.revealShelf !== null) {
    const p = boardPoint(libraryBookPoint(light.revealShelf));
    ctx.beginPath();
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      ctx.moveTo(p.x + x * .19 * atlas.ppu, p.y + y * .41 * atlas.ppu);
      ctx.lineTo(p.x + x * .31 * atlas.ppu, p.y + y * .41 * atlas.ppu);
      ctx.lineTo(p.x + x * .31 * atlas.ppu, p.y + y * .28 * atlas.ppu);
    }
    ctx.lineWidth = .04 * atlas.ppu;
    ctx.strokeStyle = "#ffe1a2"; ctx.stroke();
  }

  for (let i = 0; i < state.books.length; i++) {
    const pickup = state.trips.find(trip => trip.shelf === i && trip.elapsedMs < LIBRARY_PICKUP_MS);
    if (!state.books[i] || (state.pickedShelf === i && !pickup)) continue;
    const at = libraryBookPoint(i);
    if (pickup && motion) at.y += .089 * pickup.elapsedMs / LIBRARY_PICKUP_MS;
    sprite("book-" + i, at);
    if (!art.cast.naturalWidth) {
      const p = boardPoint(at);
      ctx.fillStyle = colors[i]; ctx.fillRect(p.x - 20, p.y - 30, 40, 58);
    }
  }
  if (!state.mistake && state.ghostPhase !== "away" && state.books[state.ghostShelf]) {
    sprite("ghost-" + state.ghostPhase, libraryGhostPoint(state.ghostShelf, state.ghostPhase));
  }
  for (let i = 0; i < Math.min(10, state.collected); i++) sprite("archive-" + i, libraryArchivePoint(i));

  const owl = libraryOwlPose(state.trips, motion);
  sprite(owl.wing > .32 ? "owl-flying" : "owl-perched", owl, owl.scale, owl.tilt);
  for (const trip of state.trips) {
    const book = libraryFlight(trip, motion);
    if (book.visible && book.scale > 0) {
      const age = trip.elapsedMs - LIBRARY_PICKUP_MS;
      const phase = age < 135 ? 0 : age < 285 ? 1 : 2;
      sprite(`flight-${trip.shelf}-${phase}`, book, book.scale, book.tilt);
    }
    if (book.shield) {
      const p = boardPoint(libraryShieldPoint(trip.shelf));
      ctx.save(); ctx.translate(p.x, p.y);
      ctx.strokeStyle = "#a8ffff"; ctx.fillStyle = "rgba(90,209,226,.22)"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -40); ctx.quadraticCurveTo(14, -32, 32, -30);
      ctx.quadraticCurveTo(33, 9, 0, 30); ctx.quadraticCurveTo(-33, 9, -32, -30);
      ctx.quadraticCurveTo(-14, -32, 0, -40); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    if (book.stamp) {
      const p = boardPoint(LIBRARY_STAMP_POINT);
      const t = motion ? Math.min(1, (trip.elapsedMs - LIBRARY_STAMP_MS) / 245) : .25;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 14 + 30 * t, 5 + 8 * t, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,212,101,${1 - t})`; ctx.lineWidth = 4; ctx.stroke();
    }
  }
  const lift = libraryStampLift(state.trips, motion);
  sprite("stamp", { ...LIBRARY_STAMP_POINT, y: LIBRARY_STAMP_POINT.y + lift });
  if (light.stolen) {
    sprite("ghost-attack", light.stolen.ghostPoint, light.stolen.ghostScale);
    drawLanternFlame(ctx, boardPoint(light.stolen.point), atlas.ppu * light.stolen.scale);
  }
  if (light.star) drawLibraryStar(ctx, boardPoint(light.star.point), .32 * atlas.ppu * light.star.scale, true);
  drawLibraryPaperMagic(ctx, boardPoint, atlas.ppu, state, motion);
}

export function LibraryFlatScene({ state }: { state: LibraryVisualState }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(state);
  const lastTick = useRef(0);
  const repaint = useRef<() => void>(() => {});
  useEffect(() => {
    const surface = canvas.current;
    const ctx = surface?.getContext("2d");
    if (!ctx || !surface) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const art: Art = { room: new Image(), cast: new Image() };
    let frame = 0;
    let lastPaint = 0;
    const draw = () => {
      lastPaint = performance.now();
      const model = current.current;
      const leadMs = motion.matches ? 0 : lastPaint - lastTick.current;
      const trips = libraryFrameTrips(model.trips, leadMs);
      const mistake = model.mistake && { ...model.mistake, elapsedMs: model.mistake.elapsedMs + Math.min(99, Math.max(0, leadMs)) };
      paint(ctx, art, { ...model, trips, mistake }, !motion.matches);
      if (!frame && !motion.matches && (trips.length > 0 || mistake) && leadMs < 99) frame = requestAnimationFrame(animate);
    };
    function animate(now: number) {
      frame = 0;
      if (now - lastPaint >= 1000 / 24) draw();
      else frame = requestAnimationFrame(animate);
    }
    repaint.current = draw;
    for (const key of ["room", "cast"] as const) {
      art[key].onload = draw;
      art[key].src = getArcadeAsset("enchanted-library", key);
    }
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.round(surface.clientWidth * dpr), height = Math.round(surface.clientHeight * dpr);
      if (surface.width !== width) surface.width = width;
      if (surface.height !== height) surface.height = height;
      draw();
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(surface); window.addEventListener("resize", resize); resize();
    motion.addEventListener?.("change", draw);
    return () => {
      observer?.disconnect(); window.removeEventListener("resize", resize);
      motion.removeEventListener?.("change", draw);
      cancelAnimationFrame(frame);
      art.room.onload = null; art.cast.onload = null; repaint.current = () => {};
    };
  }, []);
  useEffect(() => {
    const previous = current.current.trips.at(-1), latest = state.trips.at(-1);
    if (previous?.id !== latest?.id || previous?.elapsedMs !== latest?.elapsedMs ||
      current.current.mistake?.elapsedMs !== state.mistake?.elapsedMs) lastTick.current = performance.now();
    current.current = state;
    repaint.current();
  }, [state]);
  return <canvas ref={canvas} aria-hidden="true" data-library-flat=""
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}
