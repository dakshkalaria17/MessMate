import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Utensils, XCircle, Shield, Clock } from 'lucide-react';
import {
  ApiError,
  fetchPollSettings,
  submitStudentPoll,
  updatePollSettings,
  useLiveEvents,
} from '../lib/api.ts';
import type { DailySummary, MealType, PollReceipt, PollStatus, StudentLeave } from '../shared/types.ts';
import {
  buildPollDocId,
  isMealVotingClosed,
  isValidRollNumber,
  MEAL_CUTOFFS,
  MEAL_LABELS,
  MEAL_ORDER,
  normalizeRollNumber,
} from '../shared/formulas.ts';
import { GoingHomeCard } from '../components/GoingHomeCard.tsx';

interface StudentPollPageProps {
  date: string;
  onDateChange: (date: string) => void;
  summary: DailySummary | null;
  onSubmitted: (freshSummary: DailySummary) => void;
}

const LEGACY_LOCAL_RECEIPTS_KEY = 'messmate_submitted_receipts_v1';

const QUICK_SKIP_REASONS = [
  'Exam or lab schedule clash',
  'Menu item is too oily or repetitive',
  'Eating off-campus with friends',
  'Not feeling well / light meal only',
];

export function StudentPollPage({
  date,
  onDateChange,
  summary,
  onSubmitted,
}: StudentPollPageProps) {
  const [rollNumber, setRollNumber] = useState('');
  const [meal, setMeal] = useState<MealType>('LUNCH');
  const [status, setStatus] = useState<PollStatus>('EATING');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PollReceipt | null>(null);
  const [duplicateReceipt, setDuplicateReceipt] = useState<PollReceipt | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [demoBypassCutoff, setDemoBypassCutoff] = useState<boolean>(false);
  const [togglingBypass, setTogglingBypass] = useState<boolean>(false);
  const [activeLeave, setActiveLeave] = useState<StudentLeave | null>(null);

  // Clean up any stale device-local cache from earlier sessions so server is the single source of truth
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_LOCAL_RECEIPTS_KEY);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Keep cutoff checks synced with local clock every 30 seconds
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const res = await fetchPollSettings();
      setDemoBypassCutoff(res.demoBypassCutoff);
    } catch {
      // Keep default strict cutoff mode if settings fetch fails
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useLiveEvents((evt) => {
    if (evt.type === 'settings_updated') {
      void loadSettings();
    }
  });

  const normalizedRoll = useMemo(() => normalizeRollNumber(rollNumber), [rollNumber]);
  const deterministicId = useMemo(
    () => (normalizedRoll ? buildPollDocId(date, meal, normalizedRoll) : `${date}_${meal}_ROLL`),
    [date, meal, normalizedRoll]
  );

  const selectedCutoff = useMemo(
    () => isMealVotingClosed(date, meal, nowMs),
    [date, meal, nowMs]
  );
  const isSelectedMealLocked = selectedCutoff.closed && !demoBypassCutoff;

  useEffect(() => {
    setError(null);
    setDuplicateReceipt(null);
  }, [rollNumber, date, meal, status, demoBypassCutoff]);

  async function handleToggleDemoBypass() {
    setTogglingBypass(true);
    setError(null);
    try {
      const next = !demoBypassCutoff;
      const res = await updatePollSettings(next);
      setDemoBypassCutoff(res.demoBypassCutoff);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update Demo Mode cutoff setting.'
      );
    } finally {
      setTogglingBypass(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDuplicateReceipt(null);

    if (isSelectedMealLocked) {
      setError(selectedCutoff.message);
      return;
    }

    if (!isValidRollNumber(normalizedRoll)) {
      setError('Enter a valid Roll Number (3–20 letters, numbers, or hyphens, e.g., 24CS042).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitStudentPoll({
        rollNumber: normalizedRoll,
        date,
        meal,
        status,
        reason: reason.trim(),
      });
      setReceipt(res.receipt);
      setRollNumber('');
      setReason('');
      onSubmitted(res.summary);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.status === 409 && err.existingReceipt) {
          setDuplicateReceipt(err.existingReceipt);
        }
      } else {
        setError('Could not record your response. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#257550]">Zero-Login Student Check-In</p>
          <h1 className="mt-1 text-3xl font-bold text-[#0B261A]">Student Meal Poll</h1>
          <p className="mt-2 text-sm text-[#4B6658] max-w-xl">
            Let the hostel kitchen know whether you are eating or skipping before cooking begins.
            One response per Roll Number per meal.
          </p>
        </div>
        <p className="text-xs font-mono text-[#597466]">
          Deterministic ID: <span className="text-[#143D2B] font-medium">{deterministicId}</span>
        </p>
      </div>

      {/* Going Home / Weekend & Holiday Bulk-Skip Card */}
      <GoingHomeCard
        rollNumber={rollNumber}
        onRollNumberChange={setRollNumber}
        selectedDate={date}
        onSummaryUpdated={onSubmitted}
        onActiveLeaveChange={setActiveLeave}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Poll Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-[#DCE8E1] rounded-xl p-6 sm:p-8 space-y-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="roll-number" className="block text-sm font-medium text-[#102A1E] mb-1.5">
                Roll Number
              </label>
              <input
                id="roll-number"
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value.toUpperCase())}
                placeholder="e.g. 24CS042"
                maxLength={20}
                required
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#C6DAD0] bg-white text-[#102A1E] font-mono text-sm uppercase placeholder:normal-case placeholder:font-sans placeholder:text-[#7D988A] focus:border-[#143D2B]"
              />
            </div>

            <div>
              <label htmlFor="poll-date" className="block text-sm font-medium text-[#102A1E] mb-1.5">
                Date
              </label>
              <input
                id="poll-date"
                type="date"
                value={date}
                onChange={(e) => onDateChange(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#C6DAD0] bg-white text-[#102A1E] font-mono text-sm focus:border-[#143D2B]"
              />
            </div>
          </div>

          {/* Meal Selector with clear voting cutoff times */}
          <div>
            <span className="block text-sm font-medium text-[#102A1E] mb-2">Select Meal</span>
            <div className="grid grid-cols-3 gap-2.5">
              {MEAL_ORDER.map((m) => {
                const active = meal === m;
                const cutoffInfo = isMealVotingClosed(date, m, nowMs);
                const mealLocked = cutoffInfo.closed && !demoBypassCutoff;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMeal(m)}
                    className={`px-3 py-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#143D2B] border-[#143D2B] text-white'
                        : 'bg-[#F7FAF8] border-[#DCE8E1] text-[#102A1E] hover:border-[#257550]'
                    }`}
                  >
                    <span className="block text-sm font-semibold whitespace-nowrap">
                      {MEAL_LABELS[m]}
                    </span>
                    <span
                      className={`block text-[11px] mt-0.5 ${
                        active ? 'text-[#C8EAD5]' : 'text-[#597466]'
                      }`}
                    >
                      Vote before {MEAL_CUTOFFS[m].label}
                    </span>
                    {mealLocked && (
                      <span
                        className={`block text-[10px] font-medium mt-0.5 ${
                          active ? 'text-[#FDE68A]' : 'text-[#B91C1C]'
                        }`}
                      >
                        Closed
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cutoff closed notice or Demo Mode bypass indicator */}
          {isSelectedMealLocked ? (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B] flex items-start gap-2.5"
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
              <div>
                <p className="font-semibold">{selectedCutoff.message}</p>
                <p className="text-xs text-[#7F1D1D] mt-0.5">
                  Select an upcoming meal or future date to submit your headcount.
                </p>
              </div>
            </div>
          ) : selectedCutoff.closed && demoBypassCutoff ? (
            <div
              role="status"
              className="p-3 rounded-lg bg-[#ECF7F0] border border-[#C8EAD5] text-xs text-[#143D2B] flex items-center gap-2"
            >
              <Clock className="w-3.5 h-3.5 shrink-0 text-[#257550]" />
              <span>
                Demo Mode active — cutoff bypassed (normally closes at {selectedCutoff.cutoffLabel}).
              </span>
            </div>
          ) : null}

          {activeLeave &&
            activeLeave.rollNumber === normalizedRoll &&
            activeLeave.mealSlots.some((s) => s.date === date && s.meal === meal) && (
              <div
                role="status"
                className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FCD34D] text-xs text-[#92400E]"
              >
                You are currently marked <strong>Skipping (On Leave)</strong> for {MEAL_LABELS[meal]}{' '}
                on {date}. Click <strong>Cancel Leave / I&apos;m Back</strong> above to undo it.
              </div>
            )}

          {/* Eating / Skipping Toggle */}
          <div>
            <span className="block text-sm font-medium text-[#102A1E] mb-2">
              Your Attendance Status
            </span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isSelectedMealLocked}
                onClick={() => setStatus('EATING')}
                className={`p-4 rounded-xl border-2 text-left transition-colors flex items-center gap-3 ${
                  isSelectedMealLocked
                    ? 'bg-[#F3F6F4] border-[#DCE8E1] text-[#7D988A] opacity-60 cursor-not-allowed'
                    : status === 'EATING'
                      ? 'bg-[#ECF7F0] border-[#143D2B] text-[#0B261A] cursor-pointer'
                      : 'bg-white border-[#DCE8E1] text-[#4B6658] hover:border-[#9AD8B4] cursor-pointer'
                }`}
              >
                <Utensils
                  className={`w-5 h-5 shrink-0 ${
                    isSelectedMealLocked
                      ? 'text-[#9BB5A7]'
                      : status === 'EATING'
                        ? 'text-[#143D2B]'
                        : 'text-[#7D988A]'
                  }`}
                />
                <div>
                  <span className="block text-sm font-bold">EATING</span>
                  <span className="block text-xs text-[#4B6658]">Count me in for this meal</span>
                </div>
              </button>

              <button
                type="button"
                disabled={isSelectedMealLocked}
                onClick={() => setStatus('SKIPPING')}
                className={`p-4 rounded-xl border-2 text-left transition-colors flex items-center gap-3 ${
                  isSelectedMealLocked
                    ? 'bg-[#F3F6F4] border-[#DCE8E1] text-[#7D988A] opacity-60 cursor-not-allowed'
                    : status === 'SKIPPING'
                      ? 'bg-[#FFFBEB] border-[#D97706] text-[#78350F] cursor-pointer'
                      : 'bg-white border-[#DCE8E1] text-[#4B6658] hover:border-[#FCD34D] cursor-pointer'
                }`}
              >
                <XCircle
                  className={`w-5 h-5 shrink-0 ${
                    isSelectedMealLocked
                      ? 'text-[#9BB5A7]'
                      : status === 'SKIPPING'
                        ? 'text-[#D97706]'
                        : 'text-[#7D988A]'
                  }`}
                />
                <div>
                  <span className="block text-sm font-bold">SKIPPING</span>
                  <span className="block text-xs text-[#6B5744]">Opt out & help save food</span>
                </div>
              </button>
            </div>
          </div>

          {/* Optional 1-line reason */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="poll-reason" className="text-sm font-medium text-[#102A1E]">
                Optional 1-Line Reason {status === 'SKIPPING' ? '(Helps improve the menu)' : '(Optional)'}
              </label>
              <span className="text-xs font-mono tabular-nums text-[#597466]">
                {reason.length}/160
              </span>
            </div>
            <input
              id="poll-reason"
              type="text"
              value={reason}
              disabled={isSelectedMealLocked}
              onChange={(e) => setReason(e.target.value)}
              maxLength={160}
              placeholder={
                status === 'SKIPPING'
                  ? 'e.g. Exam at 2 PM, too oily, eating off-campus...'
                  : 'Optional note for kitchen staff...'
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#C6DAD0] bg-white disabled:bg-[#F3F6F4] disabled:text-[#7D988A] text-[#102A1E] text-sm placeholder:text-[#7D988A] focus:border-[#143D2B]"
            />

            {status === 'SKIPPING' && !isSelectedMealLocked && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {QUICK_SKIP_REASONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setReason(suggestion)}
                    className="px-2.5 py-1.5 rounded-md bg-[#F4FAF6] hover:bg-[#E5F5EB] border border-[#DCE8E1] text-xs text-[#2E4A3C] transition-colors cursor-pointer"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || isSelectedMealLocked}
            className="w-full py-3 px-5 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {submitting
              ? 'Recording Response...'
              : isSelectedMealLocked
                ? `Voting Closed for ${MEAL_LABELS[meal]}`
                : `Confirm ${status === 'EATING' ? 'Eating' : 'Skipping'} for ${MEAL_LABELS[meal]}`}
          </button>

          {/* Subtle Hackathon Demo Safeguard toggle */}
          <div className="pt-4 border-t border-[#E8F1EC] flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#4B6658]">
                Demo Mode: Bypass Cutoff Times
              </p>
              <p className="text-[11px] text-[#7D988A]">
                Allows testing votes outside meal cutoff windows (7:00 AM / 10:30 AM / 5:30 PM).
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={demoBypassCutoff}
              aria-label="Demo Mode: Bypass Cutoff Times"
              disabled={togglingBypass}
              onClick={() => void handleToggleDemoBypass()}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                demoBypassCutoff ? 'bg-[#143D2B]' : 'bg-[#C6DAD0]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                  demoBypassCutoff ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </form>

        {/* Right column: Receipt, Live Snapshot, & Duplicate Protection Explanation */}
        <div className="lg:col-span-5 space-y-6">
          {(receipt || duplicateReceipt) && (
            <div
              className={`bg-white border rounded-xl p-6 ${
                duplicateReceipt ? 'border-[#D97706]' : 'border-[#257550]'
              }`}
            >
              <div
                className={`flex items-center gap-2.5 ${
                  duplicateReceipt ? 'text-[#B45309]' : 'text-[#143D2B]'
                }`}
              >
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <h2 className="text-lg font-semibold">
                  {duplicateReceipt ? 'Existing Submission Receipt' : 'Confirmation Receipt'}
                </h2>
              </div>
              <p className="text-xs text-[#597466] mt-1">
                {duplicateReceipt
                  ? 'Duplicate entry prevented on server — your earlier response remains active.'
                  : 'Recorded! The live daily snapshot below and on Home has been updated.'}
              </p>

              {(() => {
                const activeReceipt = duplicateReceipt ?? receipt!;
                return (
                  <dl className="mt-5 pt-4 border-t border-[#E8F1EC] space-y-2.5 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#597466]">Record ID</dt>
                      <dd className="font-mono text-xs font-semibold text-[#102A1E]">
                        {activeReceipt.id}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#597466]">Roll Number</dt>
                      <dd className="font-mono font-semibold text-[#102A1E]">
                        {activeReceipt.rollNumber}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#597466]">Date & Meal</dt>
                      <dd className="font-mono text-[#102A1E]">
                        {activeReceipt.date} · {MEAL_LABELS[activeReceipt.meal]}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#597466]">Decision</dt>
                      <dd
                        className={`font-semibold ${
                          activeReceipt.status === 'EATING'
                            ? 'text-[#143D2B]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {activeReceipt.status}
                      </dd>
                    </div>
                    {activeReceipt.reason && (
                      <div className="pt-2 border-t border-[#E8F1EC]">
                        <dt className="text-xs text-[#597466]">Note</dt>
                        <dd className="mt-1 text-sm text-[#102A1E]">{activeReceipt.reason}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 pt-2 border-t border-[#E8F1EC] text-xs">
                      <dt className="text-[#597466]">Recorded</dt>
                      <dd className="font-mono tabular-nums text-[#4B6658]">
                        {new Date(activeReceipt.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </dd>
                    </div>
                  </dl>
                );
              })()}
            </div>
          )}

          {/* Live Daily Snapshot right next to the form */}
          {summary && (
            <div className="bg-[#143D2B] text-white rounded-xl p-6">
              <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-white/15">
                <h3 className="text-sm font-semibold text-white">Live Daily Snapshot</h3>
                <span className="text-xs font-mono text-[#B6E2C8]">{summary.date}</span>
              </div>
              <div className="mt-3 divide-y divide-white/12">
                {MEAL_ORDER.map((mKey) => {
                  const m = summary.meals[mKey];
                  return (
                    <div key={mKey} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-white">{MEAL_LABELS[mKey]}</span>
                        <span className="block font-mono tabular-nums text-[#B6E2C8] mt-0.5">
                          {m.eating} eating · {m.skipping} skipping
                          {m.onLeave > 0 ? ` (${m.onLeave} on leave)` : ''}
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="block text-[11px] text-[#B6E2C8]">Cook qty</span>
                        <span className="text-sm font-semibold text-white">
                          {m.recommendedCookingQty}
                        </span>
                        <span className="block font-sans text-[10px] text-[#9AD8B4]">
                          Includes 10% safety buffer
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-white border border-[#DCE8E1] rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#143D2B]">
              <Shield className="w-4 h-4 shrink-0" />
              <h3 className="text-sm font-semibold">Duplicate Prevention & Privacy</h3>
            </div>
            <p className="text-xs text-[#4B6658] leading-relaxed">
              Every response is keyed by a deterministic document ID{' '}
              <code className="font-mono text-[#143D2B]">date_meal_rollNumber</code>, enforced on
              the server API and in the included <code className="font-mono">firestore.rules</code>{' '}
              so one roll number cannot vote twice for the same meal.
            </p>
            <p className="text-xs text-[#4B6658] leading-relaxed">
              Your Roll Number is never included in public summaries and is stripped on the server
              before skip reasons are sent to Gemini AI.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
