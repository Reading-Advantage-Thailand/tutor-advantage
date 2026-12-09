"use client";

import { useEffect, useRef } from "react";
import { getArcadeAsset } from "../contracts";
import {
  RUNE_CASTER, RUNE_CORE_POINT, RUNE_ENEMY_CAST, RUNE_GOLEM, RUNE_SHIELD_POINT, RUNE_SPELL_COLORS, RUNE_VIEW,
  runeArmorLoss, runeBattleFrame, runeFrameState, runePadPoint, runeScreenPoint, runeViewSpan,
  type RunePoint, type RuneVisualState,
} from "../three/worlds/runeLayout";
import atlas from "./runeAtlas.json";

type Frame = { sx: number; sy: number; w: number; h: number; dx: number; dy: number };
type Art = { arena: HTMLImageElement; cast: HTMLImageElement };
const frames: Readonly<Record<string, Frame>> = atlas.frames;
const unit = atlas.ppu;
const refWidth = RUNE_VIEW.minWidth * unit, refHeight = RUNE_VIEW.minHeight * unit;
const tones = Object.fromEntries(Object.entries(RUNE_SPELL_COLORS).map(([key, color]) => [key, "#" + color.toString(16).padStart(6, "0")]));

function project(point: RunePoint) {
  const at = runeScreenPoint(point, refWidth, refHeight);
  return { x: (at.x - .5) * refWidth, y: (at.y - .5) * refHeight };
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.beginPath(); ctx.moveTo(x - rx, y); ctx.lineTo(x, y - ry);
  ctx.lineTo(x + rx, y); ctx.lineTo(x, y + ry); ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
}

function paint(ctx: CanvasRenderingContext2D, art: Art, state: RuneVisualState, motion: boolean) {
  const { width, height } = ctx.canvas;
  if (!width || !height) return;
  const scale = height / (runeViewSpan(width, height) * unit);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#20243c"; ctx.fillRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
  if (art.arena.naturalWidth) ctx.drawImage(art.arena, -art.arena.naturalWidth / 2, -art.arena.naturalHeight / 2);

  function sprite(name: string, anchor: RunePoint) {
    const r = frames[name];
    if (!r || !art.cast.naturalWidth) return false;
    const p = project(anchor);
    ctx.drawImage(art.cast, r.sx, r.sy, r.w, r.h, p.x + r.dx, p.y + r.dy, r.w, r.h);
    return true;
  }

  const f = runeBattleFrame(state, motion);
  const stage = runeArmorLoss(f.hp);
  const pose = f.recoil > .26 ? "hit" : f.charge > .45 ? "charge" : "idle";
  const golemKey = f.collapse > .12 ? "fall-" + Math.min(3, Math.ceil(3 * f.collapse)) : `golem-${stage}-${pose}`;
  if (!sprite(golemKey, RUNE_GOLEM)) {
    // Labels and the impact target stay playable even when the art request fails.
    const core = project(RUNE_CORE_POINT);
    ctx.save(); ctx.translate(core.x, core.y + f.collapse * unit * .49);
    ctx.scale(1, 1 - .63 * f.collapse);
    diamond(ctx, 0, -.32 * unit, .60 * unit, .72 * unit, "#725a90");
    diamond(ctx, 0, 0, .39 * unit, .54 * unit, "#59477b");
    diamond(ctx, 0, 0, .20 * unit, .29 * unit, f.charge > .4 ? "#ff8956" : "#ffce7e");
    ctx.restore();
  }
  ctx.save();
  if (motion && f.casterHit > 0) {
    const p = project(RUNE_CASTER);
    ctx.translate(p.x - .075 * unit * f.casterHit, p.y);
    ctx.rotate(.10 * f.casterHit);
    ctx.translate(-p.x, -p.y);
  }
  if (!sprite(`caster-${state.columns < 2 ? 1 : 2}-${f.hearts}`, RUNE_CASTER)) {
    const p = project(RUNE_CASTER);
    diamond(ctx, p.x, p.y - .24 * unit, .65 * unit, .27 * unit, "#777298");
    for (let i = 0; i < state.columns; i++) {
      const at = project(runePadPoint(i, state.columns));
      diamond(ctx, at.x, at.y, .19 * unit, .24 * unit, i ? tones.gold : tones.cyan);
    }
  }
  ctx.restore();

  if (f.telegraph > .12) {
    const p = project(RUNE_ENEMY_CAST);
    const radius = (.04 + .17 * f.telegraph) * unit;
    ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, 2 * Math.PI);
    ctx.strokeStyle = tones.ember; ctx.lineWidth = .035 * unit; ctx.stroke();
    diamond(ctx, p.x, p.y, radius * .53, radius * .75, "#ffe3a3");
  }
  if (f.activePad !== null) {
    const p = project(runePadPoint(f.activePad, state.columns)), pulse = f.cast * .12;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + .08 * unit, (.25 + pulse) * unit, (.10 + pulse * .4) * unit, 0, 0, Math.PI * 2);
    ctx.lineWidth = .035 * unit; ctx.strokeStyle = f.activePad === 1 ? tones.gold : tones.cyan; ctx.stroke();
  }
  if (f.shield > .03) {
    const p = project(RUNE_SHIELD_POINT);
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(unit * f.shield, unit * f.shield);
    ctx.beginPath(); ctx.moveTo(-.38, -.43); ctx.lineTo(0, -.60); ctx.lineTo(.40, -.41);
    ctx.lineTo(.36, .12); ctx.quadraticCurveTo(.22, .40, 0, .61);
    ctx.quadraticCurveTo(-.31, .41, -.37, .14); ctx.closePath();
    ctx.fillStyle = "rgba(38,194,205,.78)"; ctx.strokeStyle = "#c2ffff"; ctx.lineWidth = .058; ctx.fill(); ctx.stroke();
    diamond(ctx, 0, -.035, .16, .31, "#e2fffb");
    ctx.restore();
  }
  if (f.missile) {
    const shot = f.missile, p = project(shot.point), color = tones[shot.tone];
    const trail = shot.trail.map(project);
    for (let i = trail.length - 1; i >= 0; i--) {
      const dest = i ? trail[i - 1] : p;
      ctx.beginPath(); ctx.moveTo(trail[i].x, trail[i].y); ctx.lineTo(dest.x, dest.y);
      ctx.lineCap = "round"; ctx.lineWidth = unit * (.10 - .02 * i);
      ctx.strokeStyle = color; ctx.stroke();
    }
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-shot.angle);
    ctx.scale(unit * shot.scale, unit * shot.scale);
    if (shot.tone === "gold" || shot.tone === "ember") {
      ctx.beginPath(); ctx.moveTo(-.34, -.11); ctx.lineTo(-.14, -.10);
      ctx.lineTo(-.19, -.20); ctx.quadraticCurveTo(.20, -.20, .30, 0);
      ctx.quadraticCurveTo(.17, .21, -.24, .12); ctx.lineTo(-.11, .04);
      ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    } else {
      diamond(ctx, 0, 0, .30, .14, color);
    }
    diamond(ctx, .035, -.008, .18, .055, "#fff8e6");
    ctx.restore();
  }
  if (f.impact) {
    const hit = f.impact, p = project(hit.point), t = motion ? hit.progress : .42;
    const color = hit.kind === "catch" ? tones.reflect : hit.kind === "hit" ? tones.ember : "#ffde84";
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(unit, unit);
    ctx.globalAlpha = 1 - .72 * t;
    ctx.beginPath(); ctx.arc(0, 0, .18 + .42 * t, 0, Math.PI * 2);
    ctx.lineWidth = .07 - .035 * t; ctx.strokeStyle = color; ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      diamond(ctx, .32 + .32 * t, 0, .11, .042, color);
    }
    ctx.restore();
  }
}

