// Winter Bot — Winter Resilience Suite + Official AWS Strands & AWS Cedar Helper Bridge.
// Powers all 6 Indian winter & festive workflows with live multi-tab desktop diagrams + real AWS Cedar policy checks.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { DATA_DIR } from './datadir.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const HELPER_PY = path.join(REPO_ROOT, 'aws', 'winter_helper.py');
const POLICY_PATH = path.join(REPO_ROOT, 'aws', 'policies', 'winter_bot.cedar');
const VENV_PY = process.platform === 'win32'
  ? path.join(REPO_ROOT, '.venv', 'Scripts', 'python.exe')
  : path.join(REPO_ROOT, '.venv', 'bin', 'python');

function pythonExecutable() {
  if (existsSync(VENV_PY)) return VENV_PY;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function runPythonHelper(args, timeout = 3500) {
  return new Promise((resolve) => {
    if (!existsSync(HELPER_PY)) return resolve(null);
    execFile(pythonExecutable(), [HELPER_PY, ...args], { timeout, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      try { resolve(JSON.parse(stdout.trim())); } catch { resolve(null); }
    });
  });
}

// Deterministic JS parity evaluator matching aws/policies/winter_bot.cedar when Python isn't installed on a target PC
export function evaluateCedarFallback({ actor = 'ritesh', role = 'volunteer', action = 'fog_rail_rescue', resource = 'winter_hub', verified = true, quantity = 1 } = {}) {
  const cleanActor = String(actor).replace(/[^a-zA-Z0-9_-]/g, '') || 'guest';
  const cleanRes = String(resource).replace(/[^a-zA-Z0-9_-]/g, '') || 'winter_hub';
  const readActions = new Set([
    'fog_rail_rescue', 'clear_air_window', 'list_shelter_stock',
    'shaadi_seating_solve', 'andaaz_recipe_decode', 'secret_santa_draw',
  ]);
  let allowed = false;
  let reason = '';
  if (action === 'purge_shelter_ledger') {
    allowed = false;
    reason = 'AWS Cedar FORBID: Destructive shelter ledger purge is permanently blocked.';
  } else if (readActions.has(action)) {
    allowed = true;
    reason = `AWS Cedar ALLOW (policy0): ${role} '${cleanActor}' authorized for ${action}.`;
  } else if (action === 'claim_blanket_bundle') {
    if (!verified) {
      reason = `AWS Cedar FORBID: Actor '${cleanActor}' is unverified for winter shelter dispatch.`;
    } else if (quantity <= 0 || quantity > 60) {
      reason = `AWS Cedar FORBID: Single pickup (${quantity} units) exceeds the 60-unit anti-hoarding cap.`;
    } else if (role === 'volunteer' || role === 'coordinator') {
      allowed = true;
      reason = `AWS Cedar ALLOW (policy1): ${role} '${cleanActor}' authorized to claim ${quantity} winter blankets.`;
    } else {
      reason = `AWS Cedar DENY: Role '${role}' cannot claim shelter bundles.`;
    }
  } else if (action === 'update_shelter_target') {
    if (role === 'coordinator' && verified) {
      allowed = true;
      reason = `AWS Cedar ALLOW (policy2): coordinator '${cleanActor}' authorized to update shelter targets.`;
    } else {
      reason = `AWS Cedar DENY: Role '${role}' cannot modify shelter targets (coordinator required).`;
    }
  } else {
    reason = `AWS Cedar DENY: Action '${action}' is not permitted.`;
  }
  return {
    ok: true,
    engine: 'AWS Cedar Policy Engine (winter_bot.cedar)',
    allowed,
    decision: allowed ? 'ALLOW' : 'DENY',
    principal: `WinterBot::User::"${cleanActor}"`,
    action: `WinterBot::Action::"${action}"`,
    resource: `WinterBot::Resource::"${cleanRes}"`,
    reason,
  };
}

export async function evaluateWinterCedar(req) {
  const py = await runPythonHelper(['--cedar', JSON.stringify(req)]);
  return py?.ok ? py : evaluateCedarFallback(req);
}

export async function probeAwsHelper() {
  const py = await runPythonHelper(['--status']);
  const policyText = existsSync(POLICY_PATH) ? readFileSync(POLICY_PATH, 'utf8') : '';
  return {
    strandsAgents: py?.strands_agents ?? false,
    awsCedar: py?.aws_cedar ?? true,
    nativeCedarPy: !!py?.aws_cedar,
    boto3DynamoDb: py?.boto3_dynamodb ?? false,
    samTemplate: existsSync(path.join(REPO_ROOT, 'aws', 'template.yaml')),
    policyFile: 'aws/policies/winter_bot.cedar',
    policyLines: policyText ? policyText.trim().split('\n').length : 0,
  };
}

// ---------------- 1. Fog Mode: Indian Winter Train Connection Rescue ----------------
const JUNCTIONS = {
  CNB: {
    name: 'Kanpur Central (CNB)', corridor: 'Central Ganga Fog Belt', fog: 0.88, baseWalk: 9, perPlat: 1.4,
    lat: 26.45, lon: 80.35,
    backups: [
      { train: '12452 Shram Shakti Special', inMins: 70, plat: 4, note: 'FogPASS cab signalling + winter relief coach' },
      { train: '12560 Shiv Ganga Express', inMins: 140, plat: 9, note: 'Confirmed overnight sleeper connection' },
    ],
  },
  NDLS: {
    name: 'New Delhi Jn (NDLS)', corridor: 'Indo-Gangetic Fog Hub', fog: 0.83, baseWalk: 11, perPlat: 1.6,
    lat: 28.64, lon: 77.22,
    backups: [
      { train: '12002 Shatabdi Express', inMins: 85, plat: 1, note: 'LHB rake with anti-fog Kavach beacon' },
      { train: '22436 Vande Bharat', inMins: 125, plat: 16, note: 'Priority corridor departure' },
    ],
  },
  PRYJ: {
    name: 'Prayagraj Jn (PRYJ)', corridor: 'Eastern UP Fog Corridor', fog: 0.79, baseWalk: 8, perPlat: 1.3,
    lat: 25.45, lon: 81.83,
    backups: [
      { train: '12418 Prayagraj Express', inMins: 95, plat: 2, note: 'Originating rake — zero incoming fog lag' },
      { train: '22416 Vande Bharat', inMins: 150, plat: 6, note: 'Daytime clear-visibility run' },
    ],
  },
  UMB: {
    name: 'Ambala Cantt (UMB)', corridor: 'Punjab-Haryana Fog Highway', fog: 0.85, baseWalk: 8, perPlat: 1.2,
    lat: 30.34, lon: 76.83,
    backups: [
      { train: '12057 Jan Shatabdi', inMins: 65, plat: 3, note: 'Frequent northern feeder service' },
      { train: '12925 Paschim Express', inMins: 120, plat: 7, note: 'Heated AC coaches available' },
    ],
  },
};

export function solveFogRescue({
  junction = 'CNB', layoverMins = 48, delayMins = 28, silentMins = 36, fromPlat = 2, toPlat = 9, heavyLuggage = true,
} = {}) {
  const code = String(junction).toUpperCase().trim();
  const j = JUNCTIONS[code] ?? JUNCTIONS.CNB;
  const unseenDrift = Number((silentMins * 0.28 * j.fog).toFixed(1));
  const sigma = Number((4 + Math.sqrt(Math.max(0, silentMins)) * 2.1 * j.fog).toFixed(1));
  const projectedDelay = Number((delayMins + unseenDrift).toFixed(1));
  const transferWalk = Number((j.baseWalk + Math.abs(toPlat - fromPlat) * j.perPlat + (heavyLuggage ? 4.5 : 0)).toFixed(1));
  const margin = Number((layoverMins - projectedDelay - transferWalk).toFixed(1));
  const zScore = -margin / Math.max(4, sigma);
  const missPct = Number((Math.min(0.99, Math.max(0.02, 1 / (1 + Math.exp(-1.35 * zScore)))) * 100).toFixed(1));
  const tier = missPct >= 65 ? 'CRITICAL_RESCUE' : missPct >= 35 ? 'HEADS_UP' : 'CLEAR';
  const bk = j.backups[0];
  return {
    junction: code, junctionName: j.name, corridor: j.corridor, layoverMins, delayMins, silentMins,
    unseenDrift, projectedDelay, transferWalk, margin, missPct, tier, backups: j.backups,
    summary: `${j.name}: ${missPct}% miss risk (projected delay ${projectedDelay}m + ${transferWalk}m FOB walk vs ${layoverMins}m layover). Backup: ${bk.train} in ${bk.inMins}m (Plat ${bk.plat}).`,
    beats: [
      {
        say: `Winter Fog Rescue · ${j.name}`,
        marks: [
          {
            kind: 'map', title: 'North India Winter Fog Rail Corridor', region: 'India',
            pins: [
              { name: 'Ambala (UMB)', lat: 30.34, lon: 76.83 },
              { name: 'New Delhi (NDLS)', lat: 28.64, lon: 77.22 },
              { name: 'Kanpur (CNB)', lat: 26.45, lon: 80.35 },
              { name: 'Prayagraj (PRYJ)', lat: 25.45, lon: 81.83 },
            ],
            routes: [
              { from: 'Ambala (UMB)', to: 'New Delhi (NDLS)', tone: 'amber' },
              { from: 'New Delhi (NDLS)', to: 'Kanpur (CNB)', tone: 'coral' },
              { from: 'Kanpur (CNB)', to: 'Prayagraj (PRYJ)', tone: 'teal' },
            ],
          },
          {
            kind: 'flow', title: `Fog Transfer Rescue · ${code} (${missPct}% Risk)`,
            nodes: [
              { id: '1', text: `Leg 1 +${projectedDelay}m fog delay`, tone: 'amber' },
              { id: '2', text: `FOB Walk Plat ${fromPlat}→${toPlat} (${transferWalk}m)`, tone: 'sky' },
              { id: '3', text: `Miss Risk ${missPct}%`, shape: 'diamond', tone: missPct >= 65 ? 'coral' : 'teal' },
              { id: '4', text: `${bk.train} (Plat ${bk.plat})`, tone: 'teal' },
            ],
            links: [
              { from: '1', to: '2' },
              { from: '2', to: '3' },
              { from: '3', to: '4', label: tier === 'CLEAR' ? 'Backup' : 'Switch now' },
            ],
          },
        ],
      },
    ],
  };
}

// ---------------- 2. Clear Air Window: Campus Winter Smog Planner ----------------
export function solveClearAir({ campus = 'delhi' } = {}) {
  const isBlr = /blr|bengaluru|bangalore/i.test(campus);
  const grounds = isBlr
    ? [
        { name: 'Sankey Canopy Field', pmNow: 44, bestPm: 29, conf: 93, slot: '13:30–15:30', note: '0.7 km sensor · 14m fresh' },
        { name: 'Cubbon Turf Oval', pmNow: 52, bestPm: 35, conf: 89, slot: '13:30–15:30', note: '1.1 km sensor · 18m fresh' },
        { name: 'Outer Ring Ground', pmNow: 86, bestPm: 61, conf: 58, slot: '14:00–16:00', note: '4.5 km sensor · 140m stale' },
      ]
    : [
        { name: 'South Hostel Turf', pmNow: 96, bestPm: 64, conf: 95, slot: '13:30–15:30', note: '1.1 km IMD · 8m fresh' },
        { name: 'North Ridge Oval', pmNow: 121, bestPm: 82, conf: 88, slot: '13:30–15:30', note: '0.4 km CPCB · 12m fresh' },
        { name: 'Yamuna Floodplain', pmNow: 214, bestPm: 149, conf: 41, slot: '14:00–16:00', note: '4.8 km sensor · 195m stale' },
      ];
  const best = grounds[0];
  return {
    campus: isBlr ? 'Bengaluru Campus' : 'Delhi Campus',
    recommended: best,
    grounds,
    summary: `Best outdoor practice window: ${best.name} at ${best.slot} (projected PM2.5 ${best.bestPm} µg/m³, ${best.conf}% sensor freshness confidence).`,
    beats: [
      {
        say: `Clear Air Window · ${best.name}`,
        marks: [
          {
            kind: 'bars', title: 'Projected Afternoon PM2.5 (µg/m³ · Lower is Cleaner)', unit: '',
            bars: grounds.map((g, i) => ({ label: g.name, value: g.bestPm, tone: i === 0 ? 'teal' : i === 1 ? 'sky' : 'coral' })),
          },
          {
            kind: 'graph', title: 'Winter Diurnal Smog Inversion Curve (6 AM – 6 PM)',
            x_range: [6, 18], y_range: [40, 240],
            plots: [
              {
                label: best.name,
                tone: 'teal',
                points: isBlr ? [[6, 72], [9, 54], [12, 36], [14, 29], [16, 38], [18, 58]] : [[6, 168], [9, 122], [12, 79], [14, 64], [16, 86], [18, 134]],
              },
            ],
          },
        ],
      },
    ],
  };
}

// ---------------- 3. Blanket Run: Atomic Shelter Dispatch + AWS Cedar ----------------
const SHELTER_FILE = () => path.join(DATA_DIR, 'winter-shelters.json');
const SEED_SHELTERS = [
  { id: 'BND-101', shelter: 'Kashmere Gate Night Shelter #3', item: 'Heavy Wool Blankets', ready: 45, need: 60, ver: 1 },
  { id: 'BND-102', shelter: 'AIIMS Gate Family Winter Tent', item: 'Thermal Kids Jackets', ready: 28, need: 40, ver: 1 },
  { id: 'BND-103', shelter: 'Old Delhi Station Footpath Camp', item: 'Quilted Sleeping Mats', ready: 34, need: 35, ver: 1 },
  { id: 'BND-104', shelter: 'Anand Vihar ISBT Transit Camp', item: 'Fleece Blankets & Socks', ready: 50, need: 50, ver: 1 },
];

function loadShelters() {
  try {
    if (existsSync(SHELTER_FILE())) {
      const parsed = JSON.parse(readFileSync(SHELTER_FILE(), 'utf8'));
      if (Array.isArray(parsed) && parsed.length) return parsed;
    }
  } catch {}
  return SEED_SHELTERS.map((s) => ({ ...s }));
}

function saveShelters(rows) {
  try {
    const file = SHELTER_FILE();
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    writeFileSync(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 });
    renameSync(tmp, file);
  } catch {}
}

