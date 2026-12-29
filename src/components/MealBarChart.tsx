import { useState } from 'react';
import type { DailySummary, MealType } from '../shared/types.ts';
import { MEAL_LABELS, MEAL_ORDER, MEAL_WINDOWS } from '../shared/formulas.ts';

interface MealBarChartProps {
  summary: DailySummary;
  onSelectMeal?: (meal: MealType) => void;
}

export function MealBarChart({ summary, onSelectMeal }: MealBarChartProps) {
  const [focusedMeal, setFocusedMeal] = useState<MealType | null>(null);
  const baseline = summary.totalStudents || 500;

  return (
    <div className="bg-white border border-[#DCE8E1] rounded-xl p-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E8F1EC]">
        <div>
          <h3 className="text-lg font-semibold text-[#102A1E]">
            Meal-Wise Headcount & Recommended Prep
          </h3>
          <p className="text-sm text-[#4B6658] mt-1">
            Baseline: <span className="font-mono tabular-nums font-medium">{baseline}</span> enrolled students ·{' '}
            Date: <span className="font-mono tabular-nums">{summary.date}</span>
            {summary.totals.hasDemoData ? ' · Includes Demo Data' : ' · Live Responses Only'}
          </p>
        </div>

        {/* Accessible legend with explicit text labels */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#3C5A4B]">
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="w-3 h-3 rounded-sm bg-[#143D2B]" aria-hidden="true" />
            Eating
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="w-3 h-3 rounded-sm bg-[#D97706]" aria-hidden="true" />
            Skipping
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="w-3 h-3 rounded-sm bg-[#DCE8E1]" aria-hidden="true" />
            No Response
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="w-0.5 h-3.5 bg-[#102A1E]" aria-hidden="true" />
            Cook Target (+10% Buffer)
          </span>
        </div>
      </div>

      <div className="mt-6 space-y-6">
        {MEAL_ORDER.map((mealKey) => {
          const m = summary.meals[mealKey];
          const eatingPct = Math.min(100, (m.eating / baseline) * 100);
          const skippingPct = Math.min(100 - eatingPct, (m.skipping / baseline) * 100);
          const noRespPct = Math.max(0, 100 - eatingPct - skippingPct);
          const cookTargetPct = Math.min(100, (m.recommendedCookingQty / baseline) * 100);
          const isFocused = focusedMeal === mealKey;

          return (
            <div
              key={mealKey}
              onMouseEnter={() => setFocusedMeal(mealKey)}
              onMouseLeave={() => setFocusedMeal(null)}
              onClick={() => onSelectMeal?.(mealKey)}
              className={`rounded-lg p-3 -mx-3 transition-colors ${
                onSelectMeal ? 'cursor-pointer' : ''
              } ${isFocused ? 'bg-[#F4FAF6]' : ''}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-2.5">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-display text-base font-semibold text-[#102A1E]">
                    {MEAL_LABELS[mealKey]}
                  </span>
                  <span className="text-xs text-[#597466]">{MEAL_WINDOWS[mealKey]}</span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[#2E4A3C]">
                  <span>
                    Eating: <strong className="text-[#143D2B]">{m.eating}</strong>
                  </span>
                  <span>
                    Skipping: <strong className="text-[#B45309]">{m.skipping}</strong>
                  </span>
                  <span>
                    No Response: <strong className="text-[#597466]">{m.noResponse}</strong>
                  </span>
                  <span>
                    Cook Qty:{' '}
                    <strong className="text-[#143D2B]">
                      {m.recommendedCookingQty}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Stacked horizontal bar with Cook Target marker */}
              <div className="relative h-8 w-full rounded-md bg-[#EBF3EE] overflow-hidden flex">
                {eatingPct > 0 && (
                  <div
                    style={{ width: `${eatingPct}%` }}
                    className="h-full bg-[#143D2B] transition-all duration-200 flex items-center justify-end pr-2"
                    title={`Confirmed Eating: ${m.eating}`}
                  >
                    {eatingPct >= 14 && (
                      <span className="text-[11px] font-mono tabular-nums font-medium text-white">
                        {m.eating}
                      </span>
                    )}
                  </div>
                )}
                {skippingPct > 0 && (
                  <div
                    style={{ width: `${skippingPct}%` }}
                    className="h-full bg-[#D97706] transition-all duration-200 flex items-center justify-end pr-2"
                    title={`Confirmed Skipping: ${m.skipping}`}
                  >
                    {skippingPct >= 12 && (
                      <span className="text-[11px] font-mono tabular-nums font-medium text-white">
                        {m.skipping}
                      </span>
                    )}
                  </div>
                )}
                {noRespPct > 0 && (
                  <div
                    style={{ width: `${noRespPct}%` }}
                    className="h-full bg-[#DCE8E1] transition-all duration-200"
                    title={`No Response: ${m.noResponse}`}
                  />
                )}

                {m.recommendedCookingQty > 0 && (
                  <div
                    style={{ left: `calc(${cookTargetPct}% - 1px)` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-[#0B261A]"
                    title={`Recommended Cooking Qty: ${m.recommendedCookingQty} (${m.eating} eating + ${m.safetyBuffer} buffer)`}
                  />
                )}
              </div>

              {/* Sub-caption with estimated savings for this meal */}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#597466]">
                <span>
                  {m.recommendedCookingQty > 0
                    ? `Cook target: ${m.recommendedCookingQty} meals · Includes 10% safety buffer (${m.eating} eating + ${m.safetyBuffer} buffer)`
                    : 'No confirmed eaters logged yet (Cook target: 0)'}
                </span>
                <span className="font-mono tabular-nums">
                  Est. saved: {m.estimatedFoodSavedKg.toFixed(2)} kg · ₹
                  {m.estimatedCostSavedInr.toLocaleString('en-IN')} ·{' '}
                  {m.estimatedCo2AvoidedKg.toFixed(2)} kg CO₂
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
