import { InstancedMesh, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { makeLibraryMagic } from "./libraryMagic";
import { libraryPaperPose, libraryPaperVertex, librarySkyTrace } from "./libraryMagicLayout";
import { LIBRARY_PAPER_ART } from "./libraryPaperArt";
import { libraryScreenPoint, type LibraryVisualTrip } from "./libraryLayout";

const trip = (shelf: number, elapsedMs: number, id = shelf): LibraryVisualTrip => ({
  id,
  shelf,
  elapsedMs,
  warded: false,
});
describe("library pop-up story", () => {
  it.each([true, false])("turns the page on acceptance and only releases the animal at pickup (low %s)", (low) => {
    const world = makeLibraryMagic(low, true),
      get = (name: string) => world.root.getObjectByName(name)!;
    const scene = (age: number) => world.update([trip(0, age)], null, 3, 0, 0);
    scene(0);
    expect(get("library-opening-0").visible).toBe(true);
    expect(get("library-creature-0").visible).toBe(false);
    scene(299);
    expect(get("library-creature-0").visible).toBe(false);
    scene(300);
    expect(get("library-creature-0").visible).toBe(true);
    scene(570);
    expect(get("library-opening-0").visible).toBe(false);
    expect((get("library-motes-0") as InstancedMesh).count).toBe(low ? 3 : 5);
    // Two consecutive correct answers may select the very same shelf.
    world.update([trip(0, 842, 0), trip(0, 452, 1)], null, 3, 0, 0);
    expect(get("library-creature-0").visible).toBe(true);
    expect(get("library-creature-1").visible).toBe(true);
    expect(get("library-creature-0").position.distanceTo(get("library-creature-1").position)).toBeGreaterThan(1);
    scene(963);
    expect(get("library-creature-0").visible).toBe(false);
    expect(get("library-motes-0").visible).toBe(false);
  });

  it.each([0, 1, 2])("projects shelf %i's folded body and hinged parts identically in flat and 3D", (shelf) => {
    const world = makeLibraryMagic(false, true),
      accepted = trip(shelf, 575, 0),
      pose = libraryPaperPose(accepted);
    world.update([accepted], null, 3, 0, 0);
    world.root.updateMatrixWorld(true);
    const actor = world.root.getObjectByName("library-creature-0")!.getObjectByName("paper-" + pose.kind)!;
    expect(actor.visible).toBe(true);
    for (const part of ["body", "front", "back"] as const) {
      const mesh = actor.getObjectByName(part) as Mesh;
      const actual = new Vector3()
        .fromBufferAttribute(mesh.geometry.getAttribute("position"), 0)
        .applyMatrix4(mesh.matrixWorld);
      const wanted = libraryPaperVertex(
        LIBRARY_PAPER_ART[pose.kind].find((f) => f.part === part)!.vertices[0],
        part,
        pose,
      );
      expect(actual.distanceTo(new Vector3(wanted.x, wanted.y, wanted.z))).toBeLessThan(1e-6);
    }
    const points = LIBRARY_PAPER_ART[pose.kind].flatMap((face) =>
      face.vertices.map((v) => libraryScreenPoint(libraryPaperVertex(v, face.part, pose), 320, 350)),
    );
    expect((Math.max(...points.map((p) => p.x)) - Math.min(...points.map((p) => p.x))) * 320).toBeGreaterThan(55);
    expect(Math.max(...points.map((p) => p.x))).toBeLessThan(0.6);
  });

  it("traces a new figure, keeps old figures, and gives a miss ink without drawing a new animal", () => {
    const world = makeLibraryMagic(true, true),
      get = (name: string) => world.root.getObjectByName(name)!;
    const scene = (elapsedMs: number) => world.update([{ ...trip(1, elapsedMs), star: true }], null, 3, 2, 0);
    scene(490);
    expect(get("library-constellation-bird").visible).toBe(true);
    expect(get("library-constellation-rabbit").visible).toBe(false);
    scene(640);
    const rabbit = get("library-constellation-rabbit") as Mesh,
      partial = rabbit.geometry.drawRange.count;
    expect(partial).toBeGreaterThan(0);
    scene(846);
    expect(rabbit.geometry.drawRange.count).toBeGreaterThan(partial);
    expect(get("library-sky-bloom").visible).toBe(true);
    world.update([], 500, 2, 2, 0);
    expect(get("library-ink-puffs").visible).toBe(true);
    expect(get("library-sky-bloom").visible).toBe(false);
    expect(rabbit.visible).toBe(true);
    expect(get("library-constellation-whale").visible).toBe(false);
    expect(get("library-creature-1").visible).toBe(false);
    world.update([], null, 2, 2, 10);
    expect(get("library-ink-puffs").visible).toBe(false);
    expect(rabbit.visible).toBe(true);
  });

  it("retains readable key poses without animated dust, glimmers or sky bloom in reduced motion", () => {
    const world = makeLibraryMagic(false, false),
      get = (name: string) => world.root.getObjectByName(name)!;
    const render = (age: number) => world.update([{ ...trip(2, age), star: true }], null, 3, 1, age / 1000);
    render(470);
    const center = get("library-creature-2").position.clone();
    const buffer = (get("library-window-glimmers") as InstancedMesh).instanceMatrix.array.slice();
    render(700);
    expect(get("library-creature-2").position).toEqual(center);
    expect(get("library-motes-2").visible).toBe(false);
    expect(get("library-sky-bloom").visible).toBe(false);
    expect((get("library-window-glimmers") as InstancedMesh).instanceMatrix.array).toEqual(buffer);
    expect(librarySkyTrace(0, 1, [{ ...trip(2, 0), star: true }], false)).toEqual({ progress: 1, bloom: 0 });
  });
});
