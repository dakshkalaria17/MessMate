import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  clearAdminSessionCookie,
  clearLoginRateLimit,
  checkLoginRateLimit,
  getAuthStatus,
  recordFailedLogin,
  requireAdminAuth,
  setAdminSessionCookie,
  setupInitialPin,
  verifyCsrfProtection,
  verifyPin,
} from './src/server/auth.ts';
import { generateSkipInsights } from './src/server/gemini.ts';
import {
  cancelStudentLeave,
  clearDemoData,
  createPollRecord,
  createStudentLeave,
  createSurplusItem,
  deleteSurplusItem,
  getAnonymizedSkipReasons,
  getDailySummary,
  getDemoBypassCutoff,
  listStudentLeaves,
  listSurplusItems,
  seedDemoData,
  setDemoBypassCutoff,
  subscribeStore,
  updateSurplusItemStatus,
} from './src/server/store.ts';
import {
  getTodayDateString,
  isMealVotingClosed,
  isValidDateString,
  isValidRollNumber,
  MEAL_ORDER,
  normalizeRollNumber,
} from './src/shared/formulas.ts';
import type { LeavePreset, MealType, PollStatus, SurplusStatus } from './src/shared/types.ts';

const VALID_MEALS = new Set<string>(MEAL_ORDER);
const VALID_POLL_STATUSES = new Set<string>(['EATING', 'SKIPPING']);
const VALID_SURPLUS_STATUSES = new Set<string>(['AVAILABLE', 'CLAIMED', 'COLLECTED', 'EXPIRED']);
const VALID_LEAVE_PRESETS = new Set<string>(['THIS_WEEKEND', 'LONG_WEEKEND', 'CUSTOM']);

