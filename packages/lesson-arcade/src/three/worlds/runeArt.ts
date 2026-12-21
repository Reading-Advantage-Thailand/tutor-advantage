import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";

export type Art = ReturnType<typeof paintedGeometry>;
export type XY = readonly [number, number];
export const INK = 0x211f38,
  BRASS = 0xc5985b;
export function drum(
  a: Art,
  x: number,
  y: number,
  z: number,
  top: number,
  bottom: number,
  height: number,
  c: number,
  faces = 10,
) {
  a.piece(new T.CylinderGeometry(top, bottom, height, faces), c, x, y, z);
}
export function stone(a: Art, x: number, y: number, z: number, w: number, h: number, d: number, c: number, rot = 0) {
  a.piece(new T.DodecahedronGeometry(1).scale(w, h, d).rotateZ(rot), c, x, y, z);
}
export function gem(a: Art, x: number, y: number, z: number, w: number, h: number, d: number, c: number, rot = 0) {
  a.piece(new T.OctahedronGeometry(1).scale(w, h, d).rotateZ(rot), c, x, y, z);
}
export function ring(
  a: Art,
  x: number,
  y: number,
  z: number,
  r: number,
  tube: number,
  c: number,
  segments = 32,
  flat = false,
) {
  const g = new T.TorusGeometry(r, tube, 5, segments);
  if (flat) g.rotateX(Math.PI / 2);
  a.piece(g, c, x, y, z);
}
export function facet(
  a: Art,
  x: number,
  y: number,
  z: number,
  outline: readonly XY[],
  center: XY,
  depth: number,
  colors: readonly number[],
) {
  const area = outline.reduce((sum, [px, py], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return sum + px * ny - nx * py;
  }, 0);
  for (let i = 0; i < outline.length; i++) {
    const u = outline[i],
      v = outline[(i + 1) % outline.length],
      first = area >= 0 ? u : v,
      second = area >= 0 ? v : u;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute([...center, depth, ...first, 0, ...second, 0], 3));
    geometry.computeVertexNormals();
    a.piece(geometry, colors[i % colors.length], x, y, z);
  }
}
export function plate(a: Art, x: number, y: number, z: number, shape: readonly XY[], depth: number, color: number) {
  const s = new T.Shape(shape.map(([a, b]) => new T.Vector2(a, b)));
  s.closePath();
  a.piece(new T.ExtrudeGeometry(s, { depth, bevelEnabled: false }), color, x, y, z);
}
export function border(
  a: Art,
  x: number,
  y: number,
  z: number,
  points: readonly XY[],
  t: number,
  c: number,
  closed = true,
) {
  for (let i = 0; i < points.length - Number(!closed); i++) {
    const [ax, ay] = points[i],
      [bx, by] = points[(i + 1) % points.length];
    a.beam([x + ax, y + ay, z], [x + bx, y + by, z], t, c, t, 5);
  }
}
export function spark(a: Art, x: number, y: number, z: number, size: number, c: number) {
  facet(
    a,
    x,
    y,
    z,
    [
      [0, size],
      [-0.18 * size, 0.2 * size],
      [-0.74 * size, 0],
      [-0.19 * size, -0.18 * size],
      [0, -size],
      [0.18 * size, -0.2 * size],
      [0.74 * size, 0],
      [0.19 * size, 0.18 * size],
    ],
    [0, 0],
    0.01,
    [c],
  );
}
