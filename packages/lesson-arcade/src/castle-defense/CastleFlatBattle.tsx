"use client";

import { useEffect, useRef } from "react";
import { getArcadeAsset } from "../contracts";
import { CASTLE_DEPOT, CASTLE_GATE, castleRoadPoint, castleTowerPoint } from "../three/worlds/castleRoute";
import { castleEnemyProgress, LANES, type CastleState, type Lane } from "./model";
import atlas from "./flatAtlas.json";

type Point = { x: number; y: number };
type BattleArt = { battlefield: HTMLImageElement; defenders: HTMLImageElement };

// Coordinates in the orthographic render used to bake the board and sprite sheet.
function project(x: number, height: number, z: number): Point {
  return {
    x: atlas.origin.x + x * atlas.axisX.x + height * atlas.axisY.x + z * atlas.axisZ.x,
    y: atlas.origin.y + x * atlas.axisX.y + height * atlas.axisY.y + z * atlas.axisZ.y,
  };
}

function road(lane: Lane, progress: number, height = .07) {
  const { x, z } = castleRoadPoint(lane, progress);
  return project(x, height, z);
}

function disc(ctx: CanvasRenderingContext2D, p: Point, size: number, color: string) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, size, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawBattle(ctx: CanvasRenderingContext2D, state: CastleState, art: BattleArt, reduceMotion: boolean) {
  const { width, height } = ctx.canvas;
  if (!width || !height) return;
  const scale = Math.min(width / atlas.width, height / atlas.height);
  ctx.resetTransform();
  ctx.fillStyle = atlas.water;
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale, (width - atlas.width * scale) / 2, (height - atlas.height * scale) / 2);
  if (art.battlefield.naturalWidth) {
    const background = art.battlefield;
    ctx.drawImage(background, (atlas.width - background.naturalWidth) / 2, (atlas.height - background.naturalHeight) / 2);
  } else {
    // Keep the two approach roads and gate legible even on an interrupted image request.
    for (const lane of LANES) {
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const p = road(lane, i / 40);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = "#dcc092";
      ctx.lineWidth = 25;
      ctx.stroke();
      const bridge = road(lane, 0);
      ctx.fillStyle = "#805b42";
      ctx.fillRect(bridge.x - 20, bridge.y - 14, 40, 29);
      ctx.fillStyle = "#c58d55";
      for (let i = 0; i < 4; i++) ctx.fillRect(bridge.x - 17, bridge.y - 13 + i * 7, 34, 5);
    }
    const gate = road("west", 1);
    ctx.fillStyle = "#efd7a5";
    ctx.fillRect(gate.x - 38, gate.y - 48, 76, 50);
    ctx.fillStyle = "#493e42";
    ctx.fillRect(gate.x - 11, gate.y - 23, 22, 25);
  }

  const depot = project(CASTLE_DEPOT.x, .14, CASTLE_DEPOT.z);
  for (let i = 0; i < Math.min(18, state.position); i++) {
    const x = depot.x + (i % 3 - 1) * 24, y = depot.y + (Math.floor(i / 3) % 2) * 8 - Math.floor(i / 6) * 12;
    ctx.fillStyle = "#ab6a50"; ctx.fillRect(x - 11, y - 7, 22, 13);
    ctx.fillStyle = "#eeb88f"; ctx.fillRect(x - 11, y - 7, 22, 5);
  }
  function sprite(cell: number, point: Point, placeholder: string, radius: number) {
    if (!art.defenders.naturalWidth) { disc(ctx, point, radius, placeholder); return; }
    const { cellW, cellH, columns, pivotX, pivotY } = atlas;
    ctx.drawImage(art.defenders, (cell % columns) * cellW, Math.floor(cell / columns) * cellH,
      cellW, cellH, point.x - pivotX, point.y - pivotY, cellW, cellH);
  }
  const directionIndex = (dx: number, dz: number) => (Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) + 8) % 8;
  const actors: { z: number; draw: () => void }[] = LANES.map(lane => ({
    z: castleTowerPoint(lane).z,
    draw: () => {
      const tower = state.towers[lane];
      const origin = castleTowerPoint(lane);
      const point = project(origin.x, 0, origin.z);
      const shot = state.shots.find(s => s.lane === lane && state.elapsed < s.impactAt);
      const scout = state.enemies.find(e => e.lane === lane);
      const target = castleRoadPoint(lane, shot?.targetProgress ?? (scout ? castleEnemyProgress(scout, state.elapsed) : .29));
      const facing = directionIndex(target.x - origin.x, target.z - origin.z);
      sprite(0, point, "#ffce67", 28);
      sprite(1 + (tower.level - 1) * 8 + facing, point, "#577293", 13);
      if (tower.fortified || state.phase === "build") {
        ctx.beginPath();
        ctx.ellipse(point.x, point.y, 38, 14, 0, 0, 2 * Math.PI);
        ctx.strokeStyle = tower.fortified ? "#9ff7ee" : "#fff3ac"; ctx.lineWidth = 4; ctx.stroke();
      }
    },
  }));
  // The near wall overlaps the road in this view. Redraw its silhouette in depth order.
  actors.push({ z: CASTLE_GATE.z - .2, draw: () => {
    if (art.defenders.naturalWidth) {
      const mask = atlas.foregroundGate;
      ctx.drawImage(art.defenders, 0, mask.spriteY, mask.width, mask.height, mask.x, mask.y, mask.width, mask.height);
    }
    LANES.forEach((lane, side) => {
      if (state.wear[lane] > 0) sprite(41 + side, atlas.cracks[lane], "#74594e", 5);
    });
  } });
  for (const enemy of state.enemies) {
    const progress = castleEnemyProgress(enemy, state.elapsed);
    const position = castleRoadPoint(enemy.lane, progress);
    const ahead = castleRoadPoint(enemy.lane, Math.min(.9999, progress + .005));
    const facing = directionIndex(ahead.x - position.x, ahead.z - position.z);
    const step = reduceMotion ? 0 : Math.floor((state.elapsed - enemy.spawnAt) / 200) % 2;
    const point = project(position.x, 0, position.z);
    actors.push({ z: position.z, draw: () => {
      sprite(25 + facing * 2 + step, point, "#b54438", 14);
      if (enemy.hp < enemy.maxHp) {
        const top = project(position.x, .7, position.z);
        ctx.fillStyle = "#302f3a"; ctx.fillRect(top.x - 12, top.y - 6, 24, 4);
        ctx.fillStyle = "#acf2b0"; ctx.fillRect(top.x - 12, top.y - 6, 24 * enemy.hp / enemy.maxHp, 4);
      }
    } });
  }
  actors.sort((a, b) => a.z - b.z).forEach(actor => actor.draw());

  for (const shot of state.shots) {
    const t = Math.max(0, (state.elapsed - shot.firedAt) / (shot.impactAt - shot.firedAt));
    const target = castleRoadPoint(shot.lane, shot.targetProgress);
    const tower = castleTowerPoint(shot.lane);
    const yaw = Math.atan2(target.x - tower.x, target.z - tower.z);
    const from = project(tower.x + .52 * Math.sin(yaw), 1.082, tower.z + .52 * Math.cos(yaw));
    const to = project(target.x, .427, target.z);
    if (t < 1) {
      const flight = (u: number) => ({
        x: from.x + (to.x - from.x) * u,
        y: from.y + (to.y - from.y) * u - 27 * 4 * u * (1 - u),
      });
      const head = flight(t), tail = flight(Math.max(0, t - .2));
      ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y);
      ctx.lineWidth = 5; ctx.strokeStyle = "#ffaf3c"; ctx.stroke();
      disc(ctx, head, 5, "#fff7ba");
    } else {
      const fade = Math.max(0, 1 - (state.elapsed - shot.impactAt) / 350);
      ctx.beginPath(); ctx.arc(to.x, to.y, 6 + 15 * (1 - fade), 0, 2 * Math.PI);
      ctx.strokeStyle = `rgba(255,235,150,${fade})`; ctx.lineWidth = 5; ctx.stroke();
    }
  }
}

export function CastleFlatBattle({ state }: { state: CastleState }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(state);
  const repaint = useRef<() => void>(() => {});
  useEffect(() => {
    const surface = canvas.current;
    const ctx = surface?.getContext("2d");
    if (!surface || !ctx) return;
    const art: BattleArt = { battlefield: new Image(), defenders: new Image() };
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const draw = () => drawBattle(ctx, current.current, art, motion.matches);
    repaint.current = draw;
    for (const name of ["battlefield", "defenders"] as const) {
      art[name].onload = draw;
      art[name].src = getArcadeAsset("castle-defense", name);
    }
    const resize = () => {
      const density = Math.min(1.5, window.devicePixelRatio || 1);
      surface.width = Math.round(surface.clientWidth * density);
      surface.height = Math.round(surface.clientHeight * density);
      draw();
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(surface);
    window.addEventListener("resize", resize);
    resize();
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      art.battlefield.onload = null;
      art.defenders.onload = null;
      repaint.current = () => {};
    };
  }, []);
  useEffect(() => { current.current = state; repaint.current(); }, [state]);
  return <canvas ref={canvas} aria-hidden="true" data-castle-flat=""
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}

export default CastleFlatBattle;
