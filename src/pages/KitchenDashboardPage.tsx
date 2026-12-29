import { useCallback, useEffect, useState } from 'react';
import { Database, Trash2, LogOut, RefreshCw, Sparkles, Home } from 'lucide-react';
import {
  ApiError,
  clearDemoDataset,
  fetchAdminDashboard,
  logoutAdmin,
  seedDemoDataset,
  useLiveEvents,
} from '../lib/api.ts';
import type { AdminAuthStatus, AdminDashboardData, MealType } from '../shared/types.ts';
import { AdminPinGate } from '../components/AdminPinGate.tsx';
import { MealBarChart } from '../components/MealBarChart.tsx';
import type { PageId } from '../components/Navbar.tsx';
import {
  CO2_AVOIDED_KG_PER_KG_FOOD,
  COST_SAVED_INR_PER_SKIP,
  FOOD_SAVED_KG_PER_SKIP,
  MEAL_LABELS,
  MEAL_ORDER,
  MEAL_WINDOWS,
} from '../shared/formulas.ts';

interface KitchenDashboardPageProps {
  date: string;
  onDateChange: (date: string) => void;
  authStatus: AdminAuthStatus;
  onAuthChange: (next: AdminAuthStatus) => void;
  onDataMutated: () => void;
  onNavigate: (page: PageId) => void;
}

