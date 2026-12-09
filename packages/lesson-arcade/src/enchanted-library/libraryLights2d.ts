import { libraryFlamePoint, libraryStarPoint, type LibraryPoint } from "../three/worlds/libraryLayout";

type Point = { x: number; y: number };
type Project = (point: LibraryPoint) => Point;

export function drawLanternFlame(ctx: CanvasRenderingContext2D, at: Point, unit: number) {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(unit, unit);
  ctx.fillStyle = "#ffac48";
  ctx.beginPath();
  ctx.moveTo(0, .03);
  ctx.bezierCurveTo(-.24, -.04, -.10, -.25, .025, -.44);
  ctx.bezierCurveTo(.015, -.25, .30, -.07, 0, .03);
  ctx.fill();
  ctx.fillStyle = "#fff2ac";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-.075, -.024, .015, -.20);
  ctx.quadraticCurveTo(.12, -.025, 0, 0);
  ctx.fill();
  ctx.restore();
}

export function drawLibraryStar(ctx: CanvasRenderingContext2D, at: Point, radius: number, earned: boolean) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const size = i % 2 === 0 ? radius : radius * .47;
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const x = at.x + size * Math.cos(angle), y = at.y + size * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = earned ? "#ffcf69" : "#324853";
  ctx.fill();
  ctx.lineWidth = Math.max(1, radius * .09);
  ctx.strokeStyle = earned ? "#fff4b7" : "#aa9573";
  ctx.stroke();
}

export function drawLibraryLights(ctx: CanvasRenderingContext2D, project: Project, unit: number, flames: number, stars: number) {
  const first = project(libraryFlamePoint(0)), center = project(libraryFlamePoint(1)), last = project(libraryFlamePoint(2));
  ctx.save();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(center.x, center.y + unit * .14);
  ctx.lineTo(center.x, center.y + unit * .49);
  ctx.moveTo(first.x, first.y + unit * .12);
  ctx.quadraticCurveTo((first.x + last.x) / 2, first.y + unit * .32, last.x, last.y + unit * .12);
  ctx.strokeStyle = "#694733";
  ctx.lineWidth = unit * .10;
  ctx.stroke();
  ctx.strokeStyle = "#d9a85d";
  ctx.lineWidth = unit * .043;
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const p = project(libraryFlamePoint(i));
    ctx.fillStyle = "#4a696b";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + unit * .1, unit * .15, unit * .09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d8ae76";
    ctx.fillRect(p.x - unit * .16, p.y + unit * .025, unit * .32, unit * .05);
    ctx.fillStyle = "#2f323d";
    ctx.fillRect(p.x - unit * .017, p.y - unit * .025, unit * .034, unit * .09);
    if (i < flames) drawLanternFlame(ctx, p, unit);
    const badge = project(libraryStarPoint(i));
    ctx.beginPath();
    ctx.arc(badge.x, badge.y, unit * .20, 0, Math.PI * 2);
    ctx.fillStyle = "#384c5d";
    ctx.fill();
    ctx.lineWidth = unit * .025;
    ctx.strokeStyle = "#c09460";
    ctx.stroke();
    drawLibraryStar(ctx, badge, unit * .15, i < stars);
  }
  ctx.restore();
}
