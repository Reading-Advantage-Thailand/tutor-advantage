import { LIBRARY_PICKUP_MS, LIBRARY_STAMP_MS, LIBRARY_TRIP_MS } from "../../enchanted-library/model";

export type LibraryVisualTrip = {
  id: number;
  shelf: number;
  elapsedMs: number;
  warded: boolean;
  star?: boolean;
  restored?: boolean;
};
export type LibraryVisualState = {
  ghostShelf: number;
  ghostPhase: "away" | "warning" | "attack";
  trips: readonly LibraryVisualTrip[];
  pickedShelf: number | null;
  books: readonly boolean[];
  collected: number;
  wrongShelf: number | null;
  flames: number;
  stars: number;
  mistake: { shelf: number; correctShelf: number; elapsedMs: number } | null;
};
export type LibraryPoint = { x: number; y: number; z: number };
export const LIBRARY_VIEW = { minWidth: 6.4, minHeight: 5.25, targetY: 2.38, pitch: 0.11 };
export const LIBRARY_STAMP_POINT = { x: -0.98, y: 1.0, z: 1.24 };
export const LIBRARY_OWL_HOME = { x: -1.87, y: 0.88, z: 0.6 };
const rowY = (shelf: number) => 3.86 - 1.31 * shelf;
export const libraryShelfAnchor = (shelf: number) => ({ x: 1.74, y: rowY(shelf), z: 0.72 });
export const libraryBookPoint = (shelf: number) => ({ x: 0.31, y: rowY(shelf) + 0.015, z: 0.66 });
export const libraryShieldPoint = (shelf: number) => ({ x: -0.04, y: rowY(shelf) + 0.06, z: 1.1 });
export const libraryGhostPoint = (shelf: number, phase: LibraryVisualState["ghostPhase"]) => ({
  x: phase === "attack" ? -0.2 : -0.54,
  y: rowY(shelf) + (phase === "attack" ? 0.59 : 0.63),
  z: 0.5,
});
export const libraryArchivePoint = (index: number) => ({ x: -2.54 + index * 0.174, y: 0.48, z: 1.39 });
export function libraryScreenPoint(p: LibraryPoint, width: number, height: number) {
  const span = Math.max(LIBRARY_VIEW.minHeight, (LIBRARY_VIEW.minWidth * height) / width);
  const elevation = (p.y - LIBRARY_VIEW.targetY) * Math.cos(LIBRARY_VIEW.pitch) - p.z * Math.sin(LIBRARY_VIEW.pitch);
  return { x: 0.5 + (p.x * height) / (span * width), y: 0.5 - elevation / span };
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, f: number) => a + (b - a) * f;

/** The flame origin is the wick. Permanent stars are the three medallions over the window. */
export const libraryFlamePoint = (index: number): LibraryPoint => ({ x: -2.51 + 0.56 * index, y: 2.82, z: 0.62 });
export const libraryStarPoint = (index: number): LibraryPoint => ({
  x: -2.1 + 0.46 * index,
  y: 4.74 + (index === 1 ? 0.09 : 0),
  z: 0.35,
});

function travel(a: LibraryPoint, b: LibraryPoint, f: number, arch: number) {
  return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f) + arch * Math.sin(Math.PI * f), z: mix(a.z, b.z, f) };
}
type LampTheft = { point: LibraryPoint; ghostPoint: LibraryPoint; scale: number; ghostScale: number };
type StarGift = {
  point: LibraryPoint;
  scale: number;
  targetStar: number;
  targetFlame: number;
  charging: number;
  arrival: number;
};
export function libraryLightEffect(
  state: Pick<LibraryVisualState, "mistake" | "trips" | "flames" | "stars">,
  motion = true,
): {
  stolen: LampTheft | null;
  star: StarGift | null;
  revealShelf: number | null;
} {
  const revealShelf = state.mistake?.correctShelf ?? null;
  let stolen: LampTheft | null = null;
  if (state.mistake && state.mistake.elapsedMs < 1000) {
    const { shelf, elapsedMs: age } = state.mistake;
    const wick = libraryFlamePoint(Math.min(2, Math.max(0, state.flames)));
    const capture = { x: wick.x + 0.22, y: wick.y + 0.33, z: 1.04 };
    const exit = { x: -0.46, y: 3.96, z: 1.02 };
    const depart = clamp((age - 270) / 660);
    const ghostPoint = motion
      ? age < 270
        ? travel(libraryGhostPoint(shelf, "attack"), capture, ease(clamp(age / 270)), 0.34)
        : travel(capture, exit, ease(depart), 0.46)
      : capture;
    const point = {
      x: age < 270 ? wick.x : ghostPoint.x - 0.21,
      y: age < 270 ? wick.y + 0.09 : ghostPoint.y - 0.23,
      z: 1.13,
    };
    const scale = motion ? 1 - clamp((age - 770) / 230) : 0.77;
    stolen = { point, ghostPoint, scale, ghostScale: motion ? 1 - 0.55 * clamp((age - 820) / 180) : 0.86 };
  }
  const trip = state.trips.find((t) => t.star && t.elapsedMs < 935);
  if (!trip) return { stolen, star: null, revealShelf };
  const flamesAtReward = state.flames + Number(!!state.mistake);
  const targetStar = Math.min(2, Math.max(0, state.stars - 1)),
    targetFlame = Math.min(2, Math.max(0, flamesAtReward - 1));
  const book = libraryBookPoint(trip.shelf),
    wick = libraryFlamePoint(targetFlame),
    badge = libraryStarPoint(targetStar);
  const charge = { x: wick.x, y: wick.y + 0.41, z: 1.22 },
    age = trip.elapsedMs;
  const from = { x: book.x - 0.11, y: book.y + 0.25, z: 1.18 };
  const first = clamp(age / 435),
    second = clamp((age - 435) / 410);
  const point = motion
    ? age < 435
      ? travel(from, charge, ease(first), 0.37)
      : travel(charge, badge, ease(second), 0.26)
    : age < 435
      ? from
      : age < 845
        ? charge
        : badge;
  const charging = trip.restored ? Math.max(0, 1 - Math.abs(age - 435) / 205) : 0;
  const arrival = Math.max(0, 1 - Math.abs(age - 845) / 110);
  return {
    stolen,
    revealShelf,
    star: {
      point,
      targetStar,
      targetFlame,
      charging,
      arrival,
      scale: motion ? (0.76 + 0.42 * Math.sin(Math.PI * first)) * (1 - clamp((age - 815) / 120)) : 0.78,
    },
  };
}

