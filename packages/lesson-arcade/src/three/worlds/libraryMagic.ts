import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";
import { libraryBookPoint, type LibraryPoint, type LibraryVisualTrip } from "./libraryLayout";
import { LIBRARY_PAPER_ART, LIBRARY_PAPER_HINGES, type PaperFacet, type PaperKind } from "./libraryPaperArt";
import {
  LIBRARY_CONSTELLATIONS,
  LIBRARY_SKY_LINKS,
  libraryInkPuffs,
  libraryPaperJoint,
  libraryPaperMotes,
  libraryPaperPose,
  librarySkyTrace,
  libraryWindowGlimmers,
  type LibraryMagicSpeck,
} from "./libraryMagicLayout";
import { silhouette, star } from "./libraryRoom";

const PAPER_TINT = { bird: 0xffdb83, rabbit: 0xabedc7, whale: 0xffb2a0 };
const bodies = ["body", "front", "back"] as const;
type PaperPart = (typeof bodies)[number];

function foldedTriangles(facets: readonly PaperFacet[], part: PaperPart, kind: PaperKind) {
  const positions: number[] = [],
    colors: number[] = [],
    color = new T.Color();
  const [hx, hy, hz] = part === "body" ? [0, 0, 0] : LIBRARY_PAPER_HINGES[kind][part];
  for (const face of facets) {
    if (face.part !== part) continue;
    color.setHex(face.color);
    for (const [x, y, z] of face.vertices) {
      positions.push(x - hx, y - hy, z - hz);
      colors.push(color.r, color.g, color.b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return geometry;
}

function paperAnimal(kind: PaperKind, mat: T.MeshBasicMaterial) {
  const root = new T.Group();
  root.name = "paper-" + kind;
  for (const part of bodies) {
    const mesh = new T.Mesh(foldedTriangles(LIBRARY_PAPER_ART[kind], part, kind), mat);
    mesh.name = part;
    if (part !== "body") mesh.position.fromArray(LIBRARY_PAPER_HINGES[kind][part]);
    mesh.rotation.order = "ZYX";
    root.add(mesh);
  }
  return root;
}

function pageLeaf(side: number) {
  const art = paintedGeometry(),
    width = side < 0 ? 0.38 : 0.27;
  const shape = new T.Shape();
  shape.moveTo(0, -0.24);
  shape.quadraticCurveTo(width * 0.5 * side, -0.16, width * side, -0.2);
  shape.lineTo(width * side, 0.28);
  shape.quadraticCurveTo(width * 0.48 * side, 0.32, 0, 0.23);
  shape.closePath();
  silhouette(art, shape, 0, 0, 0, side < 0 ? 0xffdda0 : 0xfff2c8, 0.016);
  for (let i = 0; i < 3; i++) {
    const h = 0.11 - i * 0.071,
      end = i === 2 ? 0.6 : 0.82;
    art.beam([side * 0.04, h, 0.024], [side * width * end, h + 0.03, 0.024], 0.008, 0xd7a577, 0.005, 4);
  }
  return art.finish(true);
}

function makeMote() {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -0.102, -0.019, 0, 0.014, 0.062, 0, 0.019, 0.003, 0.049, 0.019, 0.003, 0.049, 0.014, 0.062, 0, 0.088, 0.013, 0,
        -0.102, -0.019, 0, 0.019, 0.003, 0.049, -0.016, -0.043, 0.004, -0.016, -0.043, 0.004, 0.019, 0.003, 0.049,
        0.088, 0.013, 0,
      ],
      3,
    ),
  );
  geometry.setAttribute(
    "color",
    new T.Float32BufferAttribute(
      [
        1, 1, 1, 1, 1, 1, 1, 1, 1, 0.65, 0.74, 0.85, 0.65, 0.74, 0.85, 0.65, 0.74, 0.85, 0.76, 0.83, 0.92, 0.76, 0.83,
        0.92, 0.76, 0.83, 0.92, 0.51, 0.6, 0.72, 0.51, 0.6, 0.72, 0.51, 0.6, 0.72,
      ],
      3,
    ),
  );
  return geometry;
}

function makeInkDrop() {
  const art = paintedGeometry(),
    shape = new T.Shape();
  shape.moveTo(-0.115, 0.031);
  shape.bezierCurveTo(-0.126, 0.13, -0.011, 0.16, 0.008, 0.23);
  shape.bezierCurveTo(0.141, 0.132, 0.157, -0.03, 0.055, -0.098);
  shape.bezierCurveTo(-0.012, -0.15, -0.117, -0.076, -0.115, 0.031);
  silhouette(art, shape, 0, 0, 0, 0x554071, 0.014);
  const inside = shape.clone();
  const inner = new T.ExtrudeGeometry(inside, { depth: 0.012, bevelEnabled: false, curveSegments: 5 });
  inner.scale(0.78, 0.75, 0.8);
  art.piece(inner, 0x9d83c4, -0.004, 0.008, 0.019);
  art.beam([-0.059, 0.045, 0.042], [-0.033, 0.094, 0.042], 0.014, 0xdbc7ee, 0.008, 4);
  return art.finish(true);
}

