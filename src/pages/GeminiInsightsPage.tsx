import { useState } from 'react';
import { Sparkles, ShieldCheck, LogOut, AlertCircle } from 'lucide-react';
import { ApiError, logoutAdmin, requestGeminiInsights } from '../lib/api.ts';
import type { AdminAuthStatus, GeminiInsightResult, MealType } from '../shared/types.ts';
import { AdminPinGate } from '../components/AdminPinGate.tsx';
import { MEAL_LABELS, MEAL_ORDER } from '../shared/formulas.ts';

interface GeminiInsightsPageProps {
  date: string;
  onDateChange: (date: string) => void;
  authStatus: AdminAuthStatus;
  onAuthChange: (next: AdminAuthStatus) => void;
}

export function GeminiInsightsPage({
  date,
  onDateChange,
  authStatus,
  onAuthChange,
}: GeminiInsightsPageProps) {
  const [mealScope, setMealScope] = useState<MealType | 'ALL'>('ALL');
  const [result, setResult] = useState<GeminiInsightResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!authStatus.authenticated) {
    return (
      <AdminPinGate
        title="Unlock Gemini AI Insights"
        description="Enter your Kitchen Admin PIN to run server-side Gemini 2.5 Flash analysis on anonymized student skip reasons."
        authStatus={authStatus}
        onAuthenticated={onAuthChange}
      />
    );
  }

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const insights = await requestGeminiInsights({ date, meal: mealScope });
      setResult(insights);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthChange({ ...authStatus, authenticated: false });
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to generate Gemini AI insights right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await logoutAdmin();
    onAuthChange({ ...authStatus, authenticated: false });
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#DCE8E1]">
        <div>
          <p className="text-xs font-medium text-[#257550]">
            PIN-Protected · Server-Side Gemini 2.5 Flash
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#0B261A]">Gemini AI Menu & Skip Insights</h1>
          <p className="mt-1.5 text-sm text-[#4B6658] max-w-2xl">
            Turn scattered 1-line student skip reasons into Top 3 root causes, a Menu vs. Schedule
            driver split, and 3 practical kitchen recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            aria-label="Select insights date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#C6DAD0] bg-white font-mono text-xs text-[#102A1E]"
          />

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#ECF7F0] hover:bg-[#DDF1E4] text-[#143D2B] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock
          </button>
        </div>
      </div>

      {/* Run Controls Panel */}
      <section className="bg-white border border-[#DCE8E1] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EBF3EE] rounded-lg w-fit">
            {(['ALL', ...MEAL_ORDER] as Array<MealType | 'ALL'>).map((scope) => {
              const active = mealScope === scope;
              return (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setMealScope(scope)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-[#143D2B] shadow-xs'
                      : 'text-[#4B6658] hover:text-[#143D2B]'
                  }`}
                >
                  {scope === 'ALL' ? 'All Meals' : MEAL_LABELS[scope]}
                </button>
              );
            })}
          </div>

          <div className="flex items-start gap-2 text-xs text-[#4B6658]">
            <ShieldCheck className="w-4 h-4 text-[#257550] shrink-0 mt-0.5" />
            <span>
              Privacy enforced on server: student roll numbers and deterministic IDs are stripped
              before anonymized skip notes are sent to <code className="font-mono">gemini-2.5-flash</code>.
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          {loading ? 'Analyzing Skip Feedback...' : 'Generate AI Insights'}
        </button>
      </section>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B] flex items-start gap-3"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Could not generate insights</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 h-64 bg-white border border-[#DCE8E1] rounded-xl animate-pulse" />
          <div className="lg:col-span-7 h-64 bg-white border border-[#DCE8E1] rounded-xl animate-pulse" />
        </div>
      )}

      {!loading && result && (
        <div className="space-y-6">
          {/* Metadata Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#4B6658] bg-[#ECF7F0] border border-[#C8EAD5] rounded-xl px-5 py-3">
            <span>
              Analyzed <strong className="font-mono tabular-nums text-[#143D2B]">{result.analyzedReasonsCount}</strong>{' '}
              anonymized skip notes · Date: <span className="font-mono">{result.date}</span> · Scope:{' '}
              <strong>{result.meal === 'ALL' ? 'All Meals' : MEAL_LABELS[result.meal]}</strong>
              {result.includesDemoData ? ' · Includes Demo Data' : ' · Live Data Only'}
            </span>
            <span className="font-mono text-[#257550]">
              Model: {result.model} · {new Date(result.generatedAt).toLocaleTimeString()}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Driver Breakdown: Menu vs Schedule */}
            <div className="lg:col-span-5 bg-white border border-[#DCE8E1] rounded-xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-[#257550]">Menu vs. Schedule Driver</p>
                <h2 className="mt-2 text-2xl font-bold text-[#0B261A]">
                  {result.primaryDriver.category === 'MENU'
                    ? 'Primarily Menu-Driven'
                    : result.primaryDriver.category === 'SCHEDULE'
                      ? 'Primarily Schedule-Driven'
                      : 'Mixed Menu & Schedule Factors'}
                </h2>
                <p className="mt-3 text-sm text-[#3C5A4B] leading-relaxed">
                  {result.primaryDriver.explanation}
                </p>
              </div>

              <div className="mt-6 pt-5 border-t border-[#E8F1EC] space-y-3">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-semibold text-[#143D2B]">
                    Menu Factors: {result.primaryDriver.menuSharePercent}%
                  </span>
                  <span className="font-semibold text-[#B45309]">
                    Schedule Factors: {result.primaryDriver.scheduleSharePercent}%
                  </span>
                </div>
                <div className="h-3.5 w-full rounded-full bg-[#EBF3EE] overflow-hidden flex">
                  <div
                    style={{ width: `${result.primaryDriver.menuSharePercent}%` }}
                    className="h-full bg-[#143D2B]"
                  />
                  <div
                    style={{ width: `${result.primaryDriver.scheduleSharePercent}%` }}
                    className="h-full bg-[#D97706]"
                  />
                </div>
                <p className="text-[11px] text-[#597466]">
                  Estimated split inferred from anonymized student skip feedback.
                </p>
              </div>
            </div>

            {/* Top 3 Skip Reasons */}
            <div className="lg:col-span-7 bg-white border border-[#DCE8E1] rounded-xl p-6">
              <p className="text-xs font-semibold text-[#257550]">Root Cause Summary</p>
              <h2 className="mt-1 text-xl font-bold text-[#0B261A]">Top 3 Skip Reasons</h2>

              <div className="mt-5 divide-y divide-[#E8F1EC]">
                {result.topReasons.map((item, idx) => (
                  <div key={`${item.theme}-${idx}`} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base font-semibold text-[#102A1E]">
                        0{idx + 1}. {item.theme}
                      </h3>
                      <span className="text-xs font-mono text-[#257550]">{item.mentionShare}</span>
                    </div>
                    <p className="mt-1.5 text-sm text-[#4B6658] leading-relaxed">{item.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 3 Actionable Menu Recommendations */}
          <section className="bg-white border border-[#DCE8E1] rounded-xl p-6 sm:p-8">
            <p className="text-xs font-semibold text-[#257550]">Mess Committee Action Plan</p>
            <h2 className="mt-1 text-xl font-bold text-[#0B261A]">
              3 Menu & Kitchen Recommendations
            </h2>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-[#E8F1EC]">
              {result.recommendations.map((rec, idx) => (
                <div key={`${rec.title}-${idx}`} className="flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-mono font-semibold text-[#257550]">
                      Recommendation 0{idx + 1}
                    </span>
                    <h3 className="mt-1.5 text-base font-semibold text-[#102A1E]">{rec.title}</h3>
                    <p className="mt-2 text-sm text-[#4B6658] leading-relaxed">{rec.action}</p>
                  </div>
                  <p className="mt-4 pt-3 border-t border-[#EEF5F0] text-xs text-[#143D2B] font-medium">
                    Expected impact: {rec.expectedImpact}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {!loading && !result && !error && (
        <div className="bg-white border border-[#DCE8E1] rounded-xl p-10 text-center max-w-2xl mx-auto">
          <h2 className="text-lg font-semibold text-[#102A1E]">Ready to summarize skip feedback</h2>
          <p className="mt-2 text-sm text-[#4B6658]">
            Choose a date and meal scope above, then click <strong>Generate AI Insights</strong>. If
            no skip reasons exist for today yet, unlock the Kitchen Dashboard and seed the
            500-student Demo dataset first.
          </p>
        </div>
      )}
    </div>
  );
}