export function KitchenDashboardPage({
  date,
  onDateChange,
  authStatus,
  onAuthChange,
  onDataMutated,
  onNavigate,
}: KitchenDashboardPageProps) {
  const [selectedMeal, setSelectedMeal] = useState<MealType>('LUNCH');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<'seed' | 'clear' | 'logout' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!authStatus.authenticated) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminDashboard(date);
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthChange({ ...authStatus, authenticated: false });
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to load kitchen dashboard metrics.');
      }
    } finally {
      setLoading(false);
    }
  }, [authStatus, date, onAuthChange]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useLiveEvents((evt) => {
    if (authStatus.authenticated && evt.type === 'polls_updated') {
      void loadDashboard();
    }
  });

  if (!authStatus.authenticated) {
    return (
      <AdminPinGate
        title="Unlock Kitchen Dashboard"
        description="Enter your Kitchen Admin PIN to view real-time meal headcount targets, manage the 500-student demo dataset, and review anonymized skip feedback."
        authStatus={authStatus}
        onAuthenticated={onAuthChange}
      />
    );
  }

  async function handleSeedDemo() {
    setBusyAction('seed');
    setError(null);
    setNotice(null);
    try {
      const res = await seedDemoDataset(date);
      setNotice(
        `Seeded ${res.seededPolls} demo student poll responses for ${date} (500-student baseline)${
          res.seededSurplus > 0 ? ` and ${res.seededSurplus} demo surplus alerts` : ''
        }.`
      );
      await loadDashboard();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to seed demo dataset.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearDemo() {
    setBusyAction('clear');
    setError(null);
    setNotice(null);
    try {
      const res = await clearDemoDataset(date, false);
      setNotice(
        `Cleared ${res.removedPolls} demo poll records for ${date}${
          res.removedSurplus > 0 ? ` and ${res.removedSurplus} demo surplus items` : ''
        }. Live student submissions were preserved.`
      );
      await loadDashboard();
      onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear demo dataset.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogout() {
    setBusyAction('logout');
    try {
      await logoutAdmin();
    } finally {
      setBusyAction(null);
      onAuthChange({ ...authStatus, authenticated: false });
    }
  }

  const currentMeal = data?.summary.meals[selectedMeal];
  const hasDemo = Boolean(data?.summary.totals.hasDemoData);

  return (
    <div className="space-y-8">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#DCE8E1]">
        <div>
          <p className="text-xs font-medium text-[#257550]">
            PIN-Protected Kitchen Operations · Live Stream Active
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#0B261A]">Kitchen Dashboard</h1>
          <p className="mt-1.5 text-sm text-[#4B6658]">
            Real-time headcount, cooking targets (+10% safety buffer), and estimated waste reduction.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            aria-label="Select kitchen date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#C6DAD0] bg-white font-mono text-xs text-[#102A1E]"
          />

          <button
            type="button"
            onClick={handleSeedDemo}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            {busyAction === 'seed' ? 'Seeding...' : 'Seed 500-Student Demo'}
          </button>

          <button
            type="button"
            onClick={handleClearDemo}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-[#FEF2F2] border border-[#DCE8E1] hover:border-[#FECACA] text-[#3C5A4B] hover:text-[#991B1B] disabled:opacity-60 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {busyAction === 'clear' ? 'Clearing...' : 'Clear Demo Data'}
          </button>

          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            aria-label="Refresh dashboard"
            className="p-2 rounded-lg bg-white border border-[#DCE8E1] text-[#3C5A4B] hover:text-[#143D2B] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleLogout}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#ECF7F0] hover:bg-[#DDF1E4] text-[#143D2B] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock
          </button>
        </div>
      </div>

      {/* Explicit Demo & Estimated Notice */}
      {hasDemo && data && (
        <div className="bg-[#ECF7F0] border border-[#C8EAD5] rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#143D2B]">
          <span>
            <strong>Demo Data Active:</strong> Showing{' '}
            <span className="font-mono tabular-nums font-semibold">
              {data.summary.totals.demoResponses}
            </span>{' '}
            seeded demo entries and{' '}
            <span className="font-mono tabular-nums font-semibold">
              {data.summary.totals.liveResponses}
            </span>{' '}
            live student responses for <span className="font-mono">{date}</span>. Food & cost
            savings are Estimated.
          </span>
          <span className="font-mono text-[#257550] whitespace-nowrap">500-student baseline</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-lg bg-[#F4FAF6] border border-[#9AD8B4] text-sm text-[#143D2B]">
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
        >
          {error}
        </div>
      )}

      {/* Meal Segmented Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex p-1 bg-[#EBF3EE] rounded-lg w-fit">
          {MEAL_ORDER.map((m) => {
            const active = selectedMeal === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMeal(m)}
                className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-[#143D2B] shadow-xs'
                    : 'text-[#4B6658] hover:text-[#143D2B]'
                }`}
              >
                {MEAL_LABELS[m]}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {currentMeal && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFBEB] border border-[#FCD34D] text-xs font-semibold text-[#92400E] whitespace-nowrap">
              <Home className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
              On Leave (Bulk-Skip):{' '}
              <span className="font-mono tabular-nums font-bold text-[#78350F]">
                {currentMeal.onLeave}
              </span>
            </span>
          )}
          <p className="text-xs text-[#597466]">
            Service window:{' '}
            <span className="font-medium text-[#102A1E]">{MEAL_WINDOWS[selectedMeal]}</span>
          </p>
        </div>
      </div>

      {/* Primary Kitchen Prep Target + Core Headcount Counters & Impact Metrics */}
      {currentMeal ? (
        <section className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Dominant Focal Card: Recommended Cooking Qty */}
            <div className="lg:col-span-4 bg-[#143D2B] text-white rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-medium text-[#B6E2C8]">
                  Recommended Cooking Qty · {MEAL_LABELS[selectedMeal]}
                </p>
                <p className="mt-3 text-5xl font-display font-bold tabular-nums tracking-tight">
                  {currentMeal.recommendedCookingQty}
                </p>
                <p className="mt-1.5 text-xs font-medium text-[#D8F3DC]">
                  Includes 10% safety buffer
                </p>
                <p className="mt-0.5 text-[11px] text-[#B6E2C8] font-mono tabular-nums">
                  {currentMeal.eating} Eating + {currentMeal.safetyBuffer} buffer
                  {currentMeal.onLeave > 0 ? ` · ${currentMeal.onLeave} On Leave deducted` : ''}
                </p>
              </div>
              <p className="mt-5 pt-4 border-t border-white/15 text-xs text-[#B6E2C8]">
                {currentMeal.recommendedCookingQty > 0
                  ? `Avoids preparing ${Math.max(0, currentMeal.totalStudents - currentMeal.recommendedCookingQty)} excess portions compared to 500-student blind prep.`
                  : 'Waiting for student check-ins before recommending prep count.'}
              </p>
            </div>

            {/* 4 Headcount Operational Metric Cells */}
            <div className="lg:col-span-8 grid grid-cols-2 gap-4">
              <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
                <p className="text-xs text-[#597466]">Total Students (Baseline)</p>
                <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#102A1E]">
                  {currentMeal.totalStudents}
                </p>
                <p className="mt-1 text-xs text-[#597466]">Hostel enrollment</p>
              </div>

              <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
                <p className="text-xs text-[#597466]">Confirmed Eating</p>
                <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
                  {currentMeal.eating}
                </p>
                <p className="mt-1 text-xs text-[#257550] font-mono tabular-nums">
                  {((currentMeal.eating / currentMeal.totalStudents) * 100).toFixed(1)}% of baseline
                </p>
              </div>

              <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#597466]">Confirmed Skipping</p>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFFBEB] border border-[#FCD34D] text-[11px] font-semibold text-[#92400E] whitespace-nowrap">
                    <Home className="w-3 h-3 text-[#D97706] shrink-0" />
                    On Leave (Bulk-Skip):{' '}
                    <span className="font-mono tabular-nums">{currentMeal.onLeave}</span>
                  </span>
                </div>
                <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#B45309]">
                  {currentMeal.skipping}
                </p>
                <p className="mt-1 text-xs text-[#92400E] font-mono tabular-nums">
                  {((currentMeal.skipping / currentMeal.totalStudents) * 100).toFixed(1)}% opting out
                </p>
              </div>

              <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
                <p className="text-xs text-[#597466]">No Response</p>
                <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#4B6658]">
                  {currentMeal.noResponse}
                </p>
                <p className="mt-1 text-xs text-[#597466]">Pending check-in</p>
              </div>
            </div>
          </div>

          {/* 3-Column Financial & Environmental Impact Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
              <p className="text-xs text-[#597466]">Food Saved (kg)</p>
              <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
                {currentMeal.estimatedFoodSavedKg.toFixed(2)} kg
              </p>
              <p className="mt-1 text-xs text-[#597466] font-mono tabular-nums">
                Est. · {currentMeal.skipping} skips × {FOOD_SAVED_KG_PER_SKIP} kg
              </p>
            </div>

            <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
              <p className="text-xs text-[#597466]">Money Saved (₹)</p>
              <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
                ₹{currentMeal.estimatedCostSavedInr.toLocaleString('en-IN')}
              </p>
              <p className="mt-1 text-xs text-[#597466] font-mono tabular-nums">
                Est. · {currentMeal.skipping} skips × ₹{COST_SAVED_INR_PER_SKIP}
              </p>
            </div>

            <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
              <p className="text-xs text-[#597466]">CO₂ Avoided (kg)</p>
              <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
                {currentMeal.estimatedCo2AvoidedKg.toFixed(2)} kg
              </p>
              <p className="mt-1 text-xs text-[#597466] font-mono tabular-nums">
                Est. · {currentMeal.estimatedFoodSavedKg.toFixed(2)} kg × {CO2_AVOIDED_KG_PER_KG_FOOD}
              </p>
            </div>
          </div>
        </section>
      ) : (
        <div className="h-48 rounded-xl bg-white border border-[#DCE8E1] animate-pulse" />
      )}

      {/* Full Day Bar Chart */}
      {data && (
        <MealBarChart summary={data.summary} onSelectMeal={(meal) => setSelectedMeal(meal)} />
      )}

      {/* Anonymized Skip Feedback Preview Table */}
      <section className="bg-white border border-[#DCE8E1] rounded-xl overflow-hidden">
        <div className="p-6 border-b border-[#E8F1EC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#102A1E]">
              Recent Anonymized Skip Reasons
            </h2>
            <p className="text-xs text-[#597466] mt-0.5">
              Roll numbers stripped · Showing up to 12 most recent notes out of{' '}
              <span className="font-mono tabular-nums font-medium">
                {data?.totalSkipReasonCount ?? 0}
              </span>{' '}
              recorded for {date}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('insights')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Analyze with Gemini AI
          </button>
        </div>

        {data && data.skipReasons.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E8F1EC] text-xs font-semibold text-[#597466] bg-[#F7FAF8]">
                  <th className="py-3 px-6">Meal</th>
                  <th className="py-3 px-6">Anonymized Reason</th>
                  <th className="py-3 px-6">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF5F0] text-sm">
                {data.skipReasons.slice(0, 12).map((item, idx) => (
                  <tr key={`${item.meal}-${item.createdAt}-${idx}`} className="hover:bg-[#F7FAF8]">
                    <td className="py-3 px-6 font-medium text-[#143D2B] whitespace-nowrap">
                      {MEAL_LABELS[item.meal]}
                    </td>
                    <td className="py-3 px-6 text-[#102A1E]">{item.reason}</td>
                    <td className="py-3 px-6 text-xs font-mono text-[#597466] whitespace-nowrap">
                      {item.isDemo ? 'Demo' : 'Live'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-[#597466]">
            No skip reasons logged for {date} yet. Click <strong>Seed 500-Student Demo</strong>{' '}
            above to populate realistic student skip reasons immediately.
          </div>
        )}
      </section>
    </div>
  );
}