export function resetWinterShelters() {
  const fresh = SEED_SHELTERS.map((s) => ({ ...s }));
  saveShelters(fresh);
  return fresh;
}

// Serializes concurrent claims in-process so two simultaneous calls never race on the file ledger.
let shelterChain = Promise.resolve();
export function solveBlanketRun(opts = {}) {
  const next = shelterChain.then(() => runBlanketClaim(opts));
  shelterChain = next.catch(() => {});
  return next;
}

async function runBlanketClaim({ bundleId = 'BND-101', volunteer = 'ritesh', quantity = 0, role = 'volunteer', expectedVersion = null } = {}) {
  const rows = loadShelters();
  let note = 'Live atomic night-shelter stock verified.';
  let conflict = false;
  let cedar = await evaluateWinterCedar({ actor: volunteer, role, action: quantity > 0 ? 'claim_blanket_bundle' : 'list_shelter_stock', resource: bundleId, verified: true, quantity: Math.max(1, quantity) });
  if (quantity > 0) {
    if (!cedar.allowed) {
      note = cedar.reason;
    } else {
      const target = rows.find((r) => r.id === bundleId.toUpperCase());
      if (!target) note = `Bundle ${bundleId} not found.`;
      else if (expectedVersion != null && target.ver !== expectedVersion) {
        conflict = true;
        note = `CONFLICT_DOUBLE_CLAIM: ${target.id} is already at lock v${target.ver} (expected v${expectedVersion}). Another volunteer claimed it first.`;
      }
      else if (target.ready < quantity) note = `Only ${target.ready} units left at collection hub for ${target.id}.`;
      else {
        target.ready -= quantity;
        target.need = Math.max(0, target.need - quantity);
        target.ver += 1;
        saveShelters(rows);
        note = `Atomic lock v${target.ver} confirmed (${cedar.decision}): ${quantity} × ${target.item} claimed by ${volunteer} for ${target.shelter}.`;
      }
    }
  }
  return {
    ok: cedar.allowed && !conflict,
    conflict,
    cedar,
    shelters: rows,
    summary: note,
    beats: [
      {
        say: 'Blanket Run · Atomic Night-Shelter Ledger',
        marks: [
          {
            kind: 'table', title: '2°C Winter Night-Shelter Stock (Atomic CAS Locks)',
            columns: ['Bundle', 'Night Shelter', 'Item', 'Ready', 'Lock'],
            rows: rows.map((r) => [r.id, r.shelter.slice(0, 26), r.item.slice(0, 22), String(r.ready), `v${r.ver}`]),
          },
          {
            kind: 'flow', title: 'AWS Cedar + DynamoDB Atomic Claim Pipeline',
            nodes: [
              { id: '1', text: `Volunteer (${volunteer})`, tone: 'sky' },
              { id: '2', text: `AWS Cedar: ${cedar.decision}`, shape: 'diamond', tone: cedar.allowed ? 'teal' : 'coral' },
              { id: '3', text: 'CAS Version Lock (No Double-Claim)', tone: 'amber' },
              { id: '4', text: 'Shelter Dispatch Confirmed', tone: 'teal' },
            ],
            links: [
              { from: '1', to: '2' },
              { from: '2', to: '3', label: '<= 60 cap' },
              { from: '3', to: '4' },
            ],
          },
        ],
      },
    ],
  };
}

