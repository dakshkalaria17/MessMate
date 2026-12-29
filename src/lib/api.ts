import { useEffect, useRef } from 'react';
import type {
  AdminAuthStatus,
  AdminDashboardData,
  DailySummary,
  GeminiInsightResult,
  LeavePreset,
  MealType,
  PollReceipt,
  PollStatus,
  StudentLeave,
  SurplusItem,
  SurplusStatus,
} from '../shared/types.ts';

export class ApiError extends Error {
  status: number;
  existingReceipt?: PollReceipt;

  constructor(message: string, status: number, existingReceipt?: PollReceipt) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.existingReceipt = existingReceipt;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  headers.set('X-Requested-With', 'MessMate');
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(
      'Unable to reach MessMate server. Check your connection and try again.',
      0
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error.trim().length > 0
        ? data.error
        : `Request failed with status ${res.status}.`;
    throw new ApiError(msg, res.status, data.existingReceipt as PollReceipt | undefined);
  }

  return data as T;
}

export function fetchDailySummary(date: string): Promise<DailySummary> {
  return requestJson<DailySummary>(`/api/polls/summary?date=${encodeURIComponent(date)}`);
}

export function fetchPollSettings(): Promise<{ demoBypassCutoff: boolean }> {
  return requestJson<{ demoBypassCutoff: boolean }>('/api/polls/settings');
}

export function updatePollSettings(
  demoBypassCutoff: boolean
): Promise<{ demoBypassCutoff: boolean }> {
  return requestJson<{ demoBypassCutoff: boolean }>('/api/polls/settings', {
    method: 'POST',
    body: JSON.stringify({ demoBypassCutoff }),
  });
}

export function submitStudentPoll(payload: {
  rollNumber: string;
  date: string;
  meal: MealType;
  status: PollStatus;
  reason: string;
}): Promise<{ receipt: PollReceipt; summary: DailySummary }> {
  return requestJson<{ receipt: PollReceipt; summary: DailySummary }>('/api/polls', {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      tzOffsetMinutes: new Date().getTimezoneOffset(),
    }),
  });
}

export function fetchStudentLeaves(rollNumber: string): Promise<{ leaves: StudentLeave[] }> {
  return requestJson<{ leaves: StudentLeave[] }>(
    `/api/leaves?rollNumber=${encodeURIComponent(rollNumber)}`
  );
}

export function createGoingHomeLeave(payload: {
  rollNumber: string;
  preset: LeavePreset;
  startDate: string;
  startMeal: MealType;
  endDate: string;
  endMeal: MealType;
  summaryDate: string;
}): Promise<{ leave: StudentLeave; summary: DailySummary }> {
  return requestJson<{ leave: StudentLeave; summary: DailySummary }>('/api/leaves', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function cancelGoingHomeLeave(
  leaveId: string,
  rollNumber: string,
  summaryDate: string
): Promise<{ ok: boolean; removedMeals: number; summary: DailySummary }> {
  return requestJson<{ ok: boolean; removedMeals: number; summary: DailySummary }>(
    `/api/leaves/${encodeURIComponent(leaveId)}?rollNumber=${encodeURIComponent(
      rollNumber
    )}&summaryDate=${encodeURIComponent(summaryDate)}`,
    {
      method: 'DELETE',
    }
  );
}

export function fetchSurplusItems(): Promise<{ items: SurplusItem[] }> {
  return requestJson<{ items: SurplusItem[] }>('/api/surplus');
}

export function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  return requestJson<AdminAuthStatus>('/api/admin/auth/status');
}

export function setupAdminPin(pin: string): Promise<{ ok: boolean; auth: AdminAuthStatus }> {
  return requestJson<{ ok: boolean; auth: AdminAuthStatus }>('/api/admin/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

export function loginAdminPin(pin: string): Promise<{ ok: boolean; auth: AdminAuthStatus }> {
  return requestJson<{ ok: boolean; auth: AdminAuthStatus }>('/api/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
}

export function logoutAdmin(): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/admin/auth/logout', {
    method: 'POST',
  });
}

export function fetchAdminDashboard(date: string): Promise<AdminDashboardData> {
  return requestJson<AdminDashboardData>(`/api/admin/dashboard?date=${encodeURIComponent(date)}`);
}

export function seedDemoDataset(date: string): Promise<{
  ok: boolean;
  date: string;
  seededPolls: number;
  seededSurplus: number;
  summary: DailySummary;
}> {
  return requestJson('/api/admin/seed', {
    method: 'POST',
    body: JSON.stringify({ date }),
  });
}

export function clearDemoDataset(
  date: string,
  includeLive = false
): Promise<{
  ok: boolean;
  date: string;
  removedPolls: number;
  removedSurplus: number;
  summary: DailySummary;
}> {
  return requestJson('/api/admin/clear', {
    method: 'POST',
    body: JSON.stringify({ date, includeLive }),
  });
}

export function requestGeminiInsights(payload: {
  date: string;
  meal: MealType | 'ALL';
}): Promise<GeminiInsightResult> {
  return requestJson<GeminiInsightResult>('/api/admin/insights', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createSurplusListing(payload: {
  itemName: string;
  quantityKg: number;
  deadlineIso: string;
  pickupLocation: string;
  notes: string;
}): Promise<{ item: SurplusItem }> {
  return requestJson<{ item: SurplusItem }>('/api/admin/surplus', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateSurplusStatus(
  id: string,
  payload: { status: SurplusStatus; claimedBy?: string }
): Promise<{ item: SurplusItem }> {
  return requestJson<{ item: SurplusItem }>(`/api/admin/surplus/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function removeSurplusListing(id: string): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/admin/surplus/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export interface LiveEventPayload {
  type: 'connected' | 'polls_updated' | 'surplus_updated' | 'settings_updated';
  date?: string;
  ts?: string;
}

export function useLiveEvents(onEvent: (event: LiveEventPayload) => void): void {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const source = new EventSource('/api/events', { withCredentials: true });

    source.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data) as LiveEventPayload;
        callbackRef.current(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    return () => {
      source.close();
    };
  }, []);
}
