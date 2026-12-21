import { LIBRARY_VIEW, libraryBookPoint, type LibraryPoint, type LibraryVisualState } from "../three/worlds/libraryLayout";
import {
  LIBRARY_CONSTELLATIONS, LIBRARY_SKY_LINKS, libraryInkPuffs, libraryPaperMotes, libraryPaperPose,
  libraryPaperVertex, librarySkyTrace, libraryWindowGlimmers,
  type LibraryPaperPose,
} from "../three/worlds/libraryMagicLayout";
import { LIBRARY_PAPER_ART, type PaperKind } from "../three/worlds/libraryPaperArt";

type Point = { x: number; y: number };
type Project = (point: LibraryPoint) => Point;
const toHex = (color: number) => "#" + color.toString(16).padStart(6, "0");
const paperDust: Record<PaperKind, string> = {bird: "#ffdb83", rabbit: "#abedc7", whale: "#ffb2a0"};
const depthY = Math.sin(LIBRARY_VIEW.pitch), depthZ = Math.cos(LIBRARY_VIEW.pitch);

function drawCreature(ctx: CanvasRenderingContext2D, project: Project, pose: LibraryPaperPose) {
  // Paint the far wing first, even as a moving hinge brings it in front of the body.
  const panels = LIBRARY_PAPER_ART[pose.kind].map(facet => {
    const points = facet.vertices.map(v => libraryPaperVertex(v, facet.part, pose));
    const depth = points.reduce((sum, p) => sum + p.y * depthY + p.z * depthZ, 0);
    return { points, depth, color: facet.color };
  }).sort((a, b) => a.depth - b.depth);
  ctx.lineJoin = "round";
  ctx.lineWidth = .65;
  for (const panel of panels) {
    const [a, b, c] = panel.points.map(project);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = toHex(panel.color);
    ctx.fill();
    ctx.stroke();
  }
}

function drawOpenPages(ctx: CanvasRenderingContext2D, p: Point, unit: number, open: number) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(unit, unit);
  const edge = .38 * open;
  for (const side of [-1, 1]) {
    const x = side < 0 ? -edge : edge * .71;
    ctx.beginPath();
    ctx.moveTo(0, -.20);
    ctx.quadraticCurveTo(x * .53, -.32, x, -.28);
    ctx.lineTo(x, .22);
    ctx.quadraticCurveTo(x * .5, .19, 0, .27);
    ctx.closePath();
    ctx.fillStyle = side < 0 ? "#fff4cd" : "#e6c997";
    ctx.fill();
    ctx.lineWidth = .018;
    ctx.strokeStyle = "#936c51";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x * .18, -.095);
    ctx.lineTo(x * .81, -.16);
    ctx.moveTo(x * .18, 0);
    ctx.lineTo(x * .63, -.039);
    ctx.strokeStyle = "#b8936d";
    ctx.stroke();
  }
  ctx.restore();
}

export function drawLibrarySky(ctx: CanvasRenderingContext2D, project: Project, unit: number, state: LibraryVisualState, motion: boolean) {
  ctx.save();
  ctx.lineCap = "round";
  for (const glimmer of libraryWindowGlimmers(performance.now() / 1000, motion)) {
    const p = project(glimmer.point), r = unit * .125 * glimmer.scale;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x + .2 * r, p.y - .2 * r);
    ctx.lineTo(p.x + r, p.y);
    ctx.lineTo(p.x + .2 * r, p.y + .2 * r);
    ctx.lineTo(p.x, p.y + r);
    ctx.lineTo(p.x - .2 * r, p.y + .2 * r);
    ctx.lineTo(p.x - r, p.y);
    ctx.lineTo(p.x - .2 * r, p.y - .2 * r);
    ctx.closePath(); ctx.fillStyle = "#fff1b8"; ctx.fill();
  }
  for (const [i, constellation] of LIBRARY_CONSTELLATIONS.entries()) {
    const { progress, bloom } = librarySkyTrace(i, state.stars, state.trips, motion);
    if (!progress) continue;
    const points = constellation.points.map(project), color = toHex(constellation.color);
    const count = progress * constellation.edges.length;
    const lit = new Set<number>();
    const link = LIBRARY_SKY_LINKS[i];
    if (link && progress > .8) {
      const [a, b] = link.map(project);
      ctx.fillStyle = "#cde4d5";
      for (const t of [.25, .5, .75]) {
        ctx.beginPath(); ctx.arc(a.x + (b.x-a.x)*t, a.y + (b.y-a.y)*t, unit * .018, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (progress > .7) {
      ctx.beginPath();
      points.forEach((p, n) => n === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = `rgba(40,67,89,${.66 * (progress - .7) / .3})`;
      ctx.fill();
    }
    ctx.beginPath();
    for (let j = 0; j < count; j++) {
      const [from, to] = constellation.edges[j];
      const a = points[from], b = points[to], t = Math.min(1, count - j);
      ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      lit.add(from);
      if (t === 1) lit.add(to);
    }
    ctx.lineWidth = unit * .052;
    ctx.strokeStyle = "#344953";
    ctx.stroke();
    ctx.lineWidth = unit * (.018 + .014 * bloom);
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = "#fff6d9";
    for (const j of lit) {
      const p = points[j];
      const radius = j % 3 === 0 ? .033 : .018;
      ctx.beginPath(); ctx.arc(p.x, p.y, unit * (radius + bloom * .014), 0, 2 * Math.PI); ctx.fill();
    }
  }
  ctx.restore();
}

export function drawLibraryPaperMagic(ctx: CanvasRenderingContext2D, project: Project, unit: number, state: LibraryVisualState, motion: boolean) {
  ctx.save();
  for (const trip of state.trips) {
    const pose = libraryPaperPose(trip, motion);
    if (pose.page > 0) {
      const book = libraryBookPoint(trip.shelf);
      drawOpenPages(ctx, project({ x: book.x - .10, y: book.y + .045, z: book.z + .52 }), unit, pose.page);
    }
    if (!pose.visible) continue;
    for (const mote of libraryPaperMotes(trip, motion)) {
      const p = project(mote.point);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-mote.tilt);
      ctx.scale(unit * mote.scale, unit * mote.scale);
      ctx.beginPath(); ctx.moveTo(-.095, 0); ctx.lineTo(.015, -.041); ctx.lineTo(.084, 0); ctx.lineTo(0, .032); ctx.closePath();
      ctx.fillStyle = paperDust[pose.kind]; ctx.fill(); ctx.restore();
    }
    drawCreature(ctx, project, pose);
  }
  if (state.mistake) {
    for (const drop of libraryInkPuffs(state.mistake.elapsedMs, state.flames, motion)) {
      const p = project(drop.point);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-drop.tilt);
      ctx.scale(unit * drop.scale, unit * drop.scale);
      ctx.beginPath(); ctx.moveTo(-.01, -.115); ctx.bezierCurveTo(.10, -.03, .10, .08, .005, .09);
      ctx.bezierCurveTo(-.095, .09, -.09, -.025, -.01, -.115);
      ctx.fillStyle = "#68478d"; ctx.fill();
      ctx.beginPath(); ctx.ellipse(-.02, .01, .019, .037, .22, 0, Math.PI * 2);
      ctx.fillStyle = "#ceaff2"; ctx.fill(); ctx.restore();
    }
  }
  ctx.restore();
}
