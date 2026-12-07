import type { CSSProperties } from "react";
import { asset } from "../ui";
import { GATE_FLIGHT_MS, type GateSide } from "./model";
import { flightBeats, sampleDragonMotion, type DragonPresentation } from "./motion";
import styles from "./flight.module.css";

type Expression = "joy" | "surprise" | "salute";
type Motion = ReturnType<typeof sampleDragonMotion>;
type Pose = { x: number; y: number; bank: number; scale: number; wings: number };

const GAME = "dragon-flight";
const GATES = ["portal-left", "portal-right"] as const;
const EXPRESSIONS = ["joy", "surprise", "salute"] as const;
// Alternate sides as each hatchling joins so even a small flock has a readable silhouette.
const FORMATION = [
  [-17, -7], [17, -7], [-28, -12], [28, -12], [-39, -17], [39, -17],
  [-9, -18], [9, -18], [-21, -24], [21, -24],
] as const;
const HOME: Pose = { x: 50, y: 73, bank: 0, scale: 1, wings: 1 };

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => value * value * (3 - 2 * value);
const mix = (start: number, end: number, value: number) => start + (end - start) * value;

function blendPose(from: Pose, to: Pose, weight: number): Pose {
  return {
    x: mix(from.x, to.x, weight), y: mix(from.y, to.y, weight), bank: mix(from.bank, to.bank, weight),
    scale: mix(from.scale, to.scale, weight), wings: mix(from.wings, to.wings, weight),
  };
}

function gatePose(world: DragonPresentation, motion: Motion): Pose {
  const { side, aim, launch, approach, aftermath, flightMs, cover } = motion;
  if (world.phase === "gate") return { ...HOME, x: HOME.x + aim * 6, bank: aim * 14, wings: 1 - Math.abs(aim) * 0.08 };

  const correct = world.outcome === "correct";
  const wrong = world.outcome === "incorrect";
  const windup = ease(clamp(flightMs / flightBeats.windUp));
  const ready = { ...HOME, x: HOME.x + launch * 6 + side * windup * 2,
    bank: launch * 14 + side * windup * 10, wings: 1 - windup * 0.1 };
  const contact = { ...HOME, x: 50 + side * (correct ? 25 : 15), y: correct ? 51 : 60,
    bank: side * (correct ? 12 : 16), scale: correct ? 0.76 : 0.87, wings: correct ? 0.90 : 0.97 };
  if (flightMs < flightBeats.contact) {
    const pose = blendPose(ready, contact, approach);
    const stroke = Math.sin(approach * Math.PI);
    return { ...pose, y: pose.y + stroke * (wrong ? 2 : 3), bank: pose.bank + side * stroke * 12,
      wings: pose.wings - stroke * (wrong ? 0.1 : 0.07) };
  }

  const exit = { ...contact, x: 50 + side * (correct ? 26 : 8), y: correct ? 47 : wrong ? 64 : 54,
    bank: wrong ? -side * 17 : side * 8, scale: correct ? 0.68 : 0.81, wings: wrong ? 0.82 : 1 };
  if (flightMs < flightBeats.settle) return blendPose(contact, exit, aftermath);

  if (flightMs < flightBeats.cover) return { ...exit, y: exit.y - cover * 2, bank: exit.bank * (1 - cover * 0.35) };
  const emerging = { ...HOME, x: HOME.x + side * 5, y: HOME.y + 5, scale: 0.88 };
  return blendPose(emerging, HOME, 1 - cover);
}