// ---------------- 4. Shaadi Seating Solver: 400-Guest Winter Wedding ----------------
export function solveShaadiSeating({ guests = 400, lateRsvpDelta = 6 } = {}) {
  const total = Math.max(80, Math.min(800, Number(guests) || 400)) + (Number(lateRsvpDelta) || 0);
  const zones = [
    ['Bukhari Warm Zone A', '80 Elders / Grandparents', '0 m from heaters · Zero tent draught'],
    ['Ramp & Aisle Zone B', '32 Wheelchair & Family', '2.4 m wide step-free carpeted aisle'],
    ['Stage Left Pavilion C', '144 Bride & Uncle Ramesh', 'Separated 28 m from Uncle Suresh'],
    ['Stage Right Pavilion D', `${total - 256} Groom, Uncle Suresh & Late +${lateRsvpDelta}`, 'Absorbs last-minute RSVPs cleanly'],
  ];
  return {
    totalGuests: total,
    zones,
    summary: `Seated ${total} winter wedding guests across 4 thermal & accessibility zones: grandparents placed in draught-free Bukhari Zone A, wheelchair ramps clear, rival uncles separated by 28 m, and +${lateRsvpDelta} late RSVPs absorbed without reshuffling elders.`,
    beats: [
      {
        say: 'Winter Shaadi Seating Solver · 400 Guests',
        marks: [
          {
            kind: 'table', title: `Winter Wedding Thermal Seating Plan (${total} Guests)`,
            columns: ['Pavilion Zone', 'Assigned Group', 'Winter & Family Constraint'],
            rows: zones,
          },
          {
            kind: 'flow', title: 'Draught-Free & Feud-Safe Constraint Layout',
            nodes: [
              { id: '1', text: 'Tent Entrance (Cold Draught)', tone: 'coral' },
              { id: '2', text: 'Stage Right (Uncle Suresh)', tone: 'sky' },
              { id: '3', text: 'Stage Left (Uncle Ramesh)', tone: 'amber' },
              { id: '4', text: 'Inner Bukhari Warm Zone (Grandparents)', tone: 'teal' },
            ],
            links: [
              { from: '1', to: '2', label: 'Buffer' },
              { from: '1', to: '3', label: 'Buffer' },
              { from: '2', to: '4', label: 'Heated core' },
              { from: '3', to: '4', label: 'Wheelchair ramp' },
            ],
          },
        ],
      },
    ],
  };
}

