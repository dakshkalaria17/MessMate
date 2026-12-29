import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AnonymizedSkipReason,
  DailySummary,
  LeavePreset,
  MealType,
  PollRecord,
  PollStatus,
  StudentLeave,
  SurplusItem,
  SurplusStatus,
} from '../shared/types.ts';
import {
  buildPollDocId,
  computeDailySummary,
  enumerateMealSlots,
  getTodayDateString,
  HOSTEL_BASELINE_STUDENTS,
  MEAL_ORDER,
  normalizeRollNumber,
} from '../shared/formulas.ts';

interface StoredPinHash {
  salt: string;
  hash: string;
  createdAt: string;
}

interface PersistedState {
  polls: Record<string, PollRecord>;
  surplus: Record<string, SurplusItem>;
  leaves: Record<string, StudentLeave>;
  adminPinHash: StoredPinHash | null;
  startupSeeded?: boolean;
  surplusSampleVersion?: number;
  demoBypassCutoff?: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'messmate-store.json');
const CURRENT_SURPLUS_SAMPLE_VERSION = 2;

type Listener = (event: {
  type: 'polls_updated' | 'surplus_updated' | 'settings_updated';
  date?: string;
}) => void;

const listeners = new Set<Listener>();

function createInitialState(): PersistedState {
  return {
    polls: {},
    surplus: {},
    leaves: {},
    adminPinHash: null,
    startupSeeded: false,
    surplusSampleVersion: 0,
    demoBypassCutoff: false,
  };
}

const STARTUP_SKIP_REASONS: Array<{ meal: MealType; reason: string }> = [
  { meal: 'BREAKFAST', reason: 'Exam tomorrow' },
  { meal: 'BREAKFAST', reason: 'Overslept after late night study' },
  { meal: 'BREAKFAST', reason: 'Late lab class' },
  { meal: 'LUNCH', reason: 'Food was too oily last time' },
  { meal: 'LUNCH', reason: 'Eating outside with friends' },
  { meal: 'LUNCH', reason: 'Brinjal sabzi is too repetitive' },
  { meal: 'DINNER', reason: 'Going home for the weekend' },
  { meal: 'DINNER', reason: 'Evening sports practice clashes with mess timing' },
];

function populateDefaultSurplusSamples(target: PersistedState): number {
  const now = Date.now();
  let added = 0;

  const pendingId = 'surplus_sample_dinner_pulao';
  if (!target.surplus[pendingId]) {
    const pendingCreated = new Date(now - 10 * 60_000).toISOString();
    const pendingDeadline = new Date(now + 24 * 60 * 60 * 1000).toISOString();
    target.surplus[pendingId] = {
      id: pendingId,
      itemName: 'Dinner – Veg Pulao & Dal',
      servingsLabel: '15 servings',
      quantityKg: 5.5,
      deadlineIso: pendingDeadline,
      pickupDisplayTime: '10:00 PM',
      pickupLocation: 'Hostel Mess',
      status: 'AVAILABLE',
      notes: 'Freshly prepared, unserved vegetarian trays ready for immediate NGO or shelter pickup.',
      claimedBy: '',
      isDemo: true,
      createdAt: pendingCreated,
      updatedAt: pendingCreated,
    };
    added += 1;
  }

  const collectedId = 'surplus_sample_lunch_rajma';
  if (!target.surplus[collectedId]) {
    const collectedCreated = new Date(now - 3 * 60 * 60 * 1000).toISOString();
    const collectedDeadline = new Date(now - 2 * 60 * 60 * 1000).toISOString();
    target.surplus[collectedId] = {
      id: collectedId,
      itemName: 'Lunch – Rajma Chawal & Roti',
      servingsLabel: '20 servings',
      quantityKg: 7.0,
      deadlineIso: collectedDeadline,
      pickupDisplayTime: 'Collected at 3:15 PM',
      pickupLocation: 'Hostel Mess',
      status: 'COLLECTED',
      notes: 'Collected on schedule in insulated containers for local community distribution.',
      claimedBy: 'Robin Hood Army',
      isDemo: true,
      createdAt: collectedCreated,
      updatedAt: collectedCreated,
    };
    added += 1;
  }

  return added;
}

