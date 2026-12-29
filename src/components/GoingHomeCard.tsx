import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Home,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  ApiError,
  cancelGoingHomeLeave,
  createGoingHomeLeave,
  fetchStudentLeaves,
} from '../lib/api.ts';
import type { DailySummary, LeavePreset, MealType, StudentLeave } from '../shared/types.ts';
import {
  addDaysToDateString,
  enumerateMealSlots,
  FOOD_SAVED_KG_PER_SKIP,
  formatLeaveEndpoint,
  getTodayDateString,
  getWeekendPresetRange,
  isValidRollNumber,
  MEAL_LABELS,
  MEAL_ORDER,
  normalizeRollNumber,
} from '../shared/formulas.ts';

interface GoingHomeCardProps {
  rollNumber: string;
  onRollNumberChange: (roll: string) => void;
  selectedDate: string;
  onSummaryUpdated: (summary: DailySummary) => void;
  onActiveLeaveChange?: (leave: StudentLeave | null) => void;
}

const LAST_LEAVE_ROLL_KEY = 'messmate_last_leave_roll_v1';

export function GoingHomeCard({
  rollNumber,
  onRollNumberChange,
  selectedDate,
  onSummaryUpdated,
  onActiveLeaveChange,
}: GoingHomeCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [preset, setPreset] = useState<LeavePreset>('THIS_WEEKEND');

  const initialWeekend = useMemo(() => getWeekendPresetRange('THIS_WEEKEND'), []);
  const [startDate, setStartDate] = useState(initialWeekend.startDate);
  const [startMeal, setStartMeal] = useState<MealType>(initialWeekend.startMeal);
  const [endDate, setEndDate] = useState(initialWeekend.endDate);
  const [endMeal, setEndMeal] = useState<MealType>(initialWeekend.endMeal);

  const [activeLeave, setActiveLeave] = useState<StudentLeave | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const normalizedRoll = useMemo(() => normalizeRollNumber(rollNumber), [rollNumber]);

  const syncLeaveForRoll = useCallback(
    async (targetRoll: string) => {
      if (!isValidRollNumber(targetRoll)) {
        return;
      }
      try {
        const res = await fetchStudentLeaves(targetRoll);
        const latest = res.leaves[0] ?? null;
        setActiveLeave(latest);
        onActiveLeaveChange?.(latest);
      } catch {
        // Silently ignore background leave check failures
      }
    },
    [onActiveLeaveChange]
  );

  // Restore active leave banner on mount if student previously activated Going Home on this device
  useEffect(() => {
    try {
      const savedRoll = localStorage.getItem(LAST_LEAVE_ROLL_KEY);
      if (savedRoll && isValidRollNumber(savedRoll)) {
        void syncLeaveForRoll(savedRoll);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [syncLeaveForRoll]);

  // Also check server when a valid Roll Number is typed into the form
  useEffect(() => {
    if (!isValidRollNumber(normalizedRoll)) return;
    const timer = window.setTimeout(() => {
      void syncLeaveForRoll(normalizedRoll);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [normalizedRoll, syncLeaveForRoll]);

  function applyPreset(nextPreset: LeavePreset) {
    setPreset(nextPreset);
    setError(null);
    if (nextPreset === 'THIS_WEEKEND' || nextPreset === 'LONG_WEEKEND') {
      const range = getWeekendPresetRange(nextPreset);
      setStartDate(range.startDate);
      setStartMeal(range.startMeal);
      setEndDate(range.endDate);
      setEndMeal(range.endMeal);
    } else {
      const today = selectedDate || getTodayDateString();
      setStartDate(today);
      setStartMeal('LUNCH');
      setEndDate(addDaysToDateString(today, 2));
      setEndMeal('DINNER');
    }
  }

  const preview = useMemo(
    () => enumerateMealSlots(startDate, startMeal, endDate, endMeal),
    [startDate, startMeal, endDate, endMeal]
  );

  const totalPreviewMeals = preview.valid ? preview.slots.length : 0;
  const estFoodSavedKg = (totalPreviewMeals * FOOD_SAVED_KG_PER_SKIP).toFixed(2);

  async function handleConfirmLeave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!isValidRollNumber(normalizedRoll)) {
      setError('Enter your Roll Number (e.g. 24CS042) to mark meals On Leave.');
      return;
    }

    if (!preview.valid || totalPreviewMeals === 0) {
      setError(preview.error ?? 'Select a valid leave range covering at least 1 meal.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createGoingHomeLeave({
        rollNumber: normalizedRoll,
        preset,
        startDate,
        startMeal,
        endDate,
        endMeal,
        summaryDate: selectedDate,
      });

      setActiveLeave(res.leave);
      onActiveLeaveChange?.(res.leave);
      onSummaryUpdated(res.summary);
      setExpanded(false);
      setNotice(
        `Confirmed! ${res.leave.totalMeals} meal${
          res.leave.totalMeals === 1 ? '' : 's'
        } marked Skipping (On Leave) and deducted from the kitchen cook target.`
      );
      try {
        localStorage.setItem(LAST_LEAVE_ROLL_KEY, res.leave.rollNumber);
      } catch {
        // Ignore storage errors
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not save your Going Home leave. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelLeave() {
    if (!activeLeave) return;
    setCanceling(true);
    setError(null);
    setNotice(null);
    try {
      const res = await cancelGoingHomeLeave(
        activeLeave.id,
        activeLeave.rollNumber,
        selectedDate
      );
      setActiveLeave(null);
      onActiveLeaveChange?.(null);
      onSummaryUpdated(res.summary);
      setNotice(
        `Welcome back! Canceled leave and cleared ${res.removedMeals} On Leave meal skip${
          res.removedMeals === 1 ? '' : 's'
        }.`
      );
      try {
        localStorage.removeItem(LAST_LEAVE_ROLL_KEY);
      } catch {
        // Ignore storage errors
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to cancel leave right now. Please try again.');
      }
    } finally {
      setCanceling(false);
    }
  }

  return (
    <section className="space-y-3">
      {/* Active Leave Status Banner */}
      {activeLeave && (
        <div
          role="status"
          className="bg-[#FFFBEB] border border-[#FCD34D] border-l-4 border-l-[#D97706] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <Home className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-[#78350F]">
                On Leave:{' '}
                <span>
                  {formatLeaveEndpoint(activeLeave.startDate, activeLeave.startMeal)} →{' '}
                  {formatLeaveEndpoint(activeLeave.endDate, activeLeave.endMeal)}
                </span>
              </p>
              <p className="text-xs text-[#92400E] mt-0.5">
                Roll <span className="font-mono font-semibold">{activeLeave.rollNumber}</span> ·{' '}
                <span className="font-mono tabular-nums font-semibold">
                  {activeLeave.totalMeals}
                </span>{' '}
                meal{activeLeave.totalMeals === 1 ? '' : 's'} marked{' '}
                <span className="font-semibold">Skipping (On Leave)</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={canceling}
            onClick={() => void handleCancelLeave()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-white hover:bg-[#FEF3C7] border border-[#D97706] text-[#92400E] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            {canceling ? 'Canceling...' : "Cancel Leave / I'm Back"}
          </button>
        </div>
      )}

      {/* Confirmation or Cancel feedback */}
      {notice && !expanded && (
        <div className="p-3.5 rounded-lg bg-[#F4FAF6] border border-[#9AD8B4] text-xs text-[#143D2B] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#257550]" />
          <span>{notice}</span>
        </div>
      )}

      {/* Collapsible Going Home / Bulk-Skip Card */}
      <div className="bg-white border border-[#DCE8E1] rounded-xl overflow-hidden">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded((prev) => !prev);
            setError(null);
          }}
          className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F7FAF8] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#ECF7F0] border border-[#C8EAD5] flex items-center justify-center shrink-0">
              <CalendarRange className="w-4 h-4 text-[#143D2B]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-[#0B261A]">
                  Going Home / Bulk-Skip
                </h2>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#ECF7F0] text-[#143D2B] border border-[#C8EAD5] whitespace-nowrap">
                  Weekend & Holiday Mode
                </span>
              </div>
              <p className="text-xs text-[#597466] mt-0.5">
                Skip multiple meals in one tap when leaving campus for the weekend or holidays.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#143D2B] shrink-0 whitespace-nowrap">
            {expanded ? 'Close' : 'Plan Leave'}
            {expanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {expanded && (
          <form
            onSubmit={handleConfirmLeave}
            className="px-5 sm:px-6 pb-6 pt-4 border-t border-[#E8F1EC] space-y-5 bg-[#FAFDFB]"
          >
            {/* Roll Number + 1-Tap Presets */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-4">
                <label
                  htmlFor="leave-roll-number"
                  className="block text-xs font-medium text-[#102A1E] mb-1.5"
                >
                  Roll Number
                </label>
                <input
                  id="leave-roll-number"
                  type="text"
                  value={rollNumber}
                  onChange={(e) => onRollNumberChange(e.target.value.toUpperCase())}
                  placeholder="e.g. 24CS042"
                  maxLength={20}
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#C6DAD0] bg-white text-[#102A1E] font-mono text-sm uppercase placeholder:normal-case placeholder:font-sans placeholder:text-[#7D988A] focus:border-[#143D2B]"
                />
              </div>

              <div className="lg:col-span-8">
                <span className="block text-xs font-medium text-[#102A1E] mb-1.5">
                  1-Tap Leave Presets
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset('THIS_WEEKEND')}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      preset === 'THIS_WEEKEND'
                        ? 'bg-[#143D2B] border-[#143D2B] text-white'
                        : 'bg-white border-[#DCE8E1] text-[#102A1E] hover:border-[#257550]'
                    }`}
                  >
                    <span className="block text-xs font-semibold whitespace-nowrap">
                      This Weekend
                    </span>
                    <span
                      className={`block text-[11px] mt-0.5 ${
                        preset === 'THIS_WEEKEND' ? 'text-[#C8EAD5]' : 'text-[#597466]'
                      }`}
                    >
                      Fri Dinner → Sun Dinner
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => applyPreset('LONG_WEEKEND')}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      preset === 'LONG_WEEKEND'
                        ? 'bg-[#143D2B] border-[#143D2B] text-white'
                        : 'bg-white border-[#DCE8E1] text-[#102A1E] hover:border-[#257550]'
                    }`}
                  >
                    <span className="block text-xs font-semibold whitespace-nowrap">
                      Long Weekend
                    </span>
                    <span
                      className={`block text-[11px] mt-0.5 ${
                        preset === 'LONG_WEEKEND' ? 'text-[#C8EAD5]' : 'text-[#597466]'
                      }`}
                    >
                      Fri Dinner → Mon Breakfast
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => applyPreset('CUSTOM')}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      preset === 'CUSTOM'
                        ? 'bg-[#143D2B] border-[#143D2B] text-white'
                        : 'bg-white border-[#DCE8E1] text-[#102A1E] hover:border-[#257550]'
                    }`}
                  >
                    <span className="block text-xs font-semibold whitespace-nowrap">
                      Custom Range
                    </span>
                    <span
                      className={`block text-[11px] mt-0.5 ${
                        preset === 'CUSTOM' ? 'text-[#C8EAD5]' : 'text-[#597466]'
                      }`}
                    >
                      Pick start & end meals
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Custom Range Pickers (always editable when Custom is chosen, and editable to customize any preset) */}
            {preset === 'CUSTOM' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div>
                  <label
                    htmlFor="leave-start-date"
                    className="block text-xs font-medium text-[#102A1E] mb-1"
                  >
                    Start Date
                  </label>
                  <input
                    id="leave-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] bg-white font-mono text-xs text-[#102A1E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="leave-start-meal"
                    className="block text-xs font-medium text-[#102A1E] mb-1"
                  >
                    Start Meal
                  </label>
                  <select
                    id="leave-start-meal"
                    value={startMeal}
                    onChange={(e) => setStartMeal(e.target.value as MealType)}
                    className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] bg-white text-xs text-[#102A1E]"
                  >
                    {MEAL_ORDER.map((m) => (
                      <option key={m} value={m}>
                        {MEAL_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="leave-end-date"
                    className="block text-xs font-medium text-[#102A1E] mb-1"
                  >
                    End Date
                  </label>
                  <input
                    id="leave-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] bg-white font-mono text-xs text-[#102A1E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="leave-end-meal"
                    className="block text-xs font-medium text-[#102A1E] mb-1"
                  >
                    End Meal
                  </label>
                  <select
                    id="leave-end-meal"
                    value={endMeal}
                    onChange={(e) => setEndMeal(e.target.value as MealType)}
                    className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] bg-white text-xs text-[#102A1E]"
                  >
                    {MEAL_ORDER.map((m) => (
                      <option key={m} value={m}>
                        {MEAL_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Live Preview Strip */}
            <div
              className={`rounded-lg px-4 py-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                preview.valid
                  ? 'bg-[#ECF7F0] border-[#C8EAD5]'
                  : 'bg-[#FEF2F2] border-[#FECACA]'
              }`}
            >
              {preview.valid ? (
                <>
                  <div>
                    <p className="text-sm font-semibold text-[#143D2B]">
                      <span className="font-mono tabular-nums">{totalPreviewMeals}</span>{' '}
                      {totalPreviewMeals === 1 ? 'meal' : 'meals'} will be marked On Leave
                    </p>
                    <p className="text-xs text-[#3C5A4B] mt-0.5">
                      {formatLeaveEndpoint(startDate, startMeal)} →{' '}
                      {formatLeaveEndpoint(endDate, endMeal)} · Saves ~{estFoodSavedKg} kg food
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !preview.valid || totalPreviewMeals === 0}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <Home className="w-3.5 h-3.5 shrink-0" />
                    {submitting
                      ? 'Saving Leave...'
                      : `Confirm Bulk-Skip (${totalPreviewMeals} ${
                          totalPreviewMeals === 1 ? 'Meal' : 'Meals'
                        })`}
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#991B1B]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{preview.error}</span>
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
              >
                {error}
              </div>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
