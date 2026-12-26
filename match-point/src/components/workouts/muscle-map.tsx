import { BODY, BODY_BOX } from '@/domain/body-map';
import { MUSCLES, type Muscle } from '@/domain/exercises';

const isMuscle = (part: string): part is Muscle => part in MUSCLES;

/** Front and back of the body, with the trained muscles in ball yellow. For the blue panel. */
export function MuscleMap({ main, also, onPick }: { main: Muscle[]; also: Muscle[]; onPick: (m: Muscle) => void }) {
  const part = (view: string, name: string, path: string) => {
    if (!isMuscle(name)) return <path key={view + name} d={path} className="fill-white/45" />;
    const share = main.includes(name) ? 'fill-[#e4ff3a]' : also.includes(name) ? 'fill-[#9fc46f]' : 'fill-white/25';
    return (
      <path key={view + name} d={path} role="button" tabIndex={0} aria-label={`${MUSCLES[name]}, ${view}`} onClick={() => onPick(name)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(name) } }}
        className={`${share} cursor-pointer stroke-transparent stroke-[6] outline-none focus-visible:stroke-white hover:stroke-white`}><title>{MUSCLES[name]}</title></path>
    );
  };
  return (
    <figure>
      <svg viewBox={BODY_BOX} role="group" aria-label="Muscle map, front and back" className="block max-h-[540px] w-full">
        {Object.entries(BODY).flatMap(([view, parts]) => Object.entries(parts).map(([name, path]) => part(view, name, path)))}
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-2"><i className="size-3 rounded-full bg-[#e4ff3a]" />Main muscle</span>
        <span className="inline-flex items-center gap-2"><i className="size-3 rounded-full bg-[#9fc46f]" />Also working</span>
      </figcaption>
    </figure>
  );
}
