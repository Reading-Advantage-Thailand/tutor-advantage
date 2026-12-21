import * as T from "three";
import { LIBRARY_PICKUP_MS, LIBRARY_STAMP_MS } from "../../enchanted-library/model";
import type { WorldFactory } from "../types";
import { paintedGeometry } from "../paintedGeometry";
import { makeArchive, makeBook, makeGhost, makeOwl, makeStamp, makeWard } from "./libraryFigures";
import { makeLibraryRoom, star } from "./libraryRoom";
import { makeLibraryLamps } from "./libraryLamps";
import { makeLibraryMagic } from "./libraryMagic";
import {
  LIBRARY_STAMP_POINT,
  LIBRARY_VIEW,
  libraryArchivePoint,
  libraryBookPoint,
  libraryFlight,
  libraryFrameTrips,
  libraryGhostPoint,
  libraryLightEffect,
  libraryOwlPose,
  libraryShelfAnchor,
  libraryShieldPoint,
  libraryStampLift,
  type LibraryVisualState,
} from "./libraryLayout";
export type { LibraryVisualState } from "./libraryLayout";

const build: WorldFactory<LibraryVisualState> = ({ low, motion }) => {
  const scene = new T.Scene();
  scene.background = new T.Color(0x353747);
  const camera = new T.OrthographicCamera(-3.2, 3.2, 2.625, -2.625, 0.1, 65);
  camera.position.set(0, LIBRARY_VIEW.targetY + Math.tan(LIBRARY_VIEW.pitch) * 37, 37);
  camera.lookAt(0, LIBRARY_VIEW.targetY, 0);
  camera.updateMatrixWorld();
  const key = new T.DirectionalLight(0xffdfa9, 2.18);
  key.position.set(-3.8, 6.2, 6);
  const rim = new T.DirectionalLight(0xb2d3ff, 1.18);
  rim.position.set(4, 6, -3);
  const ambient = new T.HemisphereLight(0xc9daf2, 0xaf8595, 1.55);
  const lamps = makeLibraryLamps();
  const magic = makeLibraryMagic(low, motion);
  scene.add(ambient, key, rim, makeLibraryRoom(low), lamps.root, magic.root);
  const owl = makeOwl(low),
    ghost = makeGhost(low),
    stamp = makeStamp();
  scene.add(owl.root, ghost.root, stamp);
  const features = [0, 1, 2].map((i) => {
    const book = makeBook(i),
      p = libraryBookPoint(i);
    book.name = "library-feature-" + i;
    book.position.set(p.x, p.y, p.z);
    scene.add(book);
    return book;
  });
  const anchors = Object.fromEntries(
    [0, 1, 2].map((i) => {
      const a = new T.Object3D(),
        p = libraryShelfAnchor(i);
      a.position.set(p.x, p.y, p.z);
      scene.add(a);
      return ["book-" + i, a];
    }),
  );
  const archive = Array.from({ length: 10 }, (_, i) => {
    const book = makeArchive(i),
      p = libraryArchivePoint(i);
    book.name = "library-collected-" + i;
    book.position.set(p.x, p.y, p.z);
    scene.add(book);
    return book;
  });
  const wardTemplate = makeWard();
  const slots = Array.from({ length: 3 }, (_, i) => {
    const volume = features[0].clone(),
      ward = i === 0 ? wardTemplate : wardTemplate.clone();
    volume.name = "library-trip-" + i;
    ward.name = "library-ward-" + i;
    scene.add(volume, ward);
    return { volume, ward };
  });
  const shineArt = paintedGeometry();
  for (const [x, y, r] of [
    [-0.2, 0.04, 0.067],
    [0.18, 0.16, 0.053],
    [0.04, 0.27, 0.057],
  ])
    star(shineArt, x, y, 0, r, 0xffdf85);
  const shine = shineArt.finish(true);
  shine.name = "library-imprint";
  scene.add(shine);
  let ageAtTick = -1,
    idAtTick = -1,
    mistakeAgeAtTick = -1,
    timeAtTick = 0;

  return {
    scene,
    camera,
    anchors,
    resize(w, h) {
      const ratio = w / Math.max(1, h),
        height = Math.max(LIBRARY_VIEW.minHeight, LIBRARY_VIEW.minWidth / ratio);
      camera.top = height / 2;
      camera.bottom = -height / 2;
      camera.right = (height * ratio) / 2;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    },
    update(state, { time }) {
      const last = state.trips.at(-1),
        newestId = last?.id ?? -1,
        newestAge = last?.elapsedMs ?? -1,
        mistakeAge = state.mistake?.elapsedMs ?? -1;
      if (newestId !== idAtTick || newestAge !== ageAtTick || mistakeAge !== mistakeAgeAtTick) {
        timeAtTick = time;
        idAtTick = newestId;
        ageAtTick = newestAge;
        mistakeAgeAtTick = mistakeAge;
      }
      const lead = motion ? T.MathUtils.clamp((time - timeAtTick) * 1000, 0, 99) : 0;
      const trips = libraryFrameTrips(state.trips, lead);
      const mistake = state.mistake && lead ? { ...state.mistake, elapsedMs: mistakeAge + lead } : state.mistake;
      const light = libraryLightEffect({ ...state, trips, mistake }, motion);
      const flames = state.flames ?? 3,
        stars = state.stars ?? 0;
      magic.update(trips, mistake?.elapsedMs ?? null, flames, stars, time);
      key.intensity = 1.16 + 0.34 * flames;
      ambient.intensity = 1.19 + 0.12 * flames;
      lamps.lights.forEach((wick, i) => {
        wick.visible = i < flames;
        wick.rotation.z = motion ? 0.035 * Math.sin(time * 3.7 + i * 2) : 0;
        const charge = light.star?.targetFlame === i ? light.star.charging : 0;
        wick.scale.setScalar(1 + (motion ? 0.33 : 0.14) * charge);
      });
      lamps.medals.forEach((medal, i) => {
        medal.visible = i < stars;
        const arrival = light.star?.targetStar === i ? light.star.arrival : 0;
        medal.scale.setScalar(1 + (motion ? 0.23 : 0.1) * arrival);
      });
      lamps.reveal.visible = light.revealShelf !== null;
      if (light.revealShelf !== null) {
        const p = libraryBookPoint(light.revealShelf);
        lamps.reveal.position.set(p.x, p.y, p.z + 0.18);
        lamps.reveal.rotation.z = -0.08;
      }
      lamps.stolen.visible = !!light.stolen;
      if (light.stolen) {
        const { point, scale } = light.stolen;
        lamps.stolen.position.set(point.x, point.y, point.z);
        lamps.stolen.scale.setScalar(scale);
        lamps.stolen.rotation.z = -0.14;
      }
      lamps.reward.visible = !!light.star;
      if (light.star) {
        const { point, scale } = light.star;
        lamps.reward.position.set(point.x, point.y, point.z);
        lamps.reward.scale.setScalar(scale);
        lamps.reward.rotation.z = motion ? 0.17 * (1 - light.star.arrival) : 0;
      }
      const pose = libraryOwlPose(trips, motion);
      owl.root.position.set(pose.x, pose.y, pose.z);
      owl.root.scale.setScalar(pose.scale);
      owl.root.rotation.z = pose.tilt;
      owl.head.rotation.z = state.wrongShelf !== null && !trips.length ? 0.105 : 0;
      owl.head.rotation.y = pose.look;
      const blink = motion ? Math.max(0, 1 - Math.abs(((time + 1.4) % 3.8) - 3.35) / 0.089) : 0;
      owl.gaze.scale.y = 1 - 0.92 * blink;
      owl.gaze.position.x = pose.look * 0.21;
      owl.wings.forEach((wing, i) => (wing.rotation.z = (i ? 1 : -1) * (pose.wing + 0.1)));
      const active = state.ghostPhase !== "away" && state.books[state.ghostShelf];
      ghost.root.visible = !!active;
      const g = libraryGhostPoint(state.ghostShelf, state.ghostPhase),
        attacking = state.ghostPhase === "attack";
      const warded = trips.find(
        (t) =>
          t.warded &&
          t.shelf === state.ghostShelf &&
          t.elapsedMs > LIBRARY_PICKUP_MS &&
          t.elapsedMs < LIBRARY_PICKUP_MS + 195,
      );
      const recoil = warded ? (motion ? Math.sin((Math.PI * (warded.elapsedMs - LIBRARY_PICKUP_MS)) / 195) : 0.75) : 0;
      ghost.root.position.set(
        g.x - 0.32 * recoil,
        g.y + (motion ? Math.sin(time * 2.55) * 0.035 : 0) + 0.13 * recoil,
        g.z,
      );
      ghost.root.rotation.z = attacking ? -0.1 + 0.2 * recoil : 0.08;
      ghost.root.scale.setScalar(attacking ? 0.97 : 0.78);
      if (light.stolen) {
        const { ghostPoint, ghostScale } = light.stolen;
        ghost.root.visible = true;
        ghost.root.position.set(ghostPoint.x, ghostPoint.y, ghostPoint.z);
        ghost.root.scale.setScalar(ghostScale);
        ghost.root.rotation.z = -0.16;
      }
      ghost.arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * (attacking ? 0.15 : 0.77)));
      features.forEach((b, shelf) => {
        const rising = trips.find((t) => t.shelf === shelf && t.elapsedMs < LIBRARY_PICKUP_MS);
        const p = libraryBookPoint(shelf),
          lift = rising && motion ? rising.elapsedMs / LIBRARY_PICKUP_MS : 0;
        b.visible = !!state.books[shelf] && (shelf !== state.pickedShelf || !!rising);
        b.position.y = p.y + 0.089 * lift;
        b.rotation.set(-0.035, -0.16, shelf === state.wrongShelf ? 0.13 : -0.085 - lift * 0.045);
      });
      for (let i = 0; i < slots.length; i++) {
        const { volume, ward } = slots[i],
          t = trips.find((trip) => trip.id % slots.length === i);
        if (!t) {
          volume.visible = false;
          ward.visible = false;
          continue;
        }
        const flight = libraryFlight(t, motion);
        volume.visible = flight.visible;
        volume.geometry = features[t.shelf].geometry;
        volume.material = features[t.shelf].material;
        volume.position.set(flight.x, flight.y, flight.z);
        volume.rotation.set(flight.pitch, -0.16, flight.tilt);
        volume.scale.setScalar(flight.scale);
        const p = libraryShieldPoint(t.shelf);
        ward.visible = flight.shield;
        ward.position.set(p.x, p.y, p.z);
        ward.rotation.z = -0.09;
        ward.scale.setScalar(0.93);
      }
      archive.forEach((b, i) => {
        b.visible = i < state.collected;
      });
      stamp.position.set(
        LIBRARY_STAMP_POINT.x,
        LIBRARY_STAMP_POINT.y + libraryStampLift(trips, motion),
        LIBRARY_STAMP_POINT.z,
      );
      const imprint = trips.find((t) => t.elapsedMs >= LIBRARY_STAMP_MS && t.elapsedMs < LIBRARY_STAMP_MS + 245);
      shine.visible = !!imprint;
      if (imprint) {
        const t = (imprint.elapsedMs - LIBRARY_STAMP_MS) / 245;
        shine.position.set(
          LIBRARY_STAMP_POINT.x,
          LIBRARY_STAMP_POINT.y + 0.1 + (motion ? t * 0.19 : 0),
          LIBRARY_STAMP_POINT.z + 0.21,
        );
        shine.scale.setScalar(motion ? 1 - t * 0.66 : 0.83);
      }
    },
  };
};
export default build;
