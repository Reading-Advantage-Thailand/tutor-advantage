import type { ArcadeRecap } from "@tutor-advantage/lesson-arcade";

export function RoundRecap({ recap }: { recap?: ArcadeRecap }) {
  if (!recap?.length) return null;
  return (
    <dl className="mt-2 space-y-1 text-sm font-semibold leading-[1.6] tabular-nums" aria-label="ผลในเกม">
      {recap.map(({ label, value }) => (
        <div key={label} className="flex flex-wrap gap-x-2">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