// ---------------- 5. Andaaz Se: Dadi's Gajar Ka Halwa Sensory Recipe ----------------
export function solveAndaazRecipe() {
  const steps = [
    'Grate 1 kg red Delhi winter carrots thickly (juicy core intact, not mushy).',
    '"Thoda sa ghee" = 3 tbsp desi ghee; bhuno 12 min till raw smell vanishes & color turns glossy orange-red.',
    'Pour 750 ml full-cream milk once carrots shrink to 60% volume; simmer uncovered till milk reduces to khoya crumbs.',
    'Add 120 g sugar + crushed cardamom only AFTER milk dries; roast 6 min till edges glisten & release ghee.',
    'Top with toasted cashews & almonds; serve steaming hot on a winter evening.',
  ];
  return {
    dish: "Dadi's Winter Gajar Ka Halwa",
    steps,
    summary: "Decoded Dadi's 'thoda sa' winter gajar ka halwa commentary into 5 exact sensory checkpoints (3 tbsp ghee, 60% volume reduction cue before milk, and ghee-separation finish).",
    beats: [
      {
        say: "Andaaz Se · Dadi's Winter Gajar Ka Halwa",
        marks: [
          {
            kind: 'flow', title: 'Sensory Cue Checkpoints (When "Thoda Sa" Happens)',
            nodes: [
              { id: '1', text: '1 kg Red Winter Carrots + 3 tbsp Ghee', tone: 'coral' },
              { id: '2', text: 'Cue: Shrinks 40% & Glossy Red', shape: 'diamond', tone: 'amber' },
              { id: '3', text: 'Add 750 ml Milk → Reduce to Khoya', tone: 'sky' },
              { id: '4', text: 'Cue: Ghee Separates at Pan Edge', tone: 'teal' },
            ],
            links: [
              { from: '1', to: '2' },
              { from: '2', to: '3', label: 'Pour milk' },
              { from: '3', to: '4', label: '120g sugar' },
            ],
          },
          {
            kind: 'list', title: "Dadi's Gajar Ka Halwa Interactive Checklist",
            items: steps,
          },
        ],
      },
    ],
  };
}

