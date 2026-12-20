// Bundled examples. These marks use the same desktop renderer as live answers.
import { showcaseBeats } from './intro.mjs';
import {
  solveAndaazRecipe,
  solveBlanketRun,
  solveClearAir,
  solveFogRescue,
  solveSecretSanta,
  solveShaadiSeating,
} from './winter-aws.mjs';

const [research, growth, history, molecule, planet, list] = showcaseBeats('you');
const example = (id, title, detail, marks) => ({ id, title, detail, marks });
const mark = (kind, title, data) => ({ kind, title, ...data });
const fogMarks = solveFogRescue().beats[0].marks;
const airMarks = solveClearAir().beats[0].marks;
const shaadiMarks = solveShaadiSeating().beats[0].marks;
const andaazMarks = solveAndaazRecipe().beats[0].marks;
const santaMarks = solveSecretSanta().beats[0].marks;
const blanketMarks = [
  mark('table', '2°C Night-Shelter Stock (Atomic CAS Locks)', {
    columns: ['Bundle', 'Night Shelter', 'Item', 'Ready', 'Lock'],
    rows: [
      ['BND-101', 'Kashmere Gate Shelter #3', 'Heavy Wool Blankets', '45', 'v1'],
      ['BND-102', 'AIIMS Family Winter Tent', 'Thermal Kids Jackets', '28', 'v1'],
      ['BND-103', 'Old Delhi Station Camp', 'Quilted Sleeping Mats', '34', 'v1'],
    ],
  }),
  mark('flow', 'AWS Cedar + Atomic Claim Pipeline', {
    nodes: [
      { id: '1', text: 'Verified Volunteer', tone: 'sky' },
      { id: '2', text: 'AWS Cedar: ALLOW', shape: 'diamond', tone: 'teal' },
      { id: '3', text: 'CAS Lock (No Double-Claim)', tone: 'amber' },
    ],
    links: [{ from: '1', to: '2' }, { from: '2', to: '3', label: '<= 60 cap' }],
  }),
];
const stops = [
  { name: 'Bengaluru', lat: 12.97, lon: 77.59 },
  { name: 'Mumbai', lat: 19.08, lon: 72.88 },
  { name: 'New Delhi', lat: 28.61, lon: 77.21 },
];
const examples = [
  example('winter-fog', 'Fog Mode · Rail Rescue', 'North India winter train fog drift, FOB walk & backup trains.', fogMarks),
  example('winter-air', 'Clear Air · Smog Window', 'Fresh nearby vs stale AQI sensors & afternoon inversion curve.', airMarks),
  example('winter-blanket', 'Blanket Run · AWS Cedar', 'Atomic 2°C night-shelter stock locks & AWS Cedar policy guard.', blanketMarks),
  example('winter-shaadi', 'Shaadi Seating Solver', '400-guest heated Bukhari zones, wheelchair ramps & late RSVPs.', shaadiMarks),
  example('winter-andaaz', "Andaaz Se · Dadi's Halwa", 'Turns "thoda sa" winter halwa cues into a visual checklist.', andaazMarks),
  example('winter-santa', 'Secret Santa, Sorted', 'Multi-city festive gift exchange with off-limit pairs.', santaMarks),
  example('research', 'Research cards', 'An answer with sources, ready to show on the desktop.', [
    { ...research.marks[0], title: 'Research example' },
  ]),
  example('charts', 'Charts', 'A comparison and a time series built from sample data.', [
    mark('bars', 'Weekly focus time', { unit: 'h', bars: [{ label: 'Week 1', value: 6 }, { label: 'Week 2', value: 9 }, { label: 'Week 3', value: 12 }] }),
    { ...growth.marks[0], title: 'Compound growth', plots: growth.marks[0].plots.map((p) => ({ ...p, tone: 'accent' })) },
  ]),
  example('flow', 'Workflow diagram', 'Follow a decision from input to outcome.', [
    mark('flow', 'Document review', {
      nodes: [{ id: 'in', text: 'Open draft' }, { id: 'check', text: 'Ready?', shape: 'diamond' }, { id: 'yes', text: 'Export PDF' }, { id: 'no', text: 'Revise draft' }],
      links: [{ from: 'in', to: 'check' }, { from: 'check', to: 'yes', label: 'Yes' }, { from: 'check', to: 'no', label: 'Revise' }],
    }),
  ]),
  example('map', 'Route map', 'Place real cities on a map and trace a sample route.', [
    mark('map', 'Across India', { region: 'India', pins: stops, routes: [{ from: 'Bengaluru', to: 'Mumbai' }, { from: 'Mumbai', to: 'New Delhi' }] }),
  ]),
  example('models', '3D and science', 'Rotate Saturn and see caffeine drawn from its structure.', [
    { ...planet.marks[0], title: 'Saturn and Titan', parts: planet.marks[0].parts.map((part) => ({ ...part, tone: 'white' })) },
    molecule.marks[0],
  ]),
  example('planning', 'Planning', 'Tick a checklist and scan a timeline.', [
    { ...list.marks[0], title: 'Presentation checklist', items: ['Check the projector', 'Open the showcase', 'Pick a demo to explore'] },
    { ...history.marks[0], title: 'Spaceflight milestones' },
  ]),
  example('learning', 'Interactive lesson', 'Try a quiz with immediate feedback and a worked example.', [
    mark('quiz', 'Read a chart', { questions: [
      { text: 'What does a taller bar usually mean?', options: ['A larger value', 'A later date', 'A wider range'], answer: 'A larger value', explain: 'Bar height represents the value. The axis tells you its units.' },
      { text: 'Which view works well for change over time?', options: ['A line graph', 'A list of sources', 'A map'], answer: 'A line graph', explain: 'A line connects observations in time order.' },
    ] }),
    mark('math', 'Percent change', { steps: [{ tex: '\\frac{12-9}{9}=\\frac{3}{9}', note: 'Subtract the old value, then divide by it.' }, { tex: '\\frac{3}{9}\\times100\\approx33.3\\%', note: 'Multiply by 100 to express it as a percentage.' }] }),
  ]),
];

export const presentationCatalog = examples.map(({ id, title, detail }) => ({ id, title, detail }));

export function presentationBeats(id) {
  const selected = id === 'all' ? examples : examples.filter((e) =>
    id === 'highlights' ? ['winter-fog', 'winter-air', 'winter-blanket'].includes(e.id) : e.id === id);
  if (id === 'all') {
    return selected.slice(0, 12).map(({ title, marks }) => ({
      say: `Showcase · ${title}`,
      marks: [marks[0]],
    }));
  }
  return selected.map(({ title, marks }) => ({
    say: `Showcase · ${title}`,
    marks,
  }));
}
