import { ArrowRight, Calendar, ChevronRight } from 'lucide-react';
import type { DailySummary } from '../shared/types.ts';
import type { PageId } from '../components/Navbar.tsx';
import { MealBarChart } from '../components/MealBarChart.tsx';
import {
  CO2_AVOIDED_KG_PER_KG_FOOD,
  COST_SAVED_INR_PER_SKIP,
  FOOD_SAVED_KG_PER_SKIP,
  HOSTEL_BASELINE_STUDENTS,
  MEAL_LABELS,
  MEAL_ORDER,
  SAFETY_BUFFER_PERCENT,
} from '../shared/formulas.ts';

interface HomePageProps {
  date: string;
  onDateChange: (date: string) => void;
  summary: DailySummary | null;
  loading: boolean;
  error: string | null;
  onNavigate: (page: PageId) => void;
}

export function HomePage({
  date,
  onDateChange,
  summary,
  loading,
  error,
  onNavigate,
}: HomePageProps) {
  return (
    <div className="space-y-12">
      {/* Hero Split — balanced 2-column grid with items-stretch */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-[#DCE8E1] rounded-xl p-8 lg:p-10">
          <div>
            <p className="text-xs font-medium text-[#257550] tracking-wide">
              Hostel Dining Operations · 500-Student Baseline
            </p>
            <h1 className="mt-3 text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-[#0B261A] leading-[1.12]">
              Cook for real student attendance, not blind hostel headcount.
            </h1>
            <p className="mt-4 text-base text-[#3C5A4B] leading-relaxed max-w-2xl">
              MessMate connects a 10-second zero-login student meal poll directly to kitchen prep
              targets, transparent food-waste formulas, Gemini menu feedback summaries, and timely
              surplus donation alerts.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-[#E8F1EC] flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('poll')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Submit Student Poll
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('kitchen')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#ECF7F0] hover:bg-[#DDF1E4] text-[#143D2B] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Kitchen Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('surplus')}
              className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-[#257550] hover:text-[#143D2B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Surplus Board
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Hero Anchor: Today's Live Meal Snapshot */}
        <div className="lg:col-span-5 bg-[#143D2B] text-white rounded-xl p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/15">
              <div>
                <h2 className="text-lg font-semibold text-white">Live Daily Snapshot</h2>
                <p className="text-xs text-[#B6E2C8] mt-0.5">
                  {summary?.totals.hasDemoData
                    ? 'Includes 500-student Demo dataset · Estimated savings'
                    : 'Live poll tallies · 500-student baseline'}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#D8F3DC]">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span className="sr-only">Select date</span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => onDateChange(e.target.value)}
                  className="bg-white/10 border border-white/20 rounded-md px-2.5 py-1 text-xs font-mono text-white focus:border-[#9AD8B4]"
                />
              </label>
            </div>

            {error ? (
              <p className="mt-6 text-sm text-[#FECACA]">{error}</p>
            ) : loading && !summary ? (
              <div className="mt-6 space-y-3">
                <div className="h-12 rounded-lg bg-white/10" />
                <div className="h-12 rounded-lg bg-white/10" />
                <div className="h-12 rounded-lg bg-white/10" />
              </div>
            ) : summary ? (
              <div className="mt-5 divide-y divide-white/12">
                {MEAL_ORDER.map((mealKey) => {
                  const m = summary.meals[mealKey];
                  return (
                    <div key={mealKey} className="py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-white">{MEAL_LABELS[mealKey]}</p>
                        <p className="text-xs text-[#B6E2C8] font-mono tabular-nums mt-0.5">
                          {m.eating} eating · {m.skipping} skipping · {m.noResponse} pending
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-[#B6E2C8]">Cook target</p>
                        <p className="text-lg font-mono font-semibold tabular-nums text-white">
                          {m.recommendedCookingQty}
                        </p>
                        <p className="text-[11px] text-[#9AD8B4]">Includes 10% safety buffer</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="mt-6 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#D8F3DC]">
            <span>Est. daily impact ({summary?.totals.totalSkipping ?? 0} skips)</span>
            <span className="font-mono tabular-nums font-semibold text-white">
              {(summary?.totals.estimatedFoodSavedKg ?? 0).toFixed(2)} kg · ₹
              {(summary?.totals.estimatedCostSavedInr ?? 0).toLocaleString('en-IN')} ·{' '}
              {(summary?.totals.estimatedCo2AvoidedKg ?? 0).toFixed(2)} kg CO₂
            </span>
          </div>
        </div>
      </section>

      {/* Full-width KPI strip below hero */}
      <section aria-label="Daily overview metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
          <p className="text-xs font-medium text-[#597466]">Hostel Enrollment Baseline</p>
          <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#102A1E]">
            {summary?.totalStudents ?? HOSTEL_BASELINE_STUDENTS}
          </p>
          <p className="mt-1 text-xs text-[#597466]">Students across 3 daily meal windows</p>
        </div>

        <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
          <p className="text-xs font-medium text-[#597466]">
            Meal Check-Ins Logged {summary?.totals.hasDemoData ? '(Demo + Live)' : '(Live)'}
          </p>
          <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
            {summary?.totals.totalResponses ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#597466] font-mono tabular-nums">
            {summary?.totals.totalEating ?? 0} eating · {summary?.totals.totalSkipping ?? 0} skipping
          </p>
        </div>

        <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
          <p className="text-xs font-medium text-[#597466]">Food Saved (kg)</p>
          <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
            {(summary?.totals.estimatedFoodSavedKg ?? 0).toFixed(2)} kg
          </p>
          <p className="mt-1 text-xs text-[#597466]">
            Estimated · {FOOD_SAVED_KG_PER_SKIP} kg per skip
          </p>
        </div>

        <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
          <p className="text-xs font-medium text-[#597466]">Money Saved (₹)</p>
          <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
            ₹{(summary?.totals.estimatedCostSavedInr ?? 0).toLocaleString('en-IN')}
          </p>
          <p className="mt-1 text-xs text-[#597466]">
            Estimated · ₹{COST_SAVED_INR_PER_SKIP} per skipped meal
          </p>
        </div>

        <div className="bg-white border border-[#DCE8E1] rounded-xl p-5">
          <p className="text-xs font-medium text-[#597466]">CO₂ Avoided (kg)</p>
          <p className="mt-2 text-3xl font-display font-bold tabular-nums text-[#143D2B]">
            {(summary?.totals.estimatedCo2AvoidedKg ?? 0).toFixed(2)} kg
          </p>
          <p className="mt-1 text-xs text-[#597466]">
            Estimated · Food saved × {CO2_AVOIDED_KG_PER_KG_FOOD}
          </p>
        </div>
      </section>

      {/* Meal Headcount Bar Chart */}
      <section>
        {summary ? (
          <MealBarChart summary={summary} onSelectMeal={() => onNavigate('kitchen')} />
        ) : (
          <div className="bg-white border border-[#DCE8E1] rounded-xl p-8 text-center text-sm text-[#597466]">
            Loading meal headcount chart...
          </div>
        )}

        {summary && summary.totals.totalResponses === 0 && (
          <div className="mt-4 bg-[#ECF7F0] border border-[#C8EAD5] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#143D2B]">
                No meal responses recorded for {date} yet.
              </p>
              <p className="text-xs text-[#3C5A4B] mt-0.5">
                Submit a zero-login student response, or unlock the Kitchen Dashboard to seed a
                500-student Demo dataset.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('poll')}
                className="px-4 py-2 rounded-lg bg-[#143D2B] text-white text-xs font-semibold hover:bg-[#1B4D36] transition-colors whitespace-nowrap cursor-pointer"
              >
                Submit First Poll
              </button>
              <button
                type="button"
                onClick={() => onNavigate('kitchen')}
                className="px-4 py-2 rounded-lg bg-white border border-[#C8EAD5] text-[#143D2B] text-xs font-semibold hover:bg-[#F7FAF8] transition-colors whitespace-nowrap cursor-pointer"
              >
                Kitchen Demo Seed
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Transparent Estimation Formulas */}
      <section className="bg-white border border-[#DCE8E1] rounded-xl p-6 sm:p-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold text-[#102A1E]">Transparent Headcount & Waste Math</h2>
          <p className="mt-2 text-sm text-[#4B6658] leading-relaxed">
            Every kitchen recommendation and sustainability figure on MessMate uses clear,
            auditable arithmetic rather than opaque black-box estimates.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 pt-6 border-t border-[#E8F1EC]">
          <div>
            <p className="text-xs font-semibold text-[#257550]">01. Recommended Cooking Qty</p>
            <p className="mt-2 font-mono text-sm font-semibold text-[#102A1E] bg-[#F4FAF6] px-3 py-2.5 rounded-lg">
              Math.ceil(Eating × 1.10)
            </p>
            <p className="mt-2 text-xs text-[#597466] leading-relaxed">
              Adds a {SAFETY_BUFFER_PERCENT}% safety buffer on top of confirmed eaters (0 when no
              eaters are logged) so walk-in students never face shortages.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#257550]">02. Food Saved (kg)</p>
            <p className="mt-2 font-mono text-sm font-semibold text-[#102A1E] bg-[#F4FAF6] px-3 py-2.5 rounded-lg">
              Confirmed Skips × {FOOD_SAVED_KG_PER_SKIP} kg
            </p>
            <p className="mt-2 text-xs text-[#597466] leading-relaxed">
              Estimated weight of cooked food avoided upstream when students opt out before prep
              begins. Always labeled as Estimated.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#257550]">03. Money Saved (₹)</p>
            <p className="mt-2 font-mono text-sm font-semibold text-[#102A1E] bg-[#F4FAF6] px-3 py-2.5 rounded-lg">
              Confirmed Skips × ₹{COST_SAVED_INR_PER_SKIP}
            </p>
            <p className="mt-2 text-xs text-[#597466] leading-relaxed">
              Estimated grocery, ingredient, and fuel outlay saved per confirmed skipped meal.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#257550]">04. CO₂ Avoided (kg)</p>
            <p className="mt-2 font-mono text-sm font-semibold text-[#102A1E] bg-[#F4FAF6] px-3 py-2.5 rounded-lg">
              Food Saved (kg) × {CO2_AVOIDED_KG_PER_KG_FOOD}
            </p>
            <p className="mt-2 text-xs text-[#597466] leading-relaxed">
              Estimated carbon-dioxide equivalent emissions avoided by preventing cooked food waste
              and landfill methane.
            </p>
          </div>
        </div>
      </section>

      {/* Quick Module Directory */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            page: 'poll' as PageId,
            index: '01',
            title: 'Student Meal Poll',
            desc: 'Zero-login check-in with Roll Number, meal window, Eating/Skipping choice, and deterministic duplicate protection.',
            cta: 'Open Poll',
          },
          {
            page: 'kitchen' as PageId,
            index: '02',
            title: 'Kitchen Dashboard',
            desc: 'PIN-protected live counters, cooking targets, estimated savings, and 500-student Demo seed/clear controls.',
            cta: 'Open Kitchen',
          },
          {
            page: 'insights' as PageId,
            index: '03',
            title: 'Gemini AI Insights',
            desc: 'Server-side Gemini 2.5 Flash analysis of anonymized skip reasons into Top 3 themes and menu actions.',
            cta: 'Open Insights',
          },
          {
            page: 'surplus' as PageId,
            index: '04',
            title: 'Surplus Food Board',
            desc: 'Live donation board tracking safe pickup windows, quantities in kg, and NGO claim/collection statuses.',
            cta: 'Open Surplus',
          },
        ].map((card) => (
          <button
            key={card.page}
            type="button"
            onClick={() => onNavigate(card.page)}
            className="text-left bg-white border border-[#DCE8E1] hover:border-[#257550] rounded-xl p-6 transition-colors flex flex-col justify-between cursor-pointer group"
          >
            <div>
              <span className="text-xs font-mono text-[#597466]">{card.index}.</span>
              <h3 className="mt-1.5 text-base font-semibold text-[#102A1E] group-hover:text-[#143D2B]">
                {card.title}
              </h3>
              <p className="mt-2 text-xs text-[#4B6658] leading-relaxed">{card.desc}</p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#143D2B]">
              {card.cta}
              <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        ))}
      </section>
    </div>
  );
}
