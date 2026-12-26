// The parts of the player the app uses. The code next to this file is TalktoFit's own (see LICENSE.txt), kept as it is
// apart from Library in asset.js, which reads one file per exercise.
export interface PlayerOptions {
  /** Address of the folder with b/ (bodies) and x/ (exercises). */
  data: string;
  accent?: number;
  background?: number | null;
  /** A tap on the figure: the number of the muscle in the clip, or 0 for none. */
  onMuscle?: (muscle: number) => void;
}
export class ExercisePlayer {
  constructor(canvas: HTMLCanvasElement, options: PlayerOptions);
  readonly renderer: { forceContextLoss(): void };
  readonly playing: boolean;
  /** 1 is normal speed. */
  speed: number;
  /** `opacity` is how hard each muscle of the clip works, from 0 to 1. False when a newer load took over. */
  load(id: string, sex: 'male' | 'female', opacity?: number[]): Promise<boolean>;
  play(): void;
  pause(): void;
  /** Shows one muscle, or all of them with 0. */
  select(muscle: number): void;
  /** Plays a mistake and marks its place, or the good form with null. */
  compare(mistake: { id: string; region: string } | null): void;
  dispose(): void;
}