function finalePose(opened: boolean, { gather, push, outroMs, salute }: Motion): Pose {
  const gathered = { ...HOME, y: 68, bank: -5, wings: 0.95 };
  const diving = { x: 49, y: 57, bank: -4, scale: 0.86, wings: 0.86 };
  if (outroMs < flightBeats.gather) return blendPose(HOME, gathered, gather);
  if (outroMs < flightBeats.resolve) return blendPose(gathered, diving, push);

  // The exit path curves back towards the viewer so the turn to face them is visible.
  const passage: Pose = opened ? { x: 53, y: 42, bank: 12, scale: 0.56, wings: 0.66 }
    : { x: 24, y: 52, bank: -28, scale: 0.74, wings: 0.90 };
  const turn: Pose = opened ? { x: 71, y: 40, bank: 32, scale: 0.66, wings: 0.88 }
    : { x: 21, y: 43, bank: 7, scale: 0.68, wings: 0.95 };
  const approach: Pose = { x: opened ? 55 : 39, y: 60, bank: opened ? -13 : 12, scale: 1.12, wings: 1 };
  const rest: Pose = { ...HOME, x: opened ? 52 : 41, y: 61, bank: opened ? -5 : 4, scale: 1.18 };
  const beat = (from: number, to: number) => ease(clamp((outroMs - from) / (to - from)));
  if (outroMs <= flightBeats.passage) return blendPose(diving, passage, beat(flightBeats.resolve, flightBeats.passage));
  if (outroMs <= flightBeats.wheel) {
    const t = beat(flightBeats.passage, flightBeats.wheel);
    const pose = blendPose(passage, turn, t);
    return { ...pose, y: pose.y - 3 * Math.sin(t * Math.PI) };
  }
  if (outroMs < flightBeats.show) {
    const t = beat(flightBeats.wheel, flightBeats.show);
    const pose = blendPose(turn, approach, t);
    return { ...pose, x: pose.x + (opened ? 5 : -3) * Math.sin(t * Math.PI) };
  }
  const finish = ease(clamp((outroMs - flightBeats.show) / 280));
  const pose = blendPose(approach, rest, finish);
  return { ...pose, bank: pose.bank - (opened ? 6 * Math.sin(salute * Math.PI) : 0) };
}

function Sparks({ x, y, intensity }: { x: number; y: number; intensity: number }) {
  if (intensity <= 0) return null;
  return (
    <div className={styles.sparks} style={{ left: `${x}%`, top: `${y}%`, opacity: intensity }}>
      {[[-12, -9], [6, -16], [14, 2], [-1, 12]].map(([dx, dy], index) => (
        <i key={index} style={{ transform: `translate(${dx}px, ${dy}px) scale(${0.45 + intensity * (index % 2 ? 0.7 : 1.15)})` }} />
      ))}
    </div>
  );
}

function FlightTrails({ world, motion, companions }: { world: DragonPresentation; motion: Motion; companions: number }) {
  const { push, wake, flightMs, outroMs } = motion;
  const finale = world.phase === "boss";
  const lead = finale ? finalePose(world.bossOpened, motion) : gatePose(world, motion);
  const charge = 1 - ease(clamp((outroMs - flightBeats.resolve) / 220));
  const paths = Math.min(5, companions + 1);
  const wingSamples = wake > 0 ? Array.from({ length: 7 }, (_, index) => {
    if (finale) {
      const age = Math.max(flightBeats.resolve, outroMs - (6 - index) * 48);
      return finalePose(world.bossOpened, sampleDragonMotion({ ...world, outroElapsedMs: age }));
    }
    const age = Math.max(0, flightMs - (6 - index) * 17);
    return gatePose(world, sampleDragonMotion({ ...world, flightProgress: age / GATE_FLIGHT_MS }));
  }) : [];
  return (
    <svg className={styles.stormTrails} viewBox="0 0 100 100" preserveAspectRatio="none">
      {finale && push > 0 && charge > 0 && Array.from({ length: paths }, (_, index) => {
        const [dx, dy] = index ? FORMATION[index - 1] : [0, 0];
        const x = lead.x + dx;
        const y = lead.y + dy * 0.78 - 2;
        const wave = clamp((push - index * 0.05) / 0.78);
        return <path key={index} d={`M ${x} ${y} Q ${x} ${y - 3} 50 43`}
          pathLength={1} strokeDasharray="1" strokeDashoffset={1 - wave} opacity={wave * charge} />;
      })}
      {wingSamples.length > 0 && [-1, 1].map((wing) => {
        const d = wingSamples.map((p, index) => {
          const tip = wing * 15 * p.wings * p.scale;
          return `${index ? "L" : "M"} ${p.x + tip} ${p.y - 3 * p.scale + tip * Math.sin(p.bank * Math.PI / 180) * 0.4}`;
        }).join(" ");
        return <g key={wing} opacity={wake} className={!finale || world.bossOpened ? styles.clearingTrail : styles.bypassTrail}>
          <path d={d} className={styles.wakeRibbon} /><path d={d} />
        </g>;
      })}
    </svg>
  );
}

