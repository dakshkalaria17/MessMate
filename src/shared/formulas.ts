import type { DailySummary, MealMetrics, MealType, PollRecord } from './types.ts';

export const HOSTEL_BASELINE_STUDENTS = 500;
export const SAFETY_BUFFER_PERCENT = 10;
export const FOOD_SAVED_KG_PER_SKIP = 0.35;
export const COST_SAVED_INR_PER_SKIP = 80;
export const CO2_AVOIDED_KG_PER_KG_FOOD = 2.5;

export const MEAL_ORDER: MealType[] = ['BREAKFAST', 'LUNCH', 'DINNER'];

export const MEAL_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  DINNER: 'Dinner',
};

export const MEAL_WINDOWS: Record<MealType, string> = {
  BREAKFAST: '7:30 AM – 9:30 AM',
  LUNCH: '12:30 PM – 2:30 PM',
  DINNER: '7:30 PM – 9:30 PM',
};

export const MEAL_CUTOFFS: Record<
  MealType,
  { hour: number; minute: number; label: string }
> = {
  BREAKFAST: { hour: 7, minute: 0, label: '7:00 AM' },
  LUNCH: { hour: 10, minute: 30, label: '10:30 AM' },
  DINNER: { hour: 17, minute: 30, label: '5:30 PM' },
};

export function isMealVotingClosed(
  date: string,
  meal: MealType,
  nowMs = Date.now(),
  tzOffsetMinutes?: number
): { closed: boolean; cutoffLabel: string; message: string } {
  const cutoff = MEAL_CUTOFFS[meal];
  const offset =
    typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)
      ? Math.max(-840, Math.min(840, Math.round(tzOffsetMinutes)))
      : new Date(nowMs).getTimezoneOffset();

  const localWallClock = new Date(nowMs - offset * 60_000);
  const localYear = localWallClock.getUTCFullYear();
  const localMonth = String(localWallClock.getUTCMonth() + 1).padStart(2, '0');
  const localDay = String(localWallClock.getUTCDate()).padStart(2, '0');
  const localToday = `${localYear}-${localMonth}-${localDay}`;
  const localMinutes = localWallClock.getUTCHours() * 60 + localWallClock.getUTCMinutes();
  const cutoffMinutes = cutoff.hour * 60 + cutoff.minute;

  const isPastDate = date < localToday;
  const isTodayAfterCutoff = date === localToday && localMinutes >= cutoffMinutes;
  const closed = isPastDate || isTodayAfterCutoff;

  return {
    closed,
    cutoffLabel: cutoff.label,
    message: `Voting closed at ${cutoff.label} — Kitchen prep started`,
  };
}

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeRollNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function buildPollDocId(date: string, meal: MealType, rollNumber: string): string {
  return `${date}_${meal}_${normalizeRollNumber(rollNumber)}`;
}

export function isValidDateString(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date);
}

export function isValidRollNumber(roll: string): boolean {
  return /^[A-Z0-9-]{3,20}$/.test(roll);
}

export function computeMealMetrics(
  meal: MealType,
  records: PollRecord[],
  totalStudents = HOSTEL_BASELINE_STUDENTS
): MealMetrics {
  let eating = 0;
  let skipping = 0;
  let demoCount = 0;
  let liveCount = 0;

  for (const r of records) {
    if (r.meal !== meal) continue;
    if (r.status === 'EATING') eating += 1;
    else skipping += 1;
    if (r.isDemo) demoCount += 1;
    else liveCount += 1;
  }

  const responded = eating + skipping;
  const noResponse = Math.max(0, totalStudents - responded);
  const recommendedCookingQty = eating > 0 ? Math.ceil((eating * 110) / 100) : 0;
  const safetyBuffer = Math.max(0, recommendedCookingQty - eating);
  const estimatedFoodSavedKg = Number((skipping * FOOD_SAVED_KG_PER_SKIP).toFixed(2));
  const estimatedCostSavedInr = Math.round(skipping * COST_SAVED_INR_PER_SKIP);
  const estimatedCo2AvoidedKg = Number(
    (estimatedFoodSavedKg * CO2_AVOIDED_KG_PER_KG_FOOD).toFixed(2)
  );

  return {
    meal,
    totalStudents,
    eating,
    skipping,
    noResponse,
    safetyBuffer,
    recommendedCookingQty,
    estimatedFoodSavedKg,
    estimatedCostSavedInr,
    estimatedCo2AvoidedKg,
    demoCount,
    liveCount,
  };
}

export function computeDailySummary(
  date: string,
  records: PollRecord[],
  totalStudents = HOSTEL_BASELINE_STUDENTS
): DailySummary {
  const dateRecords = records.filter((r) => r.date === date);
  const breakfast = computeMealMetrics('BREAKFAST', dateRecords, totalStudents);
  const lunch = computeMealMetrics('LUNCH', dateRecords, totalStudents);
  const dinner = computeMealMetrics('DINNER', dateRecords, totalStudents);

  const meals: Record<MealType, MealMetrics> = {
    BREAKFAST: breakfast,
    LUNCH: lunch,
    DINNER: dinner,
  };

  const totalEating = breakfast.eating + lunch.eating + dinner.eating;
  const totalSkipping = breakfast.skipping + lunch.skipping + dinner.skipping;
  const demoResponses = breakfast.demoCount + lunch.demoCount + dinner.demoCount;
  const liveResponses = breakfast.liveCount + lunch.liveCount + dinner.liveCount;

  const totalFoodSavedKg = Number((totalSkipping * FOOD_SAVED_KG_PER_SKIP).toFixed(2));
  const totalCo2AvoidedKg = Number((totalFoodSavedKg * CO2_AVOIDED_KG_PER_KG_FOOD).toFixed(2));

  return {
    date,
    totalStudents,
    meals,
    totals: {
      totalResponses: totalEating + totalSkipping,
      totalEating,
      totalSkipping,
      estimatedFoodSavedKg: totalFoodSavedKg,
      estimatedCostSavedInr: Math.round(totalSkipping * COST_SAVED_INR_PER_SKIP),
      estimatedCo2AvoidedKg: totalCo2AvoidedKg,
      demoResponses,
      liveResponses,
      hasDemoData: demoResponses > 0,
    },
    updatedAt: new Date().toISOString(),
  };
}
