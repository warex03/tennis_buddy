// The exercise library of /workouts. Plain data: what people save in their workouts only refers to these ids,
// so an id that is in use must never change or be given to another exercise.

/** Parts of the body map (body-map.ts) that exercises are sorted by. */
export const MUSCLES = {
  quadriceps: 'Quads',
  gluteal: 'Glutes and outer hips',
  hamstring: 'Hamstrings',
  calves: 'Calves',
  tibialis: 'Shins',
  adductors: 'Inner thighs',
  'hip-flexors': 'Hip flexors',
  abs: 'Abs',
  obliques: 'Obliques',
  'lower-back': 'Lower back',
  'upper-back': 'Upper back and lats',
  trapezius: 'Traps',
  deltoids: 'Shoulders and rotator cuff',
  serratus: 'Serratus',
  chest: 'Chest',
  triceps: 'Triceps',
  biceps: 'Biceps',
  forearm: 'Forearms and grip',
} as const;
export type Muscle = keyof typeof MUSCLES;

/** The 3D figures name muscles more finely than the map does. */
const PART = {
  'Quads': 'quadriceps',
  'Glutes': 'gluteal',
  'Abductors': 'gluteal',
  'Hamstrings': 'hamstring',
  'Calves': 'calves',
  'Tibialis': 'tibialis',
  'Adductors': 'adductors',
  'Hip Flexors': 'hip-flexors',
  'Core': 'abs',
  'Obliques': 'obliques',
  'Lower Back': 'lower-back',
  'Upper Back': 'upper-back',
  'Lats': 'upper-back',
  'Traps': 'trapezius',
  'Rear Delts': 'deltoids',
  'Front Delts': 'deltoids',
  'Side Delts': 'deltoids',
  'Triceps': 'triceps',
  'Biceps': 'biceps',
  'Forearms': 'forearm',
  'Chest': 'chest',
} as const satisfies Record<string, Muscle>;
type Named = keyof typeof PART;

export const EQUIPMENT = ['None', 'Band', 'Ladder', 'Cones', 'Rope', 'Medicine ball', 'Trap bar', 'Dumbbells', 'Cable', 'Pull-up bar', 'Bench'] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const GROUPS: { name: string; text: string }[] = [
  { name: 'Warm-up and mobility', text: 'Open the hips and upper back before you ask them to rotate.' },
  { name: 'Footwork and conditioning', text: 'Short, sharp efforts in every direction.' },
  { name: 'Power', text: 'Do these fresh. Stop the set when the speed drops.' },
  { name: 'Legs and hips', text: 'The base of every serve and groundstroke.' },
  { name: 'Trunk', text: 'Pass force from legs to racquet, and resist twisting.' },
  { name: 'Shoulder, arm and grip', text: 'Balance out all the serving and forehands.' },
];

export interface Mistake { /** Name of the movement in the 3D file. */ id: string; /** Where the figure is marked. */ region: string; text: string }
export interface Exercise {
  /** Also the name of its file in public/exercises-3d. */
  id: string;
  /** Index in GROUPS. */
  group: number;
  name: string;
  equipment: Equipment;
  /** Sets and reps to start with. In a workout everyone can set their own. */
  dose: string;
  /** What it does for tennis. */
  why: string;
  steps: string[];
  tip: string;
  /** In the order of the 3D file, with their share of the work from 0 to 1. */
  muscles: [Named, number][];
  mistakes: Mistake[];
}