async function startServer(): Promise<void> {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'MessMate' });
  });

  // Real-time Server-Sent Events stream for live Home, Kitchen, and Surplus updates
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (payload: object) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent({ type: 'connected', ts: new Date().toISOString() });

    const unsubscribe = subscribeStore((event) => {
      sendEvent({ ...event, ts: new Date().toISOString() });
    });

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // Public daily summary (aggregated counts only — zero roll numbers exposed)
  app.get('/api/polls/summary', (req, res) => {
    const requestedDate =
      typeof req.query.date === 'string' && isValidDateString(req.query.date)
        ? req.query.date
        : getTodayDateString();
    res.setHeader('Cache-Control', 'no-store');
    res.json(getDailySummary(requestedDate));
  });

  // Public poll settings (Demo Mode cutoff bypass toggle for hackathon judging)
  app.get('/api/polls/settings', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ demoBypassCutoff: getDemoBypassCutoff() });
  });

  app.post('/api/polls/settings', (req, res) => {
    if (!verifyCsrfProtection(req)) {
      res.status(403).json({ error: 'Request rejected by origin/CSRF verification.' });
      return;
    }
    if (typeof req.body?.demoBypassCutoff !== 'boolean') {
      res.status(400).json({ error: 'demoBypassCutoff must be a boolean.' });
      return;
    }
    const enabled = setDemoBypassCutoff(req.body.demoBypassCutoff);
    res.json({ demoBypassCutoff: enabled });
  });

  // Zero-login Student Poll submission with deterministic ID duplicate prevention & cutoff enforcement
  app.post('/api/polls', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawRoll = typeof body?.rollNumber === 'string' ? body.rollNumber : '';
    const rollNumber = normalizeRollNumber(rawRoll);
    const date = typeof body?.date === 'string' ? body.date.trim() : '';
    const meal = typeof body?.meal === 'string' ? body.meal.trim().toUpperCase() : '';
    const status = typeof body?.status === 'string' ? body.status.trim().toUpperCase() : '';
    const rawReason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    const rawTzOffset =
      typeof body?.tzOffsetMinutes === 'number' && Number.isFinite(body.tzOffsetMinutes)
        ? body.tzOffsetMinutes
        : undefined;

    if (!isValidRollNumber(rollNumber)) {
      res.status(400).json({
        error: 'Enter a valid Roll Number (3–20 letters, numbers, or hyphens, e.g., 24CS042).',
      });
      return;
    }
    if (!isValidDateString(date)) {
      res.status(400).json({ error: 'Please select a valid date (YYYY-MM-DD).' });
      return;
    }
    if (!VALID_MEALS.has(meal)) {
      res.status(400).json({ error: 'Select a valid meal: Breakfast, Lunch, or Dinner.' });
      return;
    }
    if (!VALID_POLL_STATUSES.has(status)) {
      res.status(400).json({ error: 'Select either EATING or SKIPPING.' });
      return;
    }
    if (rawReason.length > 160) {
      res.status(400).json({ error: 'Optional reason must be 160 characters or fewer.' });
      return;
    }

    // Server-side meal voting cutoff enforcement (unless Demo Mode bypass is enabled)
    if (!getDemoBypassCutoff()) {
      const cutoffStatus = isMealVotingClosed(date, meal as MealType, Date.now(), rawTzOffset);
      if (cutoffStatus.closed) {
        res.status(403).json({ error: cutoffStatus.message });
        return;
      }
    }

    const result = createPollRecord({
      rollNumber,
      date,
      meal: meal as MealType,
      status: status as PollStatus,
      reason: status === 'SKIPPING' ? rawReason : rawReason.slice(0, 160),
    });

    if (!result.ok) {
      res.status(409).json({
        error: `Duplicate submission blocked: Roll ${rollNumber} already responded for ${meal} on ${date}.`,
        existingReceipt: {
          id: result.existing.id,
          rollNumber: result.existing.rollNumber,
          date: result.existing.date,
          meal: result.existing.meal,
          status: result.existing.status,
          reason: result.existing.reason,
          createdAt: result.existing.createdAt,
        },
      });
      return;
    }

    res.status(201).json({
      receipt: {
        id: result.record.id,
        rollNumber: result.record.rollNumber,
        date: result.record.date,
        meal: result.record.meal,
        status: result.record.status,
        reason: result.record.reason,
        createdAt: result.record.createdAt,
      },
      summary: getDailySummary(date),
    });
  });

  // Student "Going Home" Bulk-Skip Leave endpoints
  app.get('/api/leaves', (req, res) => {
    const rawRoll = typeof req.query.rollNumber === 'string' ? req.query.rollNumber : '';
    const rollNumber = normalizeRollNumber(rawRoll);
    if (!isValidRollNumber(rollNumber)) {
      res.status(400).json({
        error: 'Provide a valid Roll Number to check active leave status.',
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ leaves: listStudentLeaves(rollNumber) });
  });

  app.post('/api/leaves', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawRoll = typeof body?.rollNumber === 'string' ? body.rollNumber : '';
    const rollNumber = normalizeRollNumber(rawRoll);
    const rawPreset = typeof body?.preset === 'string' ? body.preset.trim().toUpperCase() : 'CUSTOM';
    const preset: LeavePreset = VALID_LEAVE_PRESETS.has(rawPreset)
      ? (rawPreset as LeavePreset)
      : 'CUSTOM';
    const startDate = typeof body?.startDate === 'string' ? body.startDate.trim() : '';
    const startMeal = typeof body?.startMeal === 'string' ? body.startMeal.trim().toUpperCase() : '';
    const endDate = typeof body?.endDate === 'string' ? body.endDate.trim() : '';
    const endMeal = typeof body?.endMeal === 'string' ? body.endMeal.trim().toUpperCase() : '';
    const summaryDate =
      typeof body?.summaryDate === 'string' && isValidDateString(body.summaryDate)
        ? body.summaryDate
        : getTodayDateString();

    if (!isValidRollNumber(rollNumber)) {
      res.status(400).json({
        error: 'Enter a valid Roll Number (3–20 letters, numbers, or hyphens, e.g., 24CS042).',
      });
      return;
    }
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
      res.status(400).json({ error: 'Please select valid start and end dates (YYYY-MM-DD).' });
      return;
    }
    if (!VALID_MEALS.has(startMeal) || !VALID_MEALS.has(endMeal)) {
      res.status(400).json({ error: 'Select valid meals: Breakfast, Lunch, or Dinner.' });
      return;
    }

    const outcome = createStudentLeave({
      rollNumber,
      preset,
      startDate,
      startMeal: startMeal as MealType,
      endDate,
      endMeal: endMeal as MealType,
    });

    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error });
      return;
    }

    res.status(201).json({
      leave: outcome.leave,
      summary: getDailySummary(summaryDate),
    });
  });

  app.delete('/api/leaves/:id', (req, res) => {
    const leaveId = req.params.id;
    const rawRoll =
      typeof req.query.rollNumber === 'string'
        ? req.query.rollNumber
        : typeof req.body?.rollNumber === 'string'
          ? req.body.rollNumber
          : undefined;
    const summaryDate =
      typeof req.query.summaryDate === 'string' && isValidDateString(req.query.summaryDate)
        ? req.query.summaryDate
        : getTodayDateString();

    const outcome = cancelStudentLeave(leaveId, rawRoll);
    if (!outcome.ok) {
      res.status(404).json({ error: outcome.error });
      return;
    }

    res.json({
      ok: true,
      removedMeals: outcome.removedMeals,
      summary: getDailySummary(summaryDate),
    });
  });

  // Public Surplus Food donation board (read-only)
  app.get('/api/surplus', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items: listSurplusItems() });
  });

  // --- Admin Auth Routes (/api/admin/auth/*) ---
  app.get('/api/admin/auth/status', (req, res) => {
    res.json(getAuthStatus(req));
  });

  app.post('/api/admin/auth/setup', (req, res) => {
    if (!verifyCsrfProtection(req)) {
      res.status(403).json({ error: 'Request rejected by origin/CSRF verification.' });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const outcome = setupInitialPin(pin);
    if (!outcome.ok) {
      res.status(403).json({ error: outcome.error });
      return;
    }
    setAdminSessionCookie(res);
    res.status(201).json({
      ok: true,
      auth: { authenticated: true, requiresSetup: false, usingEnvPin: false },
    });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    if (!verifyCsrfProtection(req)) {
      res.status(403).json({ error: 'Request rejected by origin/CSRF verification.' });
      return;
    }
    const ip = req.ip || 'unknown';
    const rate = checkLoginRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many PIN attempts. Try again in ${rate.retryAfterSec} seconds.`,
      });
      return;
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    if (!verifyPin(pin)) {
      recordFailedLogin(ip);
      res.status(401).json({ error: 'Incorrect Kitchen Admin PIN. Please try again.' });
      return;
    }

    clearLoginRateLimit(ip);
    setAdminSessionCookie(res);
    res.json({
      ok: true,
      auth: { ...getAuthStatus(req), authenticated: true },
    });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    if (!verifyCsrfProtection(req)) {
      res.status(403).json({ error: 'Request rejected by origin/CSRF verification.' });
      return;
    }
    clearAdminSessionCookie(res);
    res.json({ ok: true });
  });

  // --- Protected Admin Routes (/api/admin/*) ---
  app.get('/api/admin/dashboard', requireAdminAuth, (req, res) => {
    const requestedDate =
      typeof req.query.date === 'string' && isValidDateString(req.query.date)
        ? req.query.date
        : getTodayDateString();
    const summary = getDailySummary(requestedDate);
    const skipReasons = getAnonymizedSkipReasons(requestedDate, 'ALL');
    res.json({
      summary,
      skipReasons: skipReasons.slice(0, 60),
      totalSkipReasonCount: skipReasons.length,
    });
  });

  app.post('/api/admin/seed', requireAdminAuth, (req, res) => {
    const date =
      typeof req.body?.date === 'string' && isValidDateString(req.body.date)
        ? req.body.date
        : getTodayDateString();
    const seeded = seedDemoData(date);
    res.json({
      ok: true,
      date,
      ...seeded,
      summary: getDailySummary(date),
    });
  });

  app.post('/api/admin/clear', requireAdminAuth, (req, res) => {
    const date =
      typeof req.body?.date === 'string' && isValidDateString(req.body.date)
        ? req.body.date
        : getTodayDateString();
    const includeLive = req.body?.includeLive === true;
    const cleared = clearDemoData(date, includeLive);
    res.json({
      ok: true,
      date,
      ...cleared,
      summary: getDailySummary(date),
    });
  });

  app.post('/api/admin/insights', requireAdminAuth, async (req, res) => {
    const date =
      typeof req.body?.date === 'string' && isValidDateString(req.body.date)
        ? req.body.date
        : getTodayDateString();
    const rawMeal =
      typeof req.body?.meal === 'string' ? req.body.meal.trim().toUpperCase() : 'ALL';
    const meal: MealType | 'ALL' = VALID_MEALS.has(rawMeal) ? (rawMeal as MealType) : 'ALL';

    const reasons = getAnonymizedSkipReasons(date, meal);
    if (reasons.length === 0) {
      res.status(400).json({
        error:
          'No skip reasons found for this date/meal yet. Submit skipping responses with reasons or seed the 500-student demo dataset first.',
      });
      return;
    }

    try {
      const insights = await generateSkipInsights({ date, meal, reasons });
      res.json(insights);
    } catch (err) {
      const statusCode =
        (err as { statusCode?: number; status?: number })?.statusCode ??
        (err as { status?: number })?.status ??
        500;
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to generate Gemini AI insights. Please try again.';
      const safeStatus = statusCode >= 400 && statusCode < 600 ? statusCode : 500;
      res.status(safeStatus).json({ error: message });
    }
  });

  app.post('/api/admin/surplus', requireAdminAuth, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const itemName = typeof body?.itemName === 'string' ? body.itemName.trim() : '';
    const quantityKg = Number(body?.quantityKg);
    const deadlineIso = typeof body?.deadlineIso === 'string' ? body.deadlineIso.trim() : '';
    const pickupLocation =
      typeof body?.pickupLocation === 'string' ? body.pickupLocation.trim() : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 200) : '';

    if (itemName.length < 2 || itemName.length > 100) {
      res.status(400).json({ error: 'Item name must be between 2 and 100 characters.' });
      return;
    }
    if (!Number.isFinite(quantityKg) || quantityKg <= 0 || quantityKg > 500) {
      res.status(400).json({ error: 'Enter a valid quantity in kg (between 0.5 and 500).' });
      return;
    }
    const deadlineMs = Date.parse(deadlineIso);
    if (!deadlineIso || Number.isNaN(deadlineMs)) {
      res.status(400).json({ error: 'Provide a valid safe pickup deadline date and time.' });
      return;
    }
    if (pickupLocation.length < 3 || pickupLocation.length > 120) {
      res.status(400).json({ error: 'Pickup location must be between 3 and 120 characters.' });
      return;
    }

    const item = createSurplusItem({
      itemName,
      quantityKg: Number(quantityKg.toFixed(1)),
      deadlineIso: new Date(deadlineMs).toISOString(),
      pickupLocation,
      notes,
    });
    res.status(201).json({ item });
  });

  app.patch('/api/admin/surplus/:id', requireAdminAuth, (req, res) => {
    const id = req.params.id;
    const status =
      typeof req.body?.status === 'string' ? req.body.status.trim().toUpperCase() : '';
    const claimedBy = typeof req.body?.claimedBy === 'string' ? req.body.claimedBy : undefined;

    if (!VALID_SURPLUS_STATUSES.has(status)) {
      res.status(400).json({
        error: 'Status must be AVAILABLE, CLAIMED, COLLECTED, or EXPIRED.',
      });
      return;
    }

    const updated = updateSurplusItemStatus(id, status as SurplusStatus, claimedBy);
    if (!updated) {
      res.status(404).json({ error: 'Surplus food listing not found.' });
      return;
    }
    res.json({ item: updated });
  });

  app.delete('/api/admin/surplus/:id', requireAdminAuth, (req, res) => {
    const deleted = deleteSurplusItem(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Surplus food listing not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Mount Vite middleware in dev, or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MessMate server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MessMate server:', err);
  process.exit(1);
});