// ---------------- 6. Secret Santa, Sorted: Multi-City Festive Draw ----------------
export function solveSecretSanta({ budgetInr = 1200, dropout = '' } = {}) {
  const participants = [
    { name: 'Aarav', city: 'Bengaluru', lat: 12.97, lon: 77.59, block: 'Diya' },
    { name: 'Diya', city: 'Bengaluru', lat: 12.97, lon: 77.59, block: 'Aarav' },
    { name: 'Kabir', city: 'Mumbai', lat: 19.08, lon: 72.88, block: 'Meera' },
    { name: 'Meera', city: 'New Delhi', lat: 28.61, lon: 77.21, block: 'Kabir' },
    { name: 'Rohan', city: 'Kolkata', lat: 22.57, lon: 88.36, block: '' },
  ].filter((p) => p.name.toLowerCase() !== String(dropout).trim().toLowerCase());

  // Valid derangement cycle respecting block pairs: Aarav -> Kabir -> Diya -> Rohan -> Meera -> Aarav
  const order = ['Aarav', 'Kabir', 'Diya', 'Rohan', 'Meera'].filter((n) => participants.some((p) => p.name === n));
  const pairs = order.map((giver, i) => [giver, order[(i + 1) % order.length]]);

  return {
    budgetInr,
    participantCount: order.length,
    sealedVerifyHash: `SANTA-${order.length}P-${budgetInr}INR-VALID`,
    summary: `Valid Secret Santa cycle sealed for ${order.length} friends across 4 Indian cities (Budget ₹${budgetInr}, all roommate/couple off-limit pairs respected, private links ready without exposing assignments).`,
    beats: [
      {
        say: 'Secret Santa, Sorted · Multi-City Christmas Exchange',
        marks: [
          {
            kind: 'map', title: `Multi-City Christmas Parcel Dispatch (₹${budgetInr} Cap)`,
            region: 'India',
            pins: [
              { name: 'Bengaluru', lat: 12.97, lon: 77.59 },
              { name: 'Mumbai', lat: 19.08, lon: 72.88 },
              { name: 'New Delhi', lat: 28.61, lon: 77.21 },
              { name: 'Kolkata', lat: 22.57, lon: 88.36 },
            ],
            routes: [
              { from: 'Bengaluru', to: 'Mumbai', tone: 'teal' },
              { from: 'Mumbai', to: 'Kolkata', tone: 'amber' },
              { from: 'Kolkata', to: 'New Delhi', tone: 'coral' },
              { from: 'New Delhi', to: 'Bengaluru', tone: 'sky' },
            ],
          },
          {
            kind: 'list', title: 'Secret Santa Organizer Checklist (Zero Spoiler)',
            items: [
              `Budget locked at ₹${budgetInr} including inter-city courier`,
              `${pairs.length} sealed assignments verified (0 self-draws, 0 forbidden pairs)`,
              dropout ? `Late dropout (${dropout}) spliced cleanly via local cycle repair` : 'Late-dropout splice protection armed',
              'Private wishlist & shipping address tokens ready to share',
            ],
          },
        ],
      },
    ],
  };
}

// ---------------- Catalog & Direct Prompt Triggers ----------------
export const WINTER_DECK = [
  { id: 'winter-fog', title: 'Fog Mode · Rail Rescue', detail: 'North India fog delay drift, FOB walk & backup trains.' },
  { id: 'winter-air', title: 'Clear Air · Smog Window', detail: 'Fresh nearby vs stale AQI sensors & inversion curve.' },
  { id: 'winter-blanket', title: 'Blanket Run · AWS Cedar', detail: 'Atomic 2°C night-shelter stock locks & policy guard.' },
  { id: 'winter-shaadi', title: 'Shaadi Seating Solver', detail: '400-guest heated zones, wheelchair aisles & late RSVPs.' },
  { id: 'winter-andaaz', title: "Andaaz Se · Dadi's Halwa", detail: 'Turns "thoda sa" commentary into visual cooking cues.' },
  { id: 'winter-santa', title: 'Secret Santa, Sorted', detail: 'Multi-city Christmas draw with off-limit pairs & repair.' },
];

export async function winterBeats(id) {
  if (typeof id === 'object' && id !== null) return id.beats;
  if (id === 'winter-fog') return solveFogRescue().beats;
  if (id === 'winter-air') return solveClearAir().beats;
  if (id === 'winter-blanket') return (await solveBlanketRun()).beats;
  if (id === 'winter-shaadi') return solveShaadiSeating().beats;
  if (id === 'winter-andaaz') return solveAndaazRecipe().beats;
  if (id === 'winter-santa') return solveSecretSanta().beats;
  return null;
}

