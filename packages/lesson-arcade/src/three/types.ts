import type { Camera, Object3D, Scene } from "three";

export type WorldFrame = { time: number; delta: number };

export type ThreeWorld<State> = {
  scene: Scene;
  camera: Camera;
  /** Positions of HTML targets in the world. The renderer projects them to the stage. */
  anchors?: Readonly<Record<string, Object3D>>;
  update: (state: State, frame: WorldFrame) => void;
  resize?: (width: number, height: number) => void;
  dispose?: () => void;
};

export type WorldFactory<State> = (options: { low: boolean; motion: boolean }) => ThreeWorld<State>;

export type WorldLoader<State> = () => Promise<{ default: WorldFactory<State> }>;