export function FlatFlightArt({ world, previewSide }: { world: DragonPresentation; previewSide: GateSide | null }) {
  const { phase, chosenSide, outcome, flock, tutorialGate, bossOpened, entryFlight } = world;
  const motion = sampleDragonMotion(world);
  const { side, flightMs, outroMs, aftermath, aperture, dawn, salute, resolved, cover, pulse, join, gust, gatesClosed } = motion;
  const flying = phase === "flight";
  const finale = phase === "boss";
  const correct = flying && outcome === "correct";
  const wrong = flying && outcome === "incorrect";
  const portalX = 50 + side * 25;
  const entryWorld: DragonPresentation | undefined = finale && entryFlight && outroMs < 120
    ? { ...world, ...entryFlight, phase: "flight" } : undefined;
  const finaleStart = finale ? finalePose(bossOpened, motion) : gatePose(world, motion);
  const lead = entryWorld ? blendPose(gatePose(entryWorld, sampleDragonMotion(entryWorld)), finaleStart, ease(outroMs / 120)) : finaleStart;
  const beat = resolved ? "reveal" : outroMs >= flightBeats.gather ? "burst" : "gather";

  const expression: Expression | undefined = finale ? (bossOpened ? "salute" : "joy")
    : correct ? "joy" : wrong ? "surprise" : undefined;
  const showFace = finale ? ease(clamp((outroMs - flightBeats.wheel - 140) / 300))
    : correct ? ease(clamp((aftermath - 0.55) / 0.35)) : Number(wrong && flightMs >= flightBeats.contact && gust > 0.15);
  const companions = Math.min(FORMATION.length, Math.max(0, flock - 1));
  const newlyJoined = correct && world.joined && companions > 0 && join < 1;
  const joinSlot = companions - 1;
  const [joinX, joinY] = FORMATION[Math.max(0, joinSlot)];
  const mist = flying && cover > 0;
  const revealAtHome = ease(clamp((flightMs - 666) / 69));
  const stillX = flying ? (correct ? portalX : 50 + side * 15) : finale && !bossOpened && resolved ? 41 : 50;
  const stillY = flying ? (correct ? 53 : 61) : finale && resolved ? 61 : 67;
  const bypass = finale && !bossOpened ? ease(clamp((outroMs - flightBeats.resolve) / (flightBeats.passage - flightBeats.resolve))) : 0;

  return (
    <div className={styles.fallbackArt} data-phase={phase} data-outcome={outcome ?? undefined}
      data-expression={finale && !resolved ? undefined : expression}
      data-beat={finale ? beat : undefined} data-victory={finale ? bossOpened : undefined}
      data-cover={mist || undefined} data-gates-closed={flying && gatesClosed || undefined}
      style={{
        "--flock-x": `${lead.x}%`, "--flock-y": `${lead.y}%`, "--flock-scale": lead.scale,
        "--flock-lean": `${lead.bank}deg`, "--wings": lead.wings, "--face": showFace,
        "--flock-visibility": 1 - cover ** 3,
        "--still-x": `${stillX}%`, "--still-y": `${stillY}%`,
        "--storm-open": aperture, "--bypass": bypass, "--dawn": dawn,
        "--cloud-texture": 'url("/games/v2/vocabulary/dragon-flight/parallax-top-tiling.webp")',
      } as CSSProperties}>
      {!finale && (
        <div className={styles.gates}>
          {GATES.map((gate, index) => (
            <figure className={styles.portal} key={gate} data-preview={previewSide === index}
              data-tutorial={tutorialGate === index} data-selected={chosenSide === index} data-outcome={outcome ?? undefined}
              data-contact={flying && flightMs >= flightBeats.contact || undefined}>
              <img alt="" draggable={false} src={asset(GAME, "object")} />
              {correct && chosenSide === index && (
                <span className={styles.gatePulse} style={{
                  opacity: pulse,
                  transform: `translate(-50%, -50%) scale(${0.82 + aftermath * 0.4})`,
                }} />
              )}
            </figure>
          ))}
        </div>
      )}
      {finale && (
        <>
          <div className={styles.stormSky} />
          <div className={styles.sunbreak} />
          <img className={styles.boss} alt="" draggable={false} src={asset(GAME, "secondary")}
            style={{ "--retreat": bossOpened ? aperture : motion.detour * 0.45 } as CSSProperties} />
          <div className={styles.stormBank} data-bank="left" />
          <div className={styles.stormBank} data-bank="right" />
        </>
      )}
      {(finale || correct && motion.wake > 0) && <FlightTrails world={world} motion={motion} companions={companions} />}
      {wrong && gust > 0 && (
        <div className={styles.gust} style={{ left: `${lead.x + side * 7}%`, top: `${lead.y - 5}%`, opacity: gust,
          transform: `translate(-50%, -50%) rotate(${side * -23}deg)` }}>
          <i /><i /><i />
        </div>
      )}
      {flying && gatesClosed && <div className={styles.centreGlide} />}
      {correct && <Sparks x={portalX} y={51} intensity={pulse} />}
      {finale && bossOpened && salute > 0 && <Sparks x={lead.x + 12} y={lead.y - 8} intensity={Math.sin(salute * Math.PI)} />}
      {FORMATION.slice(0, companions).map(([x, y], index) => {
        if (newlyJoined && joinSlot === index) return null;
        const lag = finale && resolved ? Math.min(180, (index + 1) * 60) : 0;
        const trailing = lag ? finalePose(bossOpened, sampleDragonMotion({ ...world, outroElapsedMs: Math.max(flightBeats.resolve, outroMs - lag) })) : lead;
        const depth = Math.floor(index / 2);
        // Hatchlings spread behind the lead as it comes towards the camera. Leave room for the outermost wings.
        const spread = finale ? Math.min(1, (Math.min(trailing.x, 100 - trailing.x) - 5) / 39) : 0.64 * trailing.scale;
        const lift = finale ? 0.78 + 0.3 * showFace : 0.74 * trailing.scale;
        const wingmateScale = trailing.scale * (0.94 - depth * 0.075);
        return <img className={styles.companion} key={index} alt="" draggable={false} src={asset(GAME, "companion")}
          style={{ "--wingmate-x": `${trailing.x + x * spread}%`, "--wingmate-y": `${trailing.y + y * lift}%`,
            "--wingmate-lean": `${trailing.bank * 0.7}deg`, "--wingmate-scale": wingmateScale,
            "--still-mate-x": `${stillX + x * (finale ? 0.9 : 0.64)}%`,
            "--still-mate-y": `${stillY + y * (finale ? 1 : 0.74)}%`,
            "--still-mate-scale": 0.90 - depth * 0.075,
          } as CSSProperties} />;
      })}
      {newlyJoined && motion.crossing && (
        <img className={styles.joining} alt="" draggable={false} src={asset(GAME, "companion")}
          style={{ left: `${mix(portalX, lead.x + joinX * 0.64 * lead.scale, join)}%`, top: `${mix(51, lead.y + joinY * 0.74 * lead.scale, join)}%`,
            opacity: mix(0.5, 1, join),
            "--join-scale": mix(0.58, lead.scale * (0.94 - Math.floor(joinSlot / 2) * 0.075), join),
            "--join-lean": `${mix(side * 15, lead.bank * 0.7, join)}deg`,
          } as CSSProperties} />
      )}
      <div className={styles.flock} data-show-face={expression}>
        <img className={styles.actor} alt="" draggable={false} src={asset(GAME, "actor")} />
        {EXPRESSIONS.map((face) => (
          <img key={face} className={styles.expression} data-face={face} alt="" draggable={false} src={asset(GAME, `expression-${face}`)} />
        ))}
      </div>
      {mist && (
        <div className={styles.mistLane}>
          <div className={styles.returnMist} style={{
            left: `${50 + side * (correct ? 26 : 8)}%`, top: `${correct ? 46 : wrong ? 64 : 54}%`,
            opacity: cover * (flightMs < flightBeats.cover ? 1 : 1 - ease(clamp((flightMs - flightBeats.cover) / 100))),
          }} />
          <div className={styles.returnMist} style={{ left: `${50 + side * 5}%`, top: "76%", opacity: cover * revealAtHome }} />
        </div>
      )}
    </div>
  );
}