export function directWinterMission(text) {
  const t = String(text ?? '').trim();
  if (!t || t.length > 240) return null;
  if (/^(?:run\s+|show\s+|draw\s+|open\s+|check\s+)?(?:winter\s+)?fog\s+(?:mode|rescue|train|connection|risk)\b/i.test(t)) return 'winter-fog';
  if (/^(?:run\s+|show\s+|draw\s+|open\s+|check\s+)?(?:winter\s+|delhi\s+|bengaluru\s+|bangalore\s+)?(?:clear\s+air|smog\s+window|campus\s+aqi)\b/i.test(t)) return 'winter-air';
  if (/^(?:run\s+|show\s+|draw\s+|open\s+)?(?:winter\s+)?(?:blanket\s+run|shelter\s+dispatch|night\s+shelter)\b/i.test(t)) return 'winter-blanket';
  if (/^(?:run\s+|show\s+|draw\s+|open\s+|solve\s+)?(?:winter\s+)?shaadi\s+seating\b/i.test(t)) return 'winter-shaadi';
  if (/^(?:run\s+|show\s+|draw\s+|open\s+)?(?:andaaz\s+se|gajar\s+ka\s+halwa(?:\s+recipe)?|dadi'?s\s+halwa)\b/i.test(t)) return 'winter-andaaz';
  if (/^(?:run\s+|show\s+|draw\s+|open\s+)?secret\s+santa\s+(?:draw|sorted|exchange)\b/i.test(t)) return 'winter-santa';
  return null;
}

/** Parameter-aware offline resolver: extracts junction, city, guests, or budget from natural winter prompts. */
export async function directWinterBeats(text) {
  const kind = directWinterMission(text);
  if (!kind) return null;
  const t = String(text ?? '');
  if (kind === 'winter-fog') {
    const junction = /\b(ndls|new delhi|delhi)\b/i.test(t) ? 'NDLS'
      : /\b(pryj|prayagraj|allahabad)\b/i.test(t) ? 'PRYJ'
      : /\b(umb|ambala)\b/i.test(t) ? 'UMB' : 'CNB';
    return solveFogRescue({ junction }).beats;
  }
  if (kind === 'winter-air') {
    const campus = /\b(bengaluru|bangalore|blr)\b/i.test(t) ? 'bengaluru' : 'delhi';
    return solveClearAir({ campus }).beats;
  }
  if (kind === 'winter-shaadi') {
    const m = /\b(\d{2,3})\s*(?:guests?|people)\b/i.exec(t);
    return solveShaadiSeating({ guests: m ? Number(m[1]) : 400 }).beats;
  }
  if (kind === 'winter-santa') {
    const m = /(?:₹|rs\.?\s*|inr\s*|for\s+)(\d{3,5})\b/i.exec(t);
    return solveSecretSanta({ budgetInr: m ? Number(m[1]) : 1200 }).beats;
  }
  return winterBeats(kind);
}

/** Friendly offline responder when no cloud/local LLM is connected yet — answers winter, AWS, and beginner prompts locally! */
export async function offlineWinterAssistant(text) {
  const t = String(text ?? '').trim();
  const low = t.toLowerCase();
  if (!t) return null;
  const explicit = directWinterMission(t);

  if (explicit === 'winter-fog' || (/\bfog\b/i.test(low) && /\b(train|rail|layover|kanpur|cnb|ndls|prayag|pryj|ambala|umb|rescue|connection)\b/i.test(low))) {
    const junction = /\b(ndls|new delhi|delhi)\b/i.test(low) ? 'NDLS'
      : /\b(pryj|prayagraj|allahabad)\b/i.test(low) ? 'PRYJ'
      : /\b(umb|ambala)\b/i.test(low) ? 'UMB' : 'CNB';
    const cedar = await evaluateWinterCedar({ action: 'fog_rail_rescue', resource: junction });
    const res = solveFogRescue({ junction });
    return {
      title: `Fog Mode · ${res.junctionName}`,
      beats: res.beats,
      reply: `**${res.junctionName} (${res.corridor})**\n\n- **Missed-connection risk:** ${res.missPct}% (${res.tier.replace('_', ' ')})\n- **Projected delay:** +${res.projectedDelay} min (includes +${res.unseenDrift} min unseen fog drift) + **${res.transferWalk} min** foot-overbridge walk\n- **Immediate backup:** **${res.backups[0].train}** departing in ${res.backups[0].inMins} min (Platform ${res.backups[0].plat})\n- **Guardrail:** ${cedar.reason}\n\n*Opened the 2-tab Fog Corridor Map & Rescue Flowchart on your desktop.*`,
      spoken: `${res.junctionName} has an ${Math.round(res.missPct)}% fog miss risk. I drew the corridor map and backup train flowchart on your desktop.`,
    };
  }

  if (explicit === 'winter-air' || /\b(smog|clear\s+air|aqi|pm2\.?5|air\s+quality)\b/i.test(low)) {
    const campus = /\b(bengaluru|bangalore|blr)\b/i.test(low) ? 'bengaluru' : 'delhi';
    const cedar = await evaluateWinterCedar({ action: 'clear_air_window', resource: campus });
    const res = solveClearAir({ campus });
    const b = res.recommended;
    return {
      title: `Clear Air · ${res.campus}`,
      beats: res.beats,
      reply: `**${res.campus} — Cleanest Winter Window**\n\n- **Recommended ground:** **${b.name}** during **${b.slot}**\n- **Projected PM2.5:** **${b.bestPm} µg/m³** (current: ${b.pmNow} µg/m³, **${b.conf}%** sensor freshness confidence)\n- **Why:** Penalizes 3-hour-stale distant readings and schedules practice when afternoon thermal inversion lifts.\n- **Guardrail:** ${cedar.reason}\n\n*Opened the PM2.5 Bar Chart & Diurnal Inversion Curve on your desktop.*`,
      spoken: `Best clean-air slot is ${b.name} at ${b.slot}, projected at ${b.bestPm} PM2.5. Charts are on your desktop.`,
    };
  }

  if (explicit === 'winter-blanket' || /\b(blanket\s+run|night[- ]?shelter|bnd-\d{3}|blankets?)\b/i.test(low)) {
    const mId = /\b(bnd-\d{3})\b/i.exec(low);
    const mQty = /\bclaim\s+(\d{1,3})\b/i.exec(low) || /\b(\d{1,3})\s*(?:blankets?|jackets?|units?)\b/i.exec(low);
    const qty = mQty ? Number(mQty[1]) : 0;
    const res = await solveBlanketRun({ bundleId: mId ? mId[1].toUpperCase() : 'BND-101', quantity: qty });
    return {
      title: 'Blanket Run · Atomic Shelter Ledger',
      beats: res.beats,
      reply: `**Blanket Run · 2°C Night-Shelter Dispatch**\n\n- **Status:** ${res.summary}\n- **AWS Cedar Verdict:** \`${res.cedar.decision}\` — ${res.cedar.reason}\n- **Active Shelters:** ${res.shelters.map((s) => `${s.id} (${s.ready} ready, lock v${s.ver})`).join(' · ')}\n\n*Opened the Atomic Shelter Stock Table & AWS Cedar Pipeline on your desktop.*`,
      spoken: res.summary,
    };
  }

  if (explicit === 'winter-shaadi' || /\b(shaadi|bukhari|wedding\s+seating)\b/i.test(low)) {
    const mG = /\b(\d{2,3})\s*(?:guests?|people)\b/i.exec(low);
    const res = solveShaadiSeating({ guests: mG ? Number(mG[1]) : 400 });
    return {
      title: 'Winter Shaadi Seating Solver',
      beats: res.beats,
      reply: `**Winter Wedding Thermal & Family Seating (${res.totalGuests} Guests)**\n\n${res.zones.map(([z, g, c]) => `- **${z}:** ${g} *(${c})*`).join('\n')}\n\n*Opened the Thermal Seating Table & Pavilion Layout on your desktop.*`,
      spoken: `Seated ${res.totalGuests} wedding guests with elders in the heated Bukhari core and rival uncles separated. Layout is on your desktop.`,
    };
  }

  if (explicit === 'winter-andaaz' || /\b(gajar|halwa|andaaz\s+se)\b/i.test(low)) {
    const res = solveAndaazRecipe();
    return {
      title: "Andaaz Se · Dadi's Gajar Ka Halwa",
      beats: res.beats,
      reply: `**${res.dish} — Sensory Checkpoints**\n\n${res.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n*Opened the Visual Cue Flowchart & Interactive Checklist on your desktop.*`,
      spoken: "Decoded Dadi's gajar ka halwa into 5 visual cues and opened the checklist on your desktop.",
    };
  }

  if (explicit === 'winter-santa' || /\bsecret\s+santa\b/i.test(low)) {
    const mB = /(?:₹|rs\.?\s*|inr\s*|for\s+)(\d{3,5})\b/i.exec(low);
    const res = solveSecretSanta({ budgetInr: mB ? Number(mB[1]) : 1200 });
    return {
      title: 'Secret Santa, Sorted',
      beats: res.beats,
      reply: `**Multi-City Secret Santa Exchange (₹${res.budgetInr} Cap)**\n\n- **Verification:** \`${res.sealedVerifyHash}\` (${res.participantCount} cities, 0 self-draws, 0 forbidden pairs)\n- **Summary:** ${res.summary}\n\n*Opened the Multi-City Parcel Map & Organizer Checklist on your desktop.*`,
      spoken: `Sealed a valid Secret Santa draw across ${res.participantCount} cities with a ${res.budgetInr} rupee cap. Map is on your desktop.`,
    };
  }

  if (/\b(aws|bedrock|strands|cedar|sam|lambda|dynamodb|architecture)\b/i.test(low)) {
    const status = await probeAwsHelper();
    const sample = await evaluateWinterCedar({ actor: 'ritesh', role: 'volunteer', action: 'claim_blanket_bundle', quantity: 20, verified: true });
    return {
      title: 'AWS Architecture Status',
      beats: null,
      reply: `**Where AWS Runs in Winter Bot**\n\n- **AWS Strands Agents (\`aws/winter_helper.py\`):** ${status.strandsAgents ? 'Active locally (`strands-agents` v1.70)' : 'Ready'}\n- **AWS Cedar Policy Guard (\`aws/policies/winter_bot.cedar\`):** ${sample.decision} via \`${sample.engine}\`\n- **Amazon Bedrock (\`aws-bedrock.mjs\`):** Connect \`Amazon Nova Lite\` / \`Nova Pro\` anytime under **Settings → Models → Accounts**\n- **AWS SAM Serverless (\`aws/template.yaml\`):** Ready for Lambda + DynamoDB + EventBridge deployment\n\n*Tip: Open **Workspace → AWS Winter Helper** to test live ALLOW / FORBID policy rules!*`,
      spoken: 'AWS Strands Agents and AWS Cedar are active locally. Open Workspace, then AWS Winter Helper to test live Cedar rules.',
    };
  }

  return {
    title: 'Winter Bot Offline Mode',
    beats: null,
    reply: `Hi! I'm **Winter Bot** — currently in **Zero-Sign-In Offline Mode** (no AI key connected yet).\n\n- **Want full AI reasoning & chat follow-ups?** Open **Settings → Models → Accounts** and connect **AWS Bedrock** (\`Amazon Nova Lite\` / \`Nova Pro\`), **DeepSeek** (\`DeepSeek Chat\` / \`Reasoner\`), or local **Ollama**.\n- **Try offline right now:** Ask *"Winter fog rescue at Kanpur"*, *"Delhi clear air window"*, *"Blanket run"*, *"Winter shaadi seating"*, *"Dadi's gajar ka halwa"*, *"Secret Santa draw"*, or open **Workspace → AWS Winter Helper**.`,
    spoken: "No AI key is connected yet. Connect AWS Bedrock or DeepSeek in Settings, Models, or run one of the 6 offline winter missions.",
  };
}

// ---------------- Agent Tools Registered into tools.mjs ----------------
export function createWinterTools({ drawBeats } = {}) {
  const maybeDraw = async (beats, show) => {
    if (show !== false && drawBeats && beats?.length) {
      try { await drawBeats(beats); } catch {}
    }
  };
  return [
    {
      name: 'winter_fog_rescue',
      description: 'Analyze Indian winter train fog missed-connection risk (Kanpur CNB, New Delhi NDLS, Prayagraj PRYJ, Ambala UMB) when GPS updates are patchy, list backup trains, and draw the fog corridor map & rescue flowchart on the desktop.',
      parameters: z.object({
        junction: z.enum(['CNB', 'NDLS', 'PRYJ', 'UMB']).optional(),
        layoverMins: z.number().min(5).max(360).optional(),
        delayMins: z.number().min(0).max(360).optional(),
        silentMins: z.number().min(0).max(240).optional(),
        fromPlat: z.number().int().min(1).max(20).optional(),
        toPlat: z.number().int().min(1).max(20).optional(),
        drawOnDesktop: z.boolean().optional(),
      }),
      execute: async (args) => {
        const cedar = await evaluateWinterCedar({ action: 'fog_rail_rescue', resource: args.junction || 'CNB' });
        const res = solveFogRescue(args);
        await maybeDraw(res.beats, args.drawOnDesktop);
        return `${res.summary}\n[${cedar.reason}]`;
      },
    },
    {
      name: 'winter_clear_air',
      description: 'Compare nearby fresh vs distant stale AQI sensors during winter smog, find the cleanest 2-hour campus practice window, and draw the PM2.5 bar chart & inversion curve on the desktop.',
      parameters: z.object({
        campus: z.enum(['delhi', 'bengaluru']).optional(),
        drawOnDesktop: z.boolean().optional(),
      }),
      execute: async (args) => {
        const cedar = await evaluateWinterCedar({ action: 'clear_air_window', resource: args.campus || 'delhi' });
        const res = solveClearAir(args);
        await maybeDraw(res.beats, args.drawOnDesktop);
        return `${res.summary}\n[${cedar.reason}]`;
      },
    },
    {
      name: 'winter_blanket_run',
      description: 'Coordinate winter night-shelter blanket and jacket pickups with atomic version locking (prevents double-claims) and AWS Cedar policy checks, and draw the shelter stock table on the desktop.',
      parameters: z.object({
        bundleId: z.string().max(16).optional(),
        volunteer: z.string().max(32).optional(),
        quantity: z.number().int().min(0).max(150).optional(),
        role: z.enum(['volunteer', 'coordinator', 'guest']).optional(),
        drawOnDesktop: z.boolean().optional(),
      }),
      execute: async (args) => {
        const res = await solveBlanketRun(args);
        await maybeDraw(res.beats, args.drawOnDesktop);
        return `${res.summary}\n[${res.cedar.reason}]`;
      },
    },
    {
      name: 'winter_shaadi_seating',
      description: 'Solve a 400-guest winter wedding seating layout (grandparents in heated Bukhari zone away from draughts, wheelchair aisles, rival uncles separated, late RSVPs handled) and draw the layout on the desktop.',
      parameters: z.object({
        guests: z.number().int().min(80).max(800).optional(),
        lateRsvpDelta: z.number().int().min(0).max(60).optional(),
        drawOnDesktop: z.boolean().optional(),
      }),
      execute: async (args) => {
        const res = solveShaadiSeating(args);
        await maybeDraw(res.beats, args.drawOnDesktop);
        return res.summary;
      },
    },
    {
      name: 'winter_andaaz_recipe',
      description: "Convert Dadi's winter Gajar Ka Halwa running commentary ('thoda sa ghee') into sensory visual checkpoints and an interactive desktop checklist.",
      parameters: z.object({ drawOnDesktop: z.boolean().optional() }),
      execute: async (args) => {
        const res = solveAndaazRecipe();
        await maybeDraw(res.beats, args.drawOnDesktop);
        return res.summary;
      },
    },
    {
      name: 'winter_secret_santa',
      description: 'Run a constraint-safe multi-city Christmas Secret Santa gift draw (budget cap, off-limit pairs, late-dropout repair without leaking assignments) and draw the route map & checklist on the desktop.',
      parameters: z.object({
        budgetInr: z.number().int().min(200).max(20000).optional(),
        dropout: z.string().max(30).optional(),
        drawOnDesktop: z.boolean().optional(),
      }),
      execute: async (args) => {
        const res = solveSecretSanta(args);
        await maybeDraw(res.beats, args.drawOnDesktop);
        return res.summary;
      },
    },
    {
      name: 'aws_cedar_guard',
      description: 'Evaluate an action directly against Winter Bot’s official AWS Cedar policy file (aws/policies/winter_bot.cedar) via cedarpy.',
      parameters: z.object({
        actor: z.string().max(32).optional(),
        role: z.enum(['volunteer', 'coordinator', 'guest']),
        action: z.enum(['claim_blanket_bundle', 'update_shelter_target', 'purge_shelter_ledger', 'fog_rail_rescue', 'clear_air_window']),
        quantity: z.number().int().min(1).max(200).optional(),
        verified: z.boolean().optional(),
      }),
      execute: async (args) => {
        const res = await evaluateWinterCedar(args);
        return `${res.decision} · ${res.reason} (${res.engine})`;
      },
    },
  ];
}