// The order matters: the nth exercise is the nth picture in pictures-male.jpg and pictures-female.jpg.
export const EXERCISES: Exercise[] = [
  {
    id: 'worlds-greatest-stretch', group: 0, name: 'World’s greatest stretch', equipment: 'None', dose: '5 each side',
    why: 'Lunge, hip and rotation range in one move.',
    steps: [
      'From a plank, step one foot up beside your hand.',
      'Let the hips sink, then turn the chest and reach that arm to the ceiling.',
      'Bring the hand down, step back and switch sides.',
    ],
    tip: 'Move with your breath rather than forcing the stretch.',
    muscles: [['Hip Flexors', 1], ['Adductors', 0.8], ['Glutes', 0.7], ['Core', 0.5], ['Obliques', 0.8], ['Upper Back', 0.5]],
    mistakes: [{ id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'half', region: 'torso', text: 'Not far enough' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'quadruped-thoracic-rotation', group: 0, name: 'Kneeling thoracic rotation', equipment: 'None', dose: '8 each side',
    why: 'Upper-back turn for a fuller backswing.',
    steps: [
      'Start on hands and knees with one hand behind your head.',
      'Turn that elbow up to the ceiling and follow it with your eyes.',
      'Return under the body, then repeat.',
    ],
    tip: 'Keep the hips square so the turn comes from the upper back.',
    muscles: [['Obliques', 1], ['Upper Back', 0.8], ['Rear Delts', 0.4]],
    mistakes: [{ id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'half', region: 'torso', text: 'Not far enough' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: '90-90-hip-switches', group: 0, name: '90/90 hip switches', equipment: 'None', dose: '10 each side',
    why: 'Hip rotation for open-stance shots.',
    steps: [
      'Sit with knees bent, feet wide, hands behind you.',
      'Drop both knees to one side until they rest near the floor.',
      'Lift them slowly and roll over to the other side.',
    ],
    tip: 'Stay in a range that does not pinch the hip.',
    muscles: [['Glutes', 1], ['Abductors', 0.7], ['Adductors', 0.7], ['Hip Flexors', 0.5]],
    mistakes: [{ id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'half', region: 'hips', text: 'Not far enough' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'banded-monster-walk', group: 0, name: 'Banded monster walk', equipment: 'Band', dose: '2 × 12 steps each way',
    why: 'Wakes up the outer hips that keep knees steady.',
    steps: [
      'Loop a band around your legs at the knees and sit into a quarter squat.',
      'Step out wide, keeping tension on the band.',
      'Bring the other foot along slowly, never letting the feet touch.',
    ],
    tip: 'Toes forward, knees over toes.',
    muscles: [['Abductors', 1], ['Glutes', 0.9], ['Quads', 0.5]],
    mistakes: [{ id: 'side', region: 'torso', text: 'Body leans away' }, { id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'lateral-ladder-drill', group: 1, name: 'Lateral ladder drill', equipment: 'Ladder', dose: '4 lengths each way',
    why: 'Quick, light adjustment steps before contact.',
    steps: [
      'Stand side-on to the ladder, knees soft.',
      'Put both feet in each square, one at a time.',
      'Return leading with the other foot.',
    ],
    tip: 'Chalk lines or tape work if you have no ladder.',
    muscles: [['Calves', 1], ['Quads', 0.9], ['Hip Flexors', 0.6], ['Glutes', 0.5], ['Core', 0.4]],
    mistakes: [],
  },
  {
    id: 'cone-drill', group: 1, name: 'Cone drill', equipment: 'Cones', dose: '6 × 8–10 s, rest 20 s',
    why: 'Trains sprint, brake and recover to centre.',
    steps: [
      'Set four or five cones around the baseline centre mark.',
      'Sprint or shuffle to a cone, plant low, and return to centre.',
      'Take the cones in a new order each time.',
    ],
    tip: 'Slow the feet before the plant instead of slamming on one leg.',
    muscles: [['Quads', 1], ['Glutes', 0.9], ['Calves', 0.9], ['Abductors', 0.7], ['Hamstrings', 0.6]],
    mistakes: [],
  },
  {
    id: 'side-shuttle', group: 1, name: 'Side shuttle', equipment: 'None', dose: '6 × 10 s, rest 20 s',
    why: 'Side-to-side baseline coverage.',
    steps: [
      'Start low between two sidelines or cones.',
      'Shuffle across and reach down to touch the line.',
      'Push off that outside leg and go back the other way.',
    ],
    tip: 'Stay at one height; bobbing wastes time.',
    muscles: [['Quads', 1], ['Glutes', 0.8], ['Calves', 0.9], ['Abductors', 0.7], ['Adductors', 0.4]],
    mistakes: [],
  },
  {
    id: 'forward-and-backward-shuffle', group: 1, name: 'Forward and backward shuffle', equipment: 'None', dose: '4 × 15 s, rest 25 s',
    why: 'Moves you in on short balls and back for lobs.',
    steps: [
      'Take an athletic stance behind the service line.',
      'Shuffle forward a few steps on the balls of your feet.',
      'Shuffle back to the start and repeat.',
    ],
    tip: 'For real lobs, turn and run; do not backpedal at speed.',
    muscles: [['Quads', 1], ['Calves', 1], ['Glutes', 0.7], ['Hamstrings', 0.5], ['Core', 0.3]],
    mistakes: [],
  },
  {
    id: 'jump-rope', group: 1, name: 'Jump rope', equipment: 'Rope', dose: '5 × 45 s, rest 30 s',
    why: 'Calf stamina and rhythm for the split step.',
    steps: [
      'Keep your elbows close and turn the rope with your wrists.',
      'Hop just high enough to clear the rope.',
      'Land softly on the balls of your feet.',
    ],
    tip: 'Once it feels easy, hop a few inches from side to side.',
    muscles: [['Calves', 1], ['Quads', 0.5], ['Forearms', 0.5], ['Core', 0.3]],
    mistakes: [{ id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'stiff', region: 'knees', text: 'Landing on stiff legs' }, { id: 'lean', region: 'torso', text: 'Chest falls forward' }],
  },
  {
    id: 'running-intervals', group: 1, name: 'Sprint', equipment: 'None', dose: '6 × 10 m, walk back',
    why: 'First-step speed to drop shots and wide balls.',
    steps: [
      'Warm up fully first.',
      'Lean forward from a staggered stance and drive the arms.',
      'Accelerate for 10 m, then slow down gradually.',
    ],
    tip: 'Add distance only after two weeks without hamstring tightness.',
    muscles: [['Quads', 1], ['Hamstrings', 0.9], ['Glutes', 0.8], ['Calves', 0.9], ['Hip Flexors', 0.5]],
    mistakes: [{ id: 'stride', region: 'feet', text: 'Foot lands too far in front' }, { id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'bounce', region: 'hips', text: 'Too much up and down' }],
  },
  {
    id: 'skater-bound', group: 2, name: 'Skater bound', equipment: 'None', dose: '3 × 5 each side',
    why: 'Sideways push-off to reach wide balls.',
    steps: [
      'Balance on one leg, knee slightly bent.',
      'Leap sideways to the other foot.',
      'Hold the landing for a second, then go back.',
    ],
    tip: 'If you cannot hold the landing, jump shorter.',
    muscles: [['Glutes', 1], ['Abductors', 0.9], ['Quads', 0.8], ['Adductors', 0.6], ['Calves', 0.6], ['Hamstrings', 0.4]],
    mistakes: [{ id: 'knees', region: 'knees', text: 'Knees cave in' }, { id: 'stiff', region: 'knees', text: 'Landing on stiff legs' }, { id: 'lean', region: 'torso', text: 'Chest falls forward' }],
  },
  {
    id: 'pogo-hops', group: 2, name: 'Pogo hops', equipment: 'None', dose: '3 × 20 hops',
    why: 'Springy ankles for the split step.',
    steps: [
      'Stand tall with nearly straight knees.',
      'Bounce off the balls of your feet.',
      'Keep ground contact as short and quiet as you can.',
    ],
    tip: 'Skip these if your Achilles is sore.',
    muscles: [['Calves', 1], ['Quads', 0.4]],
    mistakes: [{ id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'stiff', region: 'knees', text: 'Landing on stiff legs' }, { id: 'lean', region: 'torso', text: 'Chest falls forward' }],
  },
  {
    id: 'medicine-ball-rotational-throw', group: 2, name: 'Medicine ball rotational throw', equipment: 'Medicine ball', dose: '3 × 6 each side',
    why: 'The closest gym match to a groundstroke.',
    steps: [
      'Stand side-on to a solid wall, ball at your back hip.',
      'Load the back leg, then turn hips before shoulders.',
      'Throw hard into the wall and reset each rep.',
    ],
    tip: 'Use 2–4 kg. Too heavy turns it into a push.',
    muscles: [['Obliques', 1], ['Core', 0.9], ['Glutes', 0.8], ['Front Delts', 0.5], ['Quads', 0.5]],
    mistakes: [],
  },
  {
    id: 'medicine-ball-slam', group: 2, name: 'Medicine ball slam', equipment: 'Medicine ball', dose: '3 × 6',
    why: 'Fast trunk flexion, as in the serve.',
    steps: [
      'Reach the ball overhead, standing tall.',
      'Slam it down in front of you with your whole body.',
      'Pick it up with a flat back and repeat.',
    ],
    tip: 'Use a no-bounce ball, or keep your face clear of the rebound.',
    muscles: [['Lats', 1], ['Core', 0.9], ['Front Delts', 0.5], ['Triceps', 0.6], ['Glutes', 0.5]],
    mistakes: [],
  },
  {
    id: 'medicine-ball-overhead-throw', group: 2, name: 'Medicine ball overhead throw', equipment: 'Medicine ball', dose: '3 × 6',
    why: 'Overhead power for serve and smash.',
    steps: [
      'Hold the ball overhead with both hands.',
      'Lean back slightly and brace.',
      'Throw forward to a wall as hard as you can, then follow through.',
    ],
    tip: 'Do not over-arch the lower back. Go light: 1–3 kg.',
    muscles: [['Lats', 1], ['Core', 0.9], ['Triceps', 0.7], ['Front Delts', 0.6], ['Quads', 0.4]],
    mistakes: [],
  },
  {
    id: 'trap-bar-deadlift', group: 3, name: 'Trap bar deadlift', equipment: 'Trap bar', dose: '3 × 5',
    why: 'Whole-leg strength with less load on the back.',
    steps: [
      'Stand in the middle of the trap bar and grip the handles.',
      'Chest up, back flat, push the floor away.',
      'Stand tall, then lower under control.',
    ],
    tip: 'End the set when your back starts to round.',
    muscles: [['Quads', 1], ['Glutes', 0.95], ['Hamstrings', 0.6], ['Traps', 0.5], ['Lower Back', 0.5], ['Forearms', 0.4]],
    mistakes: [{ id: 'back', region: 'back', text: 'Back rounds' }, { id: 'squat', region: 'hips', text: 'Hips start too low' }, { id: 'over', region: 'back', text: 'Leaning back at the top' }],
  },
  {
    id: 'dumbbell-goblet-squat', group: 3, name: 'Dumbbell goblet squat', equipment: 'Dumbbells', dose: '3 × 8–10',
    why: 'Strength for staying low through contact.',
    steps: [
      'Hold a dumbbell upright against your chest.',
      'Sit down between your knees with your chest up.',
      'Pause, then drive up through the whole foot.',
    ],
    tip: 'Go only as deep as your heels stay down.',
    muscles: [['Quads', 1], ['Glutes', 0.85], ['Adductors', 0.5], ['Core', 0.35]],
    mistakes: [{ id: 'knees', region: 'knees', text: 'Knees cave in' }, { id: 'heels', region: 'feet', text: 'Heels come off the floor' }, { id: 'back', region: 'back', text: 'Back rounds' }],
  },
  {
    id: 'dumbbell-bulgarian-split-squat', group: 3, name: 'Dumbbell Bulgarian split squat', equipment: 'Dumbbells', dose: '3 × 6–8 each side',
    why: 'One-leg strength for lunging volleys.',
    steps: [
      'Rest the back foot on a bench, a stride behind you.',
      'Lower straight down to a level front thigh.',
      'Drive up through the front foot.',
    ],
    tip: 'Start with no weight to find your balance.',
    muscles: [['Quads', 1], ['Glutes', 0.9], ['Hamstrings', 0.45], ['Adductors', 0.4], ['Calves', 0.3], ['Forearms', 0.3]],
    mistakes: [{ id: 'knees', region: 'knees', text: 'Knees cave in' }, { id: 'lean', region: 'torso', text: 'Torso tips over the front leg' }, { id: 'half', region: 'knees', text: 'Back knee stays too high' }],
  },
  {
    id: 'dumbbell-lateral-lunge', group: 3, name: 'Dumbbell lateral lunge', equipment: 'Dumbbells', dose: '3 × 8 each side',
    why: 'Loads the groin for wide stretches.',
    steps: [
      'Hold a dumbbell at your chest and step wide.',
      'Sit back into that hip, other leg straight.',
      'Push off hard to return.',
    ],
    tip: 'Build depth gradually; the groin gets sore quickly.',
    muscles: [['Adductors', 1], ['Glutes', 0.9], ['Quads', 0.9], ['Hamstrings', 0.35]],
    mistakes: [{ id: 'knees', region: 'knees', text: 'Knees cave in' }, { id: 'back', region: 'back', text: 'Back rounds' }, { id: 'half', region: 'hips', text: 'Not deep enough' }],
  },
  {
    id: 'single-leg-dumbbell-romanian-deadlift', group: 3, name: 'Single-leg dumbbell deadlift', equipment: 'Dumbbells', dose: '3 × 8 each side',
    why: 'Hamstrings and balance for serve landings.',
    steps: [
      'Stand on one leg with a dumbbell in each hand.',
      'Hinge at the hip as the free leg reaches back.',
      'Return tall without touching down.',
    ],
    tip: 'If balance limits you, use one dumbbell and hold a wall with the other hand.',
    muscles: [['Hamstrings', 1], ['Glutes', 0.9], ['Lower Back', 0.65], ['Adductors', 0.4], ['Forearms', 0.35], ['Upper Back', 0.3], ['Abductors', 0.4]],
    mistakes: [{ id: 'back', region: 'back', text: 'Back rounds' }, { id: 'squat', region: 'knees', text: 'Squatting instead of hinging' }, { id: 'over', region: 'back', text: 'Leaning back at the top' }],
  },
  {
    id: 'nordic-hamstring-curl', group: 3, name: 'Nordic hamstring curl', equipment: 'None', dose: '2 × 4–6',
    why: 'Hamstring protection for sprints.',
    steps: [
      'Kneel on a pad with your ankles held firmly.',
      'Stay straight from knees to head and lower slowly.',
      'Catch yourself on your hands and push back up.',
    ],
    tip: 'Expect soreness. Do not start these in a match week.',
    muscles: [['Hamstrings', 1], ['Glutes', 0.4], ['Calves', 0.3], ['Lower Back', 0.3]],
    mistakes: [{ id: 'hips', region: 'hips', text: 'Hips bend' }, { id: 'half', region: 'knees', text: 'Stopping too early' }],
  },
  {
    id: 'single-leg-standing-calf-raise', group: 3, name: 'Single-leg calf raise', equipment: 'None', dose: '3 × 10–12 each side',
    why: 'Calves take load on every push-off.',
    steps: [
      'Stand on a stair edge on one foot, holding the rail.',
      'Lower the heel below the step.',
      'Rise high, pause, and lower for three seconds.',
    ],
    tip: 'Hold a dumbbell once 12 feels easy.',
    muscles: [['Calves', 1]],
    mistakes: [{ id: 'half', region: 'feet', text: 'Heels rise only half of the way' }, { id: 'soft', region: 'torso', text: 'Body rocks forward' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'seated-calf-raise', group: 3, name: 'Seated calf raise', equipment: 'Dumbbells', dose: '3 × 12–15',
    why: 'Bent-knee calf work for long matches.',
    steps: [
      'Sit with your toes on a low block and a dumbbell on each thigh.',
      'Raise the heels as high as you can.',
      'Pause, then lower slowly.',
    ],
    tip: 'Rest the weight just above the knee, not on it.',
    muscles: [['Calves', 1]],
    mistakes: [{ id: 'half', region: 'feet', text: 'Heels rise only half of the way' }, { id: 'soft', region: 'torso', text: 'Body rocks forward' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'pallof-press', group: 4, name: 'Band Pallof press', equipment: 'Band', dose: '3 × 8 each side, 2 s hold',
    why: 'Keeps the trunk still while the arms move.',
    steps: [
      'Anchor a band at chest height and stand side-on.',
      'Hold it at your chest with both hands.',
      'Press straight out, hold, and return.',
    ],
    tip: 'Do not let the band turn you.',
    muscles: [['Obliques', 1], ['Core', 0.9], ['Front Delts', 0.3]],
    mistakes: [{ id: 'twist', region: 'torso', text: 'Trunk gives way to the pull' }, { id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'half', region: 'elbows', text: 'Arms do not straighten' }],
  },
  {
    id: 'cable-standing-low-to-high-wood-chopper', group: 4, name: 'Low-to-high cable chop', equipment: 'Cable', dose: '3 × 8 each side',
    why: 'Low-to-high turn, like a topspin forehand.',
    steps: [
      'Set the cable low and stand side-on.',
      'Pull up and across your body.',
      'Pivot the back foot as the hips turn.',
    ],
    tip: 'Lead with the hips, not the arms.',
    muscles: [['Obliques', 1], ['Core', 0.9], ['Front Delts', 0.4], ['Lats', 0.3]],
    mistakes: [{ id: 'arms', region: 'torso', text: 'Only the arms move' }, { id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'band-wood-chopper', group: 4, name: 'Band wood chop', equipment: 'Band', dose: '3 × 8 each side',
    why: 'High-to-low control for slices and serves.',
    steps: [
      'Anchor a band high and stand side-on with your feet wide.',
      'Pull down and across your body to the far hip.',
      'Return slowly, staying tall.',
    ],
    tip: 'Turn through the hips and upper back, not just the arms.',
    muscles: [['Obliques', 1], ['Core', 0.9], ['Front Delts', 0.4], ['Lats', 0.3]],
    mistakes: [{ id: 'arms', region: 'torso', text: 'Only the arms move' }, { id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'dead-bug', group: 4, name: 'Dead bug', equipment: 'None', dose: '3 × 6 each side',
    why: 'Core control without loading the spine.',
    steps: [
      'Lie on your back, arms up, hips and knees at 90 degrees.',
      'Lower the opposite arm and leg slowly.',
      'Return and switch.',
    ],
    tip: 'Stop lowering when your lower back lifts.',
    muscles: [['Core', 1], ['Hip Flexors', 0.5], ['Front Delts', 0.2]],
    mistakes: [{ id: 'arch', region: 'back', text: 'Lower back lifts off the floor' }, { id: 'neck', region: 'neck', text: 'Chin is pulled to the chest' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'elbow-side-plank', group: 4, name: 'Elbow side plank', equipment: 'None', dose: '3 × 20–45 s each side',
    why: 'Side strength for off-balance shots.',
    steps: [
      'Elbow under shoulder, legs stacked.',
      'Lift your hips into a straight line.',
      'Hold and breathe.',
    ],
    tip: 'Bend your knees to make it easier.',
    muscles: [['Obliques', 1], ['Core', 0.9], ['Glutes', 0.4], ['Abductors', 0.5]],
    mistakes: [{ id: 'sag', region: 'hips', text: 'Hips drop' }, { id: 'roll', region: 'torso', text: 'Chest rolls forward' }, { id: 'neck', region: 'neck', text: 'Head drops forward' }],
  },
  {
    id: 'dumbbell-farmer-carry', group: 4, name: 'Dumbbell farmer carry', equipment: 'Dumbbells', dose: '4 × 30 m',
    why: 'Grip, posture and trunk in one.',
    steps: [
      'Stand tall with a heavy dumbbell in each hand.',
      'Pull the shoulders back and down.',
      'Walk with quick, controlled steps.',
    ],
    tip: 'Carry one side only for a harder trunk test.',
    muscles: [['Forearms', 1], ['Traps', 0.8], ['Core', 0.7], ['Glutes', 0.4], ['Quads', 0.4]],
    mistakes: [{ id: 'side', region: 'torso', text: 'Body tips to one side' }, { id: 'slouch', region: 'back', text: 'Upper back slouches' }, { id: 'shrug', region: 'shoulders', text: 'Shoulders creep up to the ears' }],
  },
  {
    id: 'dumbbell-row-unilateral', group: 5, name: 'Single-arm dumbbell row', equipment: 'Dumbbells', dose: '3 × 8–10 each side',
    why: 'Upper-back strength to slow the arm after a serve.',
    steps: [
      'Take a split stance, hinge forward and rest your free hand on the front leg.',
      'Pull the dumbbell toward your lower ribs.',
      'Squeeze the shoulder blade, then lower slowly.',
    ],
    tip: 'Do not twist to lift the weight.',
    muscles: [['Upper Back', 1], ['Lats', 0.9], ['Rear Delts', 0.6], ['Biceps', 0.6], ['Traps', 0.5], ['Lower Back', 0.4]],
    mistakes: [{ id: 'back', region: 'back', text: 'Back rounds' }, { id: 'swing', region: 'back', text: 'Body jerks up' }, { id: 'half', region: 'elbows', text: 'Elbows stop too early' }],
  },
  {
    id: 'neutral-grip-pull-up', group: 5, name: 'Neutral-grip pull-up', equipment: 'Pull-up bar', dose: '3 × 4–8',
    why: 'Lat strength for serve speed.',
    steps: [
      'Hang with palms facing each other.',
      'Pull your elbows toward your hips.',
      'Lower all the way under control.',
    ],
    tip: 'Loop a band under your feet if you need help.',
    muscles: [['Lats', 1], ['Biceps', 0.8], ['Upper Back', 0.8], ['Forearms', 0.6]],
    mistakes: [{ id: 'half', region: 'elbows', text: 'Chin stays below the bar' }, { id: 'kick', region: 'hips', text: 'Legs kick to help' }, { id: 'neck', region: 'neck', text: 'Chin reaches for the bar' }],
  },
  {
    id: 'band-external-rotation', group: 5, name: 'Band external rotation', equipment: 'Band', dose: '3 × 12–15',
    why: 'Rotator cuff strength to brake the serving arm.',
    steps: [
      'Hold a light band in both hands, elbows bent and tucked in.',
      'Turn both forearms outward.',
      'Take three seconds to return.',
    ],
    tip: 'Keep the elbows against your sides the whole time.',
    muscles: [['Rear Delts', 1], ['Upper Back', 0.5]],
    mistakes: [{ id: 'away', region: 'elbows', text: 'Elbow leaves the side' }, { id: 'half', region: 'arms', text: 'Only half of the way' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'band-high-face-pull', group: 5, name: 'Band face pull', equipment: 'Band', dose: '3 × 12–15',
    why: 'Rear shoulder balance for all the forehands.',
    steps: [
      'Anchor a band at head height.',
      'Pull toward your face with elbows high.',
      'Squeeze the shoulder blades and return slowly.',
    ],
    tip: 'Drop the elbows a little if the shoulder pinches.',
    muscles: [['Rear Delts', 1], ['Upper Back', 0.8], ['Traps', 0.7], ['Biceps', 0.3]],
    mistakes: [{ id: 'low', region: 'elbows', text: 'Elbows drop' }, { id: 'swing', region: 'back', text: 'Leaning back to pull' }, { id: 'shrug', region: 'shoulders', text: 'Shoulders creep up to the ears' }],
  },
  {
    id: 'prone-y-t-raises', group: 5, name: 'Prone Y and T raise', equipment: 'Bench', dose: '2 × 8 of each',
    why: 'Lower traps that support overhead reach.',
    steps: [
      'Lie face down on an incline bench with your arms hanging.',
      'Lift the arms into a Y with thumbs up, then lower.',
      'Lift them out into a T, then lower.',
    ],
    tip: 'Use no weight at first. Keep your neck long.',
    muscles: [['Traps', 1], ['Rear Delts', 0.9], ['Upper Back', 0.8]],
    mistakes: [{ id: 'bent', region: 'elbows', text: 'Elbows bend into a row' }, { id: 'neck', region: 'neck', text: 'Head is thrown back' }, { id: 'shrug', region: 'shoulders', text: 'Shoulders creep up to the ears' }],
  },
  {
    id: 'push-up-plus', group: 5, name: 'Push-up plus', equipment: 'None', dose: '2 × 12',
    why: 'Shoulder blade control for serving.',
    steps: [
      'Hold a high plank with straight elbows.',
      'Let the chest sink between the shoulder blades.',
      'Push the floor away to spread them.',
    ],
    tip: 'Do it on your knees if your hips sag.',
    muscles: [['Front Delts', 0.7], ['Chest', 0.6], ['Core', 0.4], ['Upper Back', 0.5]],
    mistakes: [{ id: 'sag', region: 'hips', text: 'Hips sag' }, { id: 'pike', region: 'hips', text: 'Hips are too high' }, { id: 'neck', region: 'neck', text: 'Head drops forward' }],
  },
  {
    id: 'band-wall-slide', group: 5, name: 'Band wall slide', equipment: 'Band', dose: '2 × 10',
    why: 'Smooth upward shoulder blade movement.',
    steps: [
      'Loop a light band around your forearms, forearms on a wall.',
      'Press out gently against the band.',
      'Slide up, then back down slowly.',
    ],
    tip: 'Keep your ribs down as you reach.',
    muscles: [['Upper Back', 1], ['Traps', 0.8], ['Front Delts', 0.6]],
    mistakes: [],
  },
  {
    id: 'loaded-wrist-extensor-eccentric', group: 5, name: 'Wrist extension with slow lowering', equipment: 'Dumbbells', dose: '3 × 12–15',
    why: 'Works the wrist extensors, the tennis elbow muscles.',
    steps: [
      'Rest both forearms on your thighs, palms down, a light dumbbell in each hand.',
      'Lift the backs of your hands.',
      'Lower for three to four seconds.',
    ],
    tip: 'Already have elbow pain? See a physio about loading.',
    muscles: [['Forearms', 1]],
    mistakes: [{ id: 'half', region: 'wrists', text: 'Only half of the way' }, { id: 'lift', region: 'elbows', text: 'Forearms lift off the legs' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'controlled-forearm-pronation-supination', group: 5, name: 'Forearm rotation', equipment: 'Dumbbells', dose: '2 × 12 each side',
    why: 'Forearm rotation for racquet-face control.',
    steps: [
      'Rest your forearm on your thigh, palm down.',
      'Turn the palm up slowly.',
      'Pause and turn back.',
    ],
    tip: '1–2 kg is plenty. Hold one end to make it harder.',
    muscles: [['Forearms', 1]],
    mistakes: [{ id: 'half', region: 'wrists', text: 'Only half of the way' }, { id: 'lift', region: 'elbows', text: 'Forearms lift off the legs' }, { id: 'tempo', region: 'torso', text: 'Rushing the reps' }],
  },
  {
    id: 'sleeper-stretch', group: 5, name: 'Sleeper stretch', equipment: 'None', dose: '2 × 30 s each side',
    why: 'Restores inward shoulder rotation after serving.',
    steps: [
      'Lie on your side, lower arm out front, elbow at 90 degrees.',
      'Press the forearm gently toward the floor.',
      'Hold where you feel a mild stretch behind the shoulder.',
    ],
    tip: 'Never force it. Stop if the front of the shoulder pinches.',
    muscles: [['Rear Delts', 1], ['Upper Back', 0.4]],
    mistakes: [],
  },
];

const byId = new Map(EXERCISES.map((e, i) => [e.id, { ...e, picture: i }]));
/** undefined for an id this version of the app doesn't know. */
export const exercise = (id: string) => byId.get(id);

/** Parts of the map an exercise trains: `main` ones do most of the work, `also` ones help. */
export function trains(e: Pick<Exercise, 'muscles'>): { main: Muscle[]; also: Muscle[] } {
  const pick = (hard: boolean) => [...new Set(e.muscles.filter(([, share]) => share >= 0.85 === hard).map(([name]) => PART[name]))];
  const main = pick(true); return { main, also: pick(false).filter(m => !main.includes(m)) };
}
/** The same for several exercises together, as in a workout. */
export function trainsAll(list: Pick<Exercise, 'muscles'>[]): { main: Muscle[]; also: Muscle[] } {
  const all = list.map(trains), main = [...new Set(all.flatMap(t => t.main))];
  return { main, also: [...new Set(all.flatMap(t => t.also))].filter(m => !main.includes(m)) };
}

export interface Filter { text: string; equipment: Equipment | ''; muscle: Muscle | '' }
export function search(f: Filter): Exercise[] {
  const words = f.text.trim().toLowerCase();
  const found = EXERCISES.filter(e => {
    const { main, also } = trains(e), parts = [...main, ...also];
    return (!f.equipment || e.equipment === f.equipment) && (!f.muscle || parts.includes(f.muscle))
      && (!words || [e.name, e.why, e.equipment, ...parts.map(m => MUSCLES[m]), ...e.muscles.map(m => m[0])].join(' ').toLowerCase().includes(words));
  });
  const muscle = f.muscle; if (!muscle) return found;
  const first = (e: Exercise) => Number(trains(e).main.includes(muscle)); // those that train it hardest come first
  return found.sort((a, b) => first(b) - first(a));
}