function drawSpecks(mesh: T.InstancedMesh, specks: readonly LibraryMagicSpeck[], scratch: T.Object3D, limit: number) {
  mesh.count = Math.min(limit, specks.length);
  mesh.visible = mesh.count > 0;
  for (let i = 0; i < mesh.count; i++) {
    const { point, scale, tilt } = specks[i];
    scratch.position.set(point.x, point.y, point.z);
    scratch.rotation.set(0, 0, tilt);
    scratch.scale.setScalar(scale);
    scratch.updateMatrix();
    mesh.setMatrixAt(i, scratch.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function constellationMesh(index: number) {
  const graph = LIBRARY_CONSTELLATIONS[index],
    positions: number[] = [],
    colors: number[] = [],
    ink = new T.Color();
  const stops = [0];
  type XY = readonly [number, number];
  function tri(a: XY, b: XY, c: XY, z: number, color: number) {
    ink.setHex(color);
    for (const [x, y] of [a, b, c]) {
      positions.push(x, y, z);
      colors.push(ink.r, ink.g, ink.b);
    }
  }
  function stroke(a: LibraryPoint, b: LibraryPoint, width: number, z: number, color: number) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy),
      nx = (-dy / len) * width,
      ny = (dx / len) * width;
    const a1: XY = [a.x + nx, a.y + ny],
      a2: XY = [a.x - nx, a.y - ny],
      b1: XY = [b.x + nx, b.y + ny],
      b2: XY = [b.x - nx, b.y - ny];
    tri(a1, a2, b2, z, color);
    tri(a1, b2, b1, z, color);
  }
  function node(p: LibraryPoint, r: number, z: number, color: number) {
    const corners: XY[] = [
      [p.x, p.y + r],
      [p.x + 0.31 * r, p.y + 0.25 * r],
      [p.x + r, p.y],
      [p.x + 0.31 * r, p.y - 0.25 * r],
      [p.x, p.y - r],
      [p.x - 0.31 * r, p.y - 0.25 * r],
      [p.x - r, p.y],
      [p.x - 0.31 * r, p.y + 0.25 * r],
    ];
    for (let i = 0; i < corners.length; i++) tri([p.x, p.y], corners[i], corners[(i + 1) % corners.length], z, color);
  }
  const link = LIBRARY_SKY_LINKS[index];
  if (link) {
    const [from, to] = link;
    for (const t of [0.24, 0.5, 0.76]) {
      node(
        { x: T.MathUtils.lerp(from.x, to.x, t), y: T.MathUtils.lerp(from.y, to.y, t), z: from.z },
        0.023,
        from.z - 0.002,
        0xd6dfb8,
      );
    }
  }
  const marked = new Set<number>();
  for (const [a, b] of graph.edges) {
    const start = graph.points[a],
      end = graph.points[b];
    for (let k = 0; k < 4; k++) {
      const at = (t: number) => ({
        x: T.MathUtils.lerp(start.x, end.x, t),
        y: T.MathUtils.lerp(start.y, end.y, t),
        z: start.z,
      });
      const from = at(k / 4),
        to = at((k + 1) / 4);
      stroke(from, to, 0.024, start.z, 0x3e566e);
      stroke(from, to, 0.0115, start.z + 0.004, graph.color);
      const finishedNode = k === 0 && !marked.has(a) ? a : k === 3 && !marked.has(b) ? b : null;
      if (finishedNode !== null) {
        const p = graph.points[finishedNode],
          r = finishedNode % 3 === 0 ? 0.055 : 0.023;
        node(p, r * 1.17, p.z + 0.007, 0x47566f);
        node(p, r, p.z + 0.011, graph.color);
        node(p, r * 0.48, p.z + 0.013, 0xfff4c4);
        marked.add(finishedNode);
      }
      stops.push(positions.length / 3);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
  mesh.name = "library-constellation-" + graph.kind;
  const shape = new T.Shape(graph.points.map((p) => new T.Vector2(p.x, p.y)));
  const sky = new T.Mesh(
    new T.ShapeGeometry(shape),
    new T.MeshBasicMaterial({ color: 0x31465b, transparent: true, depthWrite: false }),
  );
  sky.position.z = graph.points[0].z - 0.015;
  mesh.add(sky);
  return { mesh, stops, sky };
}

export function makeLibraryMagic(low: boolean, motion: boolean) {
  const root = new T.Group();
  root.name = "library-paper-magic";
  const paper = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
  const templates = {
    bird: paperAnimal("bird", paper),
    rabbit: paperAnimal("rabbit", paper),
    whale: paperAnimal("whale", paper),
  };
  const speck = makeMote(),
    scratch = new T.Object3D(),
    left = pageLeaf(-1),
    right = pageLeaf(1);
  const limit = low ? 3 : 5;
  const slots = Array.from({ length: 3 }, (_, i) => {
    const creature = new T.Group(),
      pages = new T.Group();
    creature.name = "library-creature-" + i;
    creature.rotation.order = "ZYX";
    const kinds = (["bird", "rabbit", "whale"] as const).map((kind) => {
      const animal = templates[kind].clone();
      creature.add(animal);
      return animal;
    });
    pages.name = "library-opening-" + i;
    pages.add(left.clone(), right.clone());
    const moteMat = paper.clone();
    const motes = new T.InstancedMesh(speck, moteMat, limit);
    motes.name = "library-motes-" + i;
    motes.frustumCulled = false;
    root.add(creature, pages, motes);
    return { creature, kinds, pages, motes };
  });
  const graphMeshes = LIBRARY_CONSTELLATIONS.map((_, i) => constellationMesh(i));
  const light = paintedGeometry();
  star(light, 0, 0, 0, 0.161, 0xffefab, 4);
  star(light, 0, 0, 0.021, 0.086, 0xffffe8, 4);
  const bloom = light.finish(true);
  bloom.name = "library-sky-bloom";
  const glimmer = new T.InstancedMesh(bloom.geometry, bloom.material, 3);
  glimmer.name = "library-window-glimmers";
  glimmer.frustumCulled = false;
  const ink = makeInkDrop();
  const smoke = new T.InstancedMesh(ink.geometry, ink.material, limit);
  smoke.name = "library-ink-puffs";
  smoke.frustumCulled = false;
  root.add(smoke, bloom, glimmer, ...graphMeshes.map((graph) => graph.mesh));
  return {
    root,
    update(
      trips: readonly LibraryVisualTrip[],
      mistakeAge: number | null,
      flames: number,
      stars: number,
      time: number,
    ) {
      drawSpecks(glimmer, libraryWindowGlimmers(time, motion && !low), scratch, low ? 2 : 3);
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i],
          trip = trips.find((t) => t.id % slots.length === i);
        s.creature.visible = false;
        s.pages.visible = false;
        s.motes.visible = false;
        if (!trip) continue;
        const pose = libraryPaperPose(trip, motion),
          book = libraryBookPoint(trip.shelf);
        if (pose.page > 0) {
          s.pages.visible = true;
          s.pages.position.set(book.x - 0.1, book.y + 0.045, book.z + 0.52);
          s.pages.rotation.z = -0.07;
          for (let j = 0; j < 2; j++) s.pages.children[j].rotation.y = (j === 0 ? 1 : -1) * (1.46 - 0.99 * pose.page);
        }
        if (!pose.visible) continue;
        s.creature.visible = true;
        s.creature.position.set(pose.point.x, pose.point.y, pose.point.z);
        s.creature.rotation.set(0, pose.yaw, pose.tilt);
        s.creature.scale.set(pose.scale, pose.scale * pose.fold, pose.scale);
        s.kinds.forEach((animal, index) => {
          animal.visible = index === trip.shelf;
          if (!animal.visible) return;
          bodies.forEach((part, j) => {
            const { pitch, tilt } = libraryPaperJoint(part, pose);
            animal.children[j].rotation.set(pitch, 0, tilt);
          });
        });
        s.motes.material.color.setHex(PAPER_TINT[pose.kind]);
        drawSpecks(s.motes, libraryPaperMotes(trip, motion), scratch, limit);
      }
      drawSpecks(smoke, mistakeAge === null ? [] : libraryInkPuffs(mistakeAge, flames, motion), scratch, limit);
      bloom.visible = false;
      graphMeshes.forEach(({ mesh, stops, sky }, i) => {
        const trace = librarySkyTrace(i, stars, trips, motion);
        mesh.visible = trace.progress > 0;
        mesh.geometry.setDrawRange(0, stops[Math.ceil(trace.progress * (stops.length - 1))]);
        sky.material.opacity = 0.74 * T.MathUtils.smoothstep(trace.progress, 0.72, 1);
        sky.visible = sky.material.opacity > 0.01;
        if (trace.bloom > 0) {
          const graph = LIBRARY_CONSTELLATIONS[i],
            tip = graph.points[graph.edges.at(-1)![1]];
          bloom.visible = true;
          bloom.position.set(tip.x, tip.y, tip.z + 0.035);
          bloom.scale.setScalar(trace.bloom);
        }
      });
    },
  };
}
