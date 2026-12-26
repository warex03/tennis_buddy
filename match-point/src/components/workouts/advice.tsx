import { H2 } from './bits';

const WEEK: [string, string, string][] = [
  ['Mon', 'Strength A', 'Strength A, 2 sets each'],
  ['Tue', 'Tennis, then arm care', 'Tennis, then arm care'],
  ['Wed', 'Conditioning', 'Strength B, 2 sets each'],
  ['Thu', 'Tennis, then arm care', 'Tennis, then arm care'],
  ['Fri', 'Strength B', 'Warm-up only'],
  ['Sat', 'Tennis or practice sets', 'Match'],
  ['Sun', 'Rest', 'Rest or easy walk'],
];
const RULES = [
  ['Choose the weight', 'Finish each set feeling you had about two good reps left. When you hit the top of the range on every set, add the smallest weight you can.'],
  ['Order the work', 'Warm up first, then speed and throws while fresh, then heavy lifts, then trunk. Leave shoulder and forearm work until after you play.'],
  ['Stop for pain', 'Muscle effort is fine. Sharp pain, joint pain or pain that lingers the next day is not. If it keeps coming back, or you have an injury or heart condition, see a doctor or physio first.'],
];

export const Advice = () => (
  <section className="mt-16 lg:mt-24">
    <h2 className={H2}>Two strength days, one conditioning day</h2>
    <p className="mt-3 max-w-2xl text-muted-foreground">A sample week with the starter workouts, for someone who plays two or three times. Move the days to fit your court times.</p>
    <table className="mt-6 w-full border-collapse text-left">
      <thead><tr>{['Day', 'Building up', 'Match weeks'].map(h => <th key={h} className="border-b-2 border-primary py-2.5 pr-3 font-bold">{h}</th>)}</tr></thead>
      <tbody>{WEEK.map(([day, build, match]) => <tr key={day} className="align-top"><th scope="row" className="border-b py-2.5 pr-3 font-semibold">{day}</th><td className="border-b py-2.5 pr-3">{build}</td><td className="border-b py-2.5">{match}</td></tr>)}</tbody>
    </table>
    <div className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-3">{RULES.map(([title, text]) => <div key={title}><h3 className="text-xl font-extrabold">{title}</h3><p className="mt-1.5 text-muted-foreground">{text}</p></div>)}</div>
  </section>
);