function populateStartupSampleData(target: PersistedState): boolean {
  const date = getTodayDateString();
  const now = Date.now();
  let modified = false;

  // Pre-populate 45 realistic student votes across Breakfast, Lunch, and Dinner on initial empty/unseeded startup
  const hasAnyDemoPolls = Object.values(target.polls).some((p) => p.isDemo);
  if (Object.keys(target.polls).length === 0 || !hasAnyDemoPolls) {
    const plan: Record<MealType, { eating: number; skipping: number }> = {
      BREAKFAST: { eating: 10, skipping: 5 },
      LUNCH: { eating: 9, skipping: 6 },
      DINNER: { eating: 11, skipping: 4 },
    };

    const reasonQueues: Record<MealType, string[]> = {
      BREAKFAST: STARTUP_SKIP_REASONS.filter((r) => r.meal === 'BREAKFAST').map((r) => r.reason),
      LUNCH: STARTUP_SKIP_REASONS.filter((r) => r.meal === 'LUNCH').map((r) => r.reason),
      DINNER: STARTUP_SKIP_REASONS.filter((r) => r.meal === 'DINNER').map((r) => r.reason),
    };

    let idxOffset = 0;
    for (const meal of MEAL_ORDER) {
      const { eating, skipping } = plan[meal];
      const total = eating + skipping;
      const reasons = reasonQueues[meal];

      for (let i = 1; i <= total; i++) {
        const rollNumber = `SAMPLE${String(i).padStart(3, '0')}`;
        const docId = buildPollDocId(date, meal, rollNumber);
        if (target.polls[docId]) {
          idxOffset += 1;
          continue;
        }
        const isEating = i <= eating;
        const skipIndex = i - eating - 1;
        const reason = !isEating && skipIndex < reasons.length ? reasons[skipIndex] : '';

        target.polls[docId] = {
          id: docId,
          rollNumber,
          date,
          meal,
          status: isEating ? 'EATING' : 'SKIPPING',
          reason,
          isDemo: true,
          createdAt: new Date(now - (45 - idxOffset) * 90_000).toISOString(),
        };
        idxOffset += 1;
      }
    }
    modified = true;
  }

  // Pre-populate 2 realistic Surplus Food entries when surplus board is empty
  if (Object.keys(target.surplus).length === 0) {
    if (populateDefaultSurplusSamples(target) > 0) {
      modified = true;
    }
  }

  target.startupSeeded = true;
  target.surplusSampleVersion = CURRENT_SURPLUS_SAMPLE_VERSION;
  return modified;
}

function writeStateToDisk(target: PersistedState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(target, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('Failed to persist MessMate store:', err);
  }
}

function loadState(): PersistedState {
  let loaded: PersistedState = createInitialState();
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      loaded = {
        polls: parsed.polls && typeof parsed.polls === 'object' ? parsed.polls : {},
        surplus: parsed.surplus && typeof parsed.surplus === 'object' ? parsed.surplus : {},
        leaves: parsed.leaves && typeof parsed.leaves === 'object' ? parsed.leaves : {},
        adminPinHash: parsed.adminPinHash ?? null,
        startupSeeded: parsed.startupSeeded === true,
        surplusSampleVersion:
          typeof parsed.surplusSampleVersion === 'number' ? parsed.surplusSampleVersion : 0,
        demoBypassCutoff: parsed.demoBypassCutoff === true,
      };
    }
  } catch (err) {
    console.error('Failed to load local MessMate store, starting fresh:', err);
  }

  let shouldPersist = false;
  if (!loaded.startupSeeded) {
    if (populateStartupSampleData(loaded)) {
      shouldPersist = true;
    }
  }

  if ((loaded.surplusSampleVersion ?? 0) < CURRENT_SURPLUS_SAMPLE_VERSION) {
    if (loaded.surplus['surplus_sample_pulao_dal']) {
      delete loaded.surplus['surplus_sample_pulao_dal'];
    }
    populateDefaultSurplusSamples(loaded);
    loaded.surplusSampleVersion = CURRENT_SURPLUS_SAMPLE_VERSION;
    shouldPersist = true;
  }

  if (shouldPersist) {
    writeStateToDisk(loaded);
  }

  return loaded;
}

const state: PersistedState = loadState();

function persistState(): void {
  writeStateToDisk(state);
}