export function RuneFlatScene({ state }: { state: RuneVisualState }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(state);
  const lastTick = useRef(0);
  const redraw = useRef<() => void>(() => {});
  useEffect(() => {
    const surface = canvas.current;
    const ctx = surface?.getContext("2d");
    if (!surface || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const art: Art = { arena: new Image(), cast: new Image() };
    let request = 0, paintedAt = 0;
    const draw = () => {
      paintedAt = performance.now();
      const lead = reduced.matches ? 0 : paintedAt - lastTick.current;
      paint(ctx, art, runeFrameState(current.current, lead), !reduced.matches);
      if (!request && !reduced.matches && current.current.event && lead < 99) request = requestAnimationFrame(animate);
    };
    function animate(now: number) {
      request = 0;
      if (now - paintedAt >= 1000 / 24) draw();
      else request = requestAnimationFrame(animate);
    }
    redraw.current = draw;
    for (const key of ["arena", "cast"] as const) {
      art[key].onload = draw;
      art[key].src = getArcadeAsset("rune-match", key);
    }
    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const width = Math.round(surface.clientWidth * dpr), height = Math.round(surface.clientHeight * dpr);
      if (surface.width !== width) surface.width = width;
      if (surface.height !== height) surface.height = height;
      draw();
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(surface); window.addEventListener("resize", resize); resize();
    reduced.addEventListener?.("change", draw);
    return () => {
      observer?.disconnect(); window.removeEventListener("resize", resize);
      reduced.removeEventListener?.("change", draw); cancelAnimationFrame(request);
      art.arena.onload = null; art.cast.onload = null; redraw.current = () => {};
    };
  }, []);
  useEffect(() => {
    const previous = current.current;
    current.current = state;
    if (!previous.event && !state.event && previous.guardTurn === state.guardTurn &&
        previous.bossHp === state.bossHp && previous.hearts === state.hearts &&
        previous.selection === state.selection && previous.columns === state.columns) return;
    if (previous.event?.id !== state.event?.id || previous.event?.ageMs !== state.event?.ageMs) {
      lastTick.current = performance.now();
    }
    redraw.current();
  }, [state]);
  return <canvas ref={canvas} aria-hidden="true" data-rune-flat="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}
