import * as T from "three";
import { paintedGeometry } from "../paintedGeometry";
import { GOLD, HONEY, drum, oval, ring, silhouette, star } from "./libraryRoom";
import { libraryFlamePoint, libraryStarPoint } from "./libraryLayout";

function makeFire() {
  const fire = paintedGeometry();
  const outline = new T.Shape();
  outline.moveTo(0, 0.008);
  outline.bezierCurveTo(-0.14, 0.018, -0.168, 0.137, -0.086, 0.242);
  outline.quadraticCurveTo(-0.012, 0.316, -0.005, 0.433);
  outline.quadraticCurveTo(0.111, 0.369, 0.106, 0.204);
  outline.lineTo(0.15, 0.25);
  outline.bezierCurveTo(0.172, 0.104, 0.116, 0.011, 0, 0.008);
  silhouette(fire, outline, 0, 0, 0, 0xff984c, 0.044);
  const core = new T.Shape();
  core.moveTo(0, 0.018);
  core.bezierCurveTo(-0.082, 0.031, -0.083, 0.117, -0.032, 0.167);
  core.quadraticCurveTo(0.02, 0.218, 0.016, 0.278);
  core.bezierCurveTo(0.089, 0.201, 0.113, 0.066, 0.042, 0.029);
  core.closePath();
  silhouette(fire, core, 0, 0, 0.055, 0xffeea7, 0.022);
  return fire.finish(true);
}

function makeGoldStar() {
  const art = paintedGeometry();
  star(art, 0, 0.002, 0, 0.178, 0xc68139, 5);
  star(art, 0, 0.01, 0.022, 0.153, 0xffdb6f, 5);
  art.beam([-0.045, 0.05, 0.04], [0, 0.106, 0.044], 0.012, 0xffffc6, 0.005, 4);
  return art.finish(true);
}

function makeBookMark() {
  const art = paintedGeometry();
  for (const x of [-0.3, 0.3])
    for (const y of [-0.41, 0.41]) {
      art.beam([x - Math.sign(x) * 0.12, y, 0], [x, y, 0], 0.02, 0xf5dba8);
      art.beam([x, y, 0], [x, y - Math.sign(y) * 0.14, 0], 0.02, 0xf5dba8);
    }
  const page = new T.Shape();
  page.moveTo(0, -0.069);
  page.quadraticCurveTo(-0.049, -0.031, -0.126, -0.044);
  page.lineTo(-0.126, 0.084);
  page.quadraticCurveTo(-0.045, 0.097, 0, 0.051);
  page.quadraticCurveTo(0.045, 0.097, 0.126, 0.084);
  page.lineTo(0.126, -0.044);
  page.quadraticCurveTo(0.049, -0.031, 0, -0.069);
  silhouette(art, page, -0.21, 0.31, 0.03, 0xffe1a2, 0.018);
  art.beam([-0.21, 0.26, 0.064], [-0.21, 0.36, 0.064], 0.007, 0x976951);
  const mesh = art.finish(true);
  mesh.name = "library-correct-book";
  return mesh;
}

export function makeLibraryLamps() {
  const root = new T.Group();
  root.name = "library-light-progress";
  const metal = paintedGeometry();
  const middle = libraryFlamePoint(1);
  // The three wick cups share a visible candelabrum mounted to the window sill.
  metal.beam([middle.x, 1.97, -0.91], [middle.x, 2.29, 0.45], 0.055, 0x977249);
  drum(metal, middle.x, 2.37, 0.51, 0.081, 0.1, 0.25, HONEY);
  drum(metal, middle.x, 2.55, 0.56, 0.08, 0.126, 0.16, GOLD);
  for (const side of [-1, 1]) {
    metal.beam([middle.x, 2.45, 0.51], [middle.x + side * 0.36, 2.46, 0.55], 0.035, HONEY);
    metal.beam([middle.x + side * 0.36, 2.46, 0.55], [middle.x + side * 0.56, 2.63, 0.62], 0.034, GOLD);
  }
  const flame = makeFire(),
    trophy = makeGoldStar();
  const lights = Array.from({ length: 3 }, (_, i) => {
    const p = libraryFlamePoint(i);
    drum(metal, p.x, p.y - 0.12, p.z, 0.166, 0.085, 0.14, 0x486d70, 10);
    drum(metal, p.x, p.y - 0.049, p.z, 0.174, 0.161, 0.042, GOLD, 10);
    drum(metal, p.x, p.y - 0.027, p.z, 0.123, 0.124, 0.024, 0x554143, 10);
    metal.box(p.x, p.y - 0.01, p.z, 0.028, 0.08, 0.029, 0x403341);
    const f = i === 0 ? flame : flame.clone();
    f.name = "library-flame-" + i;
    f.position.set(p.x, p.y, p.z);
    root.add(f);
    return f;
  });
  const medals = Array.from({ length: 3 }, (_, i) => {
    const p = libraryStarPoint(i);
    oval(metal, p.x, p.y, p.z - 0.055, 0.203, 0.203, 0.03, 0x384c5d);
    ring(metal, p.x, p.y, p.z - 0.017, 0.185, 0.016, HONEY);
    star(metal, p.x, p.y, p.z - 0.011, 0.148, 0x546476, 5);
    if (i < 2) {
      const next = libraryStarPoint(i + 1);
      metal.beam([p.x + 0.18, p.y, p.z - 0.068], [next.x - 0.18, next.y, next.z - 0.068], 0.017, HONEY);
    }
    const medal = i === 0 ? trophy : trophy.clone();
    medal.name = "library-star-" + i;
    medal.position.set(p.x, p.y, p.z + 0.02);
    root.add(medal);
    return medal;
  });
  const base = metal.finish();
  base.name = "library-candelabrum";
  root.add(base);
  const stolen = flame.clone();
  stolen.name = "library-stolen-flame";
  root.add(stolen);
  const reward = new T.Group();
  reward.name = "library-flying-star";
  const rewardStar = trophy.clone();
  rewardStar.position.set(0, 0, 0);
  rewardStar.scale.setScalar(1.92);
  reward.add(rewardStar);
  const sparks = paintedGeometry();
  star(sparks, -0.25, -0.12, 0.035, 0.081, 0xffe798);
  star(sparks, -0.34, -0.22, 0.031, 0.043, 0xfdb567);
  star(sparks, 0.253, 0.15, 0.032, 0.061, 0xffe798);
  reward.add(sparks.finish(true));
  root.add(reward);
  const reveal = makeBookMark();
  root.add(reveal);
  return { root, lights, medals, stolen, reward, reveal };
}