/** Smooth the current leg between model ticks without starting a pickup, stamp or collection early. */
export function libraryFrameTrips(trips: readonly LibraryVisualTrip[], leadMs: number): readonly LibraryVisualTrip[] {
  const lead = Math.min(99, Math.max(0, leadMs));
  if (!trips.length || !lead) return trips;
  return trips.map((trip) => {
    let boundary = LIBRARY_TRIP_MS;
    if (trip.elapsedMs < LIBRARY_PICKUP_MS) boundary = LIBRARY_PICKUP_MS;
    else if (trip.elapsedMs < LIBRARY_STAMP_MS) boundary = LIBRARY_STAMP_MS;
    return { ...trip, elapsedMs: Math.min(boundary - 0.01, trip.elapsedMs + lead) };
  });
}

export function libraryFlight(trip: LibraryVisualTrip, motion = true) {
  const { shelf, elapsedMs: age } = trip;
  const from = libraryBookPoint(shelf),
    to = LIBRARY_STAMP_POINT;
  const t = clamp((age - LIBRARY_PICKUP_MS) / (LIBRARY_STAMP_MS - LIBRARY_PICKUP_MS));
  const f = motion ? ease(t) : t < 0.33 ? 0 : t < 0.72 ? 0.53 : 1;
  const arc = Math.sin(Math.PI * f);
  return {
    x: mix(from.x, to.x, f) - arc * 0.3,
    y: mix(from.y + (motion ? 0.089 : 0), to.y + 0.045, f) + arc * 0.56,
    z: mix(from.z, to.z, f) + arc * 0.6,
    tilt: mix(motion ? -0.13 : -0.085, -0.11, f) + arc * 0.31,
    pitch: mix(-0.035, -1.22, f),
    scale: mix(1, 0.71, f) * (1 - clamp((age - LIBRARY_STAMP_MS - 85) / 120)),
    visible: age >= LIBRARY_PICKUP_MS && age < LIBRARY_STAMP_MS + 205,
    shield: trip.warded && age >= 0 && age < LIBRARY_PICKUP_MS + 165,
    stamp: age >= LIBRARY_STAMP_MS && age < LIBRARY_STAMP_MS + 245,
  };
}

const perched = () => ({ ...LIBRARY_OWL_HOME, tilt: 0, wing: 0, look: 0, scale: 1 });
type OwlPose = ReturnType<typeof perched>;
export function libraryOwlPose(trips: readonly LibraryVisualTrip[], motion = true): OwlPose {
  // A second tap can arrive before the owl has landed. Depart from the first flight's
  // position at that tap, even after changing graphics mode in the middle of the trip.
  function pose(index: number, age: number): OwlPose {
    if (index < 0 || age < 0 || age >= LIBRARY_STAMP_MS + 65) return perched();
    const trip = trips[index],
      book = libraryBookPoint(trip.shelf);
    const reaching = age < LIBRARY_PICKUP_MS;
    const t = clamp(
      reaching ? age / LIBRARY_PICKUP_MS : (age - LIBRARY_PICKUP_MS) / (LIBRARY_STAMP_MS + 65 - LIBRARY_PICKUP_MS),
    );
    const previous = index > 0 && reaching ? pose(index - 1, trips[index - 1].elapsedMs - trip.elapsedMs) : perched();
    const f = ease(t);
    const atShelf = { x: book.x - 1.1, y: book.y - 0.59, z: 0.76, tilt: -0.12, scale: 0.72, look: 0.07, wing: 0.75 };
    if (!motion) return { ...perched(), wing: reaching ? 0.42 : 0.14, look: 0.055 };
    const a = reaching ? previous : atShelf,
      b = reaching ? atShelf : perched(),
      arc = Math.sin(Math.PI * f);
    return {
      x: mix(a.x, b.x, f),
      y: mix(a.y, b.y, f) + arc * 0.32,
      z: mix(a.z, b.z, f) + arc * 0.19,
      scale: mix(a.scale, b.scale, f),
      tilt: mix(a.tilt, b.tilt, f) + (reaching ? -0.15 : 0.13) * arc,
      wing: mix(a.wing, b.wing, f) + arc * (0.48 + 0.25 * Math.sin(age * 0.03)),
      look: mix(a.look, b.look, f),
    };
  }
  const last = trips.length - 1;
  return last < 0 ? perched() : pose(last, trips[last].elapsedMs);
}

export function libraryStampLift(trips: readonly LibraryVisualTrip[], motion = true) {
  let height = 0.024;
  for (const { elapsedMs: age } of trips) {
    const before = LIBRARY_STAMP_MS - age;
    if (before >= 0 && before < 200) height = motion ? 0.012 + 0.32 * Math.sin((Math.PI * (200 - before)) / 200) : 0.06;
    else if (before < 0 && before > -220) height = 0.009 + 0.015 * ease(clamp((-before - 40) / 180));
  }
  return height;
}
