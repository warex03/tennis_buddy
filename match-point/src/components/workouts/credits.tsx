// The licences of the figures, the player and the body map ask for their notice to be shipped with them: keep this on the page.
const MIT = [
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
  'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
];

export const Credits = () => (
  <section className="mt-16 max-w-3xl border-t pt-8 text-[15px] text-muted-foreground lg:mt-24">
    <h2 className="text-lg text-foreground">Where the exercises come from</h2>
    <p className="mt-2">The 3D figures, movements and player are from <a className="link" href="https://github.com/cihataykas/talktofit-3d-exercises">TalktoFit 3D Exercises by Mustafa Cihat Aykaş</a> (MIT). Its cable machine and benches are from <a className="link" href="https://github.com/devteamdrew/gym3d">gym3d by devteamdrew</a> (MIT). The body map is from <a className="link" href="https://github.com/melihcolpan/MuscleMap">MuscleMap by Melih Colpan</a> (MIT). The exercise list started from <a className="link" href="https://github.com/DuarteSantos8/openGym">openGym by Duarte Santos</a> (AGPL v3.0).</p>
    <p className="mt-2">Nine movements were added with TalktoFit’s movement code: the ladder, cone, side shuttle and shuffle drills, the three medicine ball throws, the band wall slide and the sleeper stretch. The tennis notes, form steps, sets and starter workouts were written for this page. All of it is general guidance.</p>
    <details className="mt-1"><summary className="link min-h-11 cursor-pointer content-center">MIT licence text</summary>
      <div className="space-y-2 text-sm"><p>Copyright (c) 2026 Melih Colpan (MuscleMap)<br />Copyright (c) 2026 Mustafa Cihat Aykaş (TalktoFit 3D Exercises)<br />Copyright (c) 2026 devteamdrew (gym3d)</p>{MIT.map(p => <p key={p}>{p}</p>)}</div>
    </details>
  </section>
);
