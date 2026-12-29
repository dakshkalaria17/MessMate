import { useCallback, useEffect, useState } from 'react';
import { Navbar, type PageId } from './components/Navbar.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { StudentPollPage } from './pages/StudentPollPage.tsx';
import { KitchenDashboardPage } from './pages/KitchenDashboardPage.tsx';
import { GeminiInsightsPage } from './pages/GeminiInsightsPage.tsx';
import { SurplusFoodPage } from './pages/SurplusFoodPage.tsx';
import {
  fetchAdminAuthStatus,
  fetchDailySummary,
  useLiveEvents,
} from './lib/api.ts';
import { getTodayDateString } from './shared/formulas.ts';
import type { AdminAuthStatus, DailySummary } from './shared/types.ts';

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('home');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateString());
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus>({
    authenticated: false,
    requiresSetup: false,
    usingEnvPin: false,
  });

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const data = await fetchDailySummary(selectedDate);
      setSummary(data);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Unable to load daily summary.');
    } finally {
      setSummaryLoading(false);
    }
  }, [selectedDate]);

  const loadAuthStatus = useCallback(async () => {
    try {
      const status = await fetchAdminAuthStatus();
      setAuthStatus(status);
    } catch {
      // Keep default locked state if server check fails
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  useLiveEvents((evt) => {
    if (evt.type === 'polls_updated') {
      void loadSummary();
    }
  });

  const handleNavigate = (page: PageId) => {
    setActivePage(page);
    if (page === 'home' || page === 'poll') {
      void loadSummary();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7FAF8] text-[#102A1E]">
      <Navbar activePage={activePage} onNavigate={handleNavigate} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {activePage === 'home' && (
          <HomePage
            date={selectedDate}
            onDateChange={setSelectedDate}
            summary={summary}
            loading={summaryLoading}
            error={summaryError}
            onNavigate={handleNavigate}
          />
        )}

        {activePage === 'poll' && (
          <StudentPollPage
            date={selectedDate}
            onDateChange={setSelectedDate}
            summary={summary}
            onSubmitted={(freshSummary) => setSummary(freshSummary)}
          />
        )}

        {activePage === 'kitchen' && (
          <KitchenDashboardPage
            date={selectedDate}
            onDateChange={setSelectedDate}
            authStatus={authStatus}
            onAuthChange={setAuthStatus}
            onDataMutated={() => void loadSummary()}
            onNavigate={handleNavigate}
          />
        )}

        {activePage === 'insights' && (
          <GeminiInsightsPage
            date={selectedDate}
            onDateChange={setSelectedDate}
            authStatus={authStatus}
            onAuthChange={setAuthStatus}
          />
        )}

        {activePage === 'surplus' && (
          <SurplusFoodPage authStatus={authStatus} onAuthChange={setAuthStatus} />
        )}
      </main>

      <footer className="border-t border-[#DCE8E1] bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#597466]">
          <p>
            <strong className="font-display text-[#143D2B]">MessMate</strong> · Smart Hostel Mess
            Headcount & Food Waste Reducer
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => handleNavigate('poll')}
              className="hover:text-[#143D2B] cursor-pointer"
            >
              Student Poll
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('kitchen')}
              className="hover:text-[#143D2B] cursor-pointer"
            >
              Kitchen Dashboard
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('insights')}
              className="hover:text-[#143D2B] cursor-pointer"
            >
              AI Insights
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('surplus')}
              className="hover:text-[#143D2B] cursor-pointer"
            >
              Surplus Food
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