function notify(event: {
  type: 'polls_updated' | 'surplus_updated' | 'settings_updated';
  date?: string;
}): void {
  for (const fn of listeners) {
    try {
      fn(event);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}

export function getDemoBypassCutoff(): boolean {
  return state.demoBypassCutoff === true;
}

export function setDemoBypassCutoff(enabled: boolean): boolean {
  state.demoBypassCutoff = enabled;
  persistState();
  notify({ type: 'settings_updated' });
  return state.demoBypassCutoff;
}

export function subscribeStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getStoredAdminPinHash(): StoredPinHash | null {
  return state.adminPinHash;
}

export function setStoredAdminPinHash(salt: string, hash: string): boolean {
  if (state.adminPinHash !== null) {
    return false;
  }
  state.adminPinHash = {
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  persistState();
  return true;
}

export function createPollRecord(input: {
  rollNumber: string;
  date: string;
  meal: MealType;
  status: PollStatus;
  reason: string;
}): { ok: true; record: PollRecord } | { ok: false; existing: PollRecord } {
  const docId = buildPollDocId(input.date, input.meal, input.rollNumber);
  const existing = state.polls[docId];
  if (existing && !existing.isDemo) {
    return { ok: false, existing };
  }

  const record: PollRecord = {
    id: docId,
    rollNumber: input.rollNumber,
    date: input.date,
    meal: input.meal,
    status: input.status,
    reason: input.reason,
    isDemo: false,
    createdAt: new Date().toISOString(),
  };

  state.polls[docId] = record;
  persistState();
  notify({ type: 'polls_updated', date: input.date });
  return { ok: true, record };
}

export function getDailySummary(date: string): DailySummary {
  return computeDailySummary(date, Object.values(state.polls), HOSTEL_BASELINE_STUDENTS);
}

/**
 * Returns strictly anonymized skip reasons — roll numbers and deterministic IDs
 * are stripped before returning or sending to Gemini.
 */
export function getAnonymizedSkipReasons(
  date: string,
  meal?: MealType | 'ALL'
): AnonymizedSkipReason[] {
  const results: AnonymizedSkipReason[] = [];
  for (const record of Object.values(state.polls)) {
    if (record.date !== date) continue;
    if (record.status !== 'SKIPPING') continue;
    if (meal && meal !== 'ALL' && record.meal !== meal) continue;
    const trimmed = record.reason.trim();
    if (!trimmed) continue;
    results.push({
      meal: record.meal,
      reason: trimmed,
      isDemo: record.isDemo,
      createdAt: record.createdAt,
    });
  }
  results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return results;
}

const DEMO_SKIP_REASONS: Record<MealType, string[]> = {
  BREAKFAST: [
    '8 AM lab class started early, no time for breakfast',
    'Upma is too dry and oily every Tuesday',
    'Overslept after late night exam prep',
    'Poha was undercooked last week',
    'Had an early project review meeting at 8:15 AM',
    'Prefer lighter fruit or eggs instead of heavy oily snacks',
    'No morning lecture today so sleeping in',
    'Queue at tea counter moves too slow before 8:30 AM class',
  ],
  LUNCH: [
    'Brinjal curry is too oily and repetitive',
    'Mid-semester exam at 2 PM, eating quick snack at canteen',
    'Rotis are usually cold and chewy by 1:30 PM',
    'Lab viva runs from 12:30 to 2:15 PM, clashes with lunch window',
    'Dal was overly watery and lacked seasoning',
    'Going off-campus with project group for lunch',
    'Too much oil in the vegetable sabzi lately',
    'Back-to-back lectures until 2:30 PM without break',
  ],
  DINNER: [
    'Weekend outing with friends off campus',
    'Karela and lauuki combo is unpopular in our block',
    'Evening sports practice runs until 8:45 PM',
    'Ordered food outside because paneer gravy was too salty',
    'Studying at library for tomorrow morning quiz',
    'Rice was clumpy and overcooked yesterday',
    'Club rehearsal overlaps with dinner serving time',
    'Same dry potato sabzi repeated three times this week',
  ],
};

/**
 * Seeds a realistic 500-student baseline demo dataset for a given date across all 3 meals,
 * plus sample demo surplus items if none exist yet. Preserves any live (non-demo) student submissions.
 */
export function seedDemoData(date = getTodayDateString()): {
  seededPolls: number;
  seededSurplus: number;
} {
  // Remove previous demo records for this date so re-seeding is clean and deterministic
  for (const [id, rec] of Object.entries(state.polls)) {
    if (rec.date === date && rec.isDemo) {
      delete state.polls[id];
    }
  }

  // Realistic campus attendance patterns for a 500-student hostel:
  // Breakfast: ~310 eating, ~135 skipping, ~55 no response (445 total responses)
  // Lunch: ~340 eating, ~120 skipping, ~40 no response (460 total responses)
  // Dinner: ~325 eating, ~110 skipping, ~65 no response (435 total responses)
  const mealDistribution: Record<MealType, { eating: number; skipping: number }> = {
    BREAKFAST: { eating: 310, skipping: 135 },
    LUNCH: { eating: 340, skipping: 120 },
    DINNER: { eating: 325, skipping: 110 },
  };

  let seededPolls = 0;
  const now = Date.now();

  for (const meal of MEAL_ORDER) {
    const { eating, skipping } = mealDistribution[meal];
    const reasons = DEMO_SKIP_REASONS[meal];
    const totalToSeed = eating + skipping;

    for (let i = 1; i <= totalToSeed; i++) {
      const rollNumber = `DEMO${String(i).padStart(3, '0')}`;
      const docId = buildPollDocId(date, meal, rollNumber);
      // Do not overwrite live user submissions
      if (state.polls[docId] && !state.polls[docId].isDemo) {
        continue;
      }

      const isEating = i <= eating;
      const reason = isEating
        ? ''
        : i % 3 === 0
          ? '' // Some skippers leave reason blank
          : reasons[(i + meal.length) % reasons.length];

      state.polls[docId] = {
        id: docId,
        rollNumber,
        date,
        meal,
        status: isEating ? 'EATING' : 'SKIPPING',
        reason,
        isDemo: true,
        createdAt: new Date(now - (totalToSeed - i) * 45_000).toISOString(),
      };
      seededPolls += 1;
    }
  }

  // Seed the 2 standard demo surplus listings if none currently exist
  let seededSurplus = 0;
  const hasAnySurplus = Object.keys(state.surplus).length > 0;
  if (!hasAnySurplus) {
    seededSurplus = populateDefaultSurplusSamples(state);
  }

  persistState();
  notify({ type: 'polls_updated', date });
  if (seededSurplus > 0) {
    notify({ type: 'surplus_updated' });
  }

  return { seededPolls, seededSurplus };
}

export function clearDemoData(date?: string, includeLive = false): {
  removedPolls: number;
  removedSurplus: number;
} {
  let removedPolls = 0;
  for (const [id, rec] of Object.entries(state.polls)) {
    const matchesDate = !date || rec.date === date;
    const matchesScope = includeLive || rec.isDemo;
    if (matchesDate && matchesScope) {
      delete state.polls[id];
      removedPolls += 1;
    }
  }

  let removedSurplus = 0;
  for (const [id, item] of Object.entries(state.surplus)) {
    if (includeLive || item.isDemo) {
      delete state.surplus[id];
      removedSurplus += 1;
    }
  }

  persistState();
  notify({ type: 'polls_updated', date });
  if (removedSurplus > 0) {
    notify({ type: 'surplus_updated' });
  }
  return { removedPolls, removedSurplus };
}

export function listSurplusItems(): SurplusItem[] {
  const now = Date.now();
  let autoUpdated = false;
  const items = Object.values(state.surplus).map((item) => {
    const deadlineMs = Date.parse(item.deadlineIso);
    if (
      !item.isDemo &&
      item.status === 'AVAILABLE' &&
      !Number.isNaN(deadlineMs) &&
      deadlineMs < now
    ) {
      item.status = 'EXPIRED';
      item.updatedAt = new Date().toISOString();
      autoUpdated = true;
    }
    return item;
  });

  if (autoUpdated) {
    persistState();
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items;
}

export function createSurplusItem(input: {
  itemName: string;
  quantityKg: number;
  deadlineIso: string;
  pickupLocation: string;
  notes: string;
}): SurplusItem {
  const id = `surplus_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const ts = new Date().toISOString();
  const item: SurplusItem = {
    id,
    itemName: input.itemName,
    quantityKg: input.quantityKg,
    deadlineIso: input.deadlineIso,
    pickupLocation: input.pickupLocation,
    status: 'AVAILABLE',
    notes: input.notes,
    claimedBy: '',
    isDemo: false,
    createdAt: ts,
    updatedAt: ts,
  };
  state.surplus[id] = item;
  persistState();
  notify({ type: 'surplus_updated' });
  return item;
}

export function updateSurplusItemStatus(
  id: string,
  status: SurplusStatus,
  claimedBy?: string
): SurplusItem | null {
  const existing = state.surplus[id];
  if (!existing) return null;
  const prevStatus = existing.status;
  existing.status = status;
  if (typeof claimedBy === 'string') {
    existing.claimedBy = claimedBy.trim().slice(0, 80);
  }
  if (status === 'COLLECTED' && prevStatus !== 'COLLECTED') {
    const formattedTime = new Date().toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
    existing.pickupDisplayTime = `Collected at ${formattedTime}`;
  } else if (status !== 'COLLECTED' && prevStatus === 'COLLECTED') {
    if (existing.id === 'surplus_sample_dinner_pulao') {
      existing.pickupDisplayTime = '10:00 PM';
    } else if (existing.pickupDisplayTime?.startsWith('Collected')) {
      existing.pickupDisplayTime = undefined;
    }
  }
  existing.updatedAt = new Date().toISOString();
  persistState();
  notify({ type: 'surplus_updated' });
  return existing;
}

export function deleteSurplusItem(id: string): boolean {
  if (!state.surplus[id]) return false;
  delete state.surplus[id];
  persistState();
  notify({ type: 'surplus_updated' });
  return true;
}

export function listStudentLeaves(rollNumber: string): StudentLeave[] {
  const normalized = normalizeRollNumber(rollNumber);
  return Object.values(state.leaves)
    .filter((l) => l.rollNumber === normalized)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createStudentLeave(input: {
  rollNumber: string;
  preset: LeavePreset;
  startDate: string;
  startMeal: MealType;
  endDate: string;
  endMeal: MealType;
}): { ok: true; leave: StudentLeave } | { ok: false; error: string } {
  const rollNumber = normalizeRollNumber(input.rollNumber);
  const range = enumerateMealSlots(
    input.startDate,
    input.startMeal,
    input.endDate,
    input.endMeal
  );

  if (!range.valid || range.slots.length === 0) {
    return {
      ok: false,
      error: range.error ?? 'Select at least one meal for your Going Home leave.',
    };
  }

  // Replace any prior active leave for the same student so leave status stays unambiguous
  for (const [existingLeaveId, existingLeave] of Object.entries(state.leaves)) {
    if (existingLeave.rollNumber === rollNumber) {
      delete state.leaves[existingLeaveId];
      for (const [pollId, pollRec] of Object.entries(state.polls)) {
        if (pollRec.leaveId === existingLeaveId) {
          delete state.polls[pollId];
        }
      }
    }
  }

  const ts = new Date().toISOString();
  const leaveId = `leave_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const leave: StudentLeave = {
    id: leaveId,
    rollNumber,
    preset: input.preset,
    startDate: input.startDate,
    startMeal: input.startMeal,
    endDate: input.endDate,
    endMeal: input.endMeal,
    totalMeals: range.slots.length,
    mealSlots: range.slots,
    createdAt: ts,
  };

  state.leaves[leaveId] = leave;

  for (const slot of range.slots) {
    const docId = buildPollDocId(slot.date, slot.meal, rollNumber);
    state.polls[docId] = {
      id: docId,
      rollNumber,
      date: slot.date,
      meal: slot.meal,
      status: 'SKIPPING',
      reason: 'Going Home (On Leave)',
      isDemo: false,
      isLeave: true,
      leaveId,
      createdAt: ts,
    };
  }

  persistState();
  notify({ type: 'polls_updated', date: input.startDate });
  return { ok: true, leave };
}

export function cancelStudentLeave(
  leaveId: string,
  rollNumber?: string
): { ok: true; removedMeals: number; leave: StudentLeave } | { ok: false; error: string } {
  const existing = state.leaves[leaveId];
  if (!existing) {
    return { ok: false, error: 'Active leave record not found.' };
  }

  if (rollNumber && normalizeRollNumber(rollNumber) !== existing.rollNumber) {
    return { ok: false, error: 'Roll Number does not match this leave record.' };
  }

  delete state.leaves[leaveId];

  let removedMeals = 0;
  for (const [pollId, pollRec] of Object.entries(state.polls)) {
    if (pollRec.leaveId === leaveId) {
      delete state.polls[pollId];
      removedMeals += 1;
    }
  }

  persistState();
  notify({ type: 'polls_updated', date: existing.startDate });
  return { ok: true, removedMeals, leave: existing };
}
