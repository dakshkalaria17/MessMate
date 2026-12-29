import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, Lock, LogOut, MapPin, Clock, Trash2, CheckCircle2, Copy, Check } from 'lucide-react';
import {
  ApiError,
  createSurplusListing,
  fetchSurplusItems,
  logoutAdmin,
  removeSurplusListing,
  updateSurplusStatus,
  useLiveEvents,
} from '../lib/api.ts';
import type { AdminAuthStatus, SurplusItem, SurplusStatus } from '../shared/types.ts';
import { AdminPinGate } from '../components/AdminPinGate.tsx';

interface SurplusFoodPageProps {
  authStatus: AdminAuthStatus;
  onAuthChange: (next: AdminAuthStatus) => void;
}

const STATUS_OPTIONS: SurplusStatus[] = ['AVAILABLE', 'CLAIMED', 'COLLECTED', 'EXPIRED'];

function getStatusBadgeMeta(item: SurplusItem): {
  label: string;
  badgeClass: string;
} {
  switch (item.status) {
    case 'AVAILABLE':
      return {
        label: 'Pending Pickup',
        badgeClass: 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]',
      };
    case 'CLAIMED':
      return {
        label: item.claimedBy ? `Claimed by ${item.claimedBy}` : 'Claimed',
        badgeClass: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#93C5FD]',
      };
    case 'COLLECTED':
      return {
        label: item.claimedBy ? `Collected by ${item.claimedBy}` : 'Collected',
        badgeClass: 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]',
      };
    case 'EXPIRED':
      return {
        label: 'Expired',
        badgeClass: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FCA5A5]',
      };
  }
}

function defaultDeadlineLocalValue(): string {
  const target = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const offset = target.getTimezoneOffset();
  const local = new Date(target.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

export function SurplusFoodPage({ authStatus, onAuthChange }: SurplusFoodPageProps) {
  const [items, setItems] = useState<SurplusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SurplusStatus | 'ALL'>('ALL');
  const [showPinGate, setShowPinGate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin create form state
  const [itemName, setItemName] = useState('');
  const [quantityKg, setQuantityKg] = useState('8.5');
  const [deadlineLocal, setDeadlineLocal] = useState(() => defaultDeadlineLocalValue());
  const [pickupLocation, setPickupLocation] = useState('Hostel Block B — Main Mess Dispatch Gate');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);

  // Per-row NGO claim name input & WhatsApp copy state
  const [claimInputs, setClaimInputs] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const pinGateRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  function buildWhatsAppAlert(item: SurplusItem): string {
    const deadlineDate = new Date(item.deadlineIso);
    const pickupTime =
      item.pickupDisplayTime && !item.pickupDisplayTime.startsWith('Collected')
        ? item.pickupDisplayTime
        : deadlineDate.toLocaleTimeString([], {
            hour: 'numeric',
            minute: '2-digit',
          });
    const hasServings = /servings?/i.test(item.itemName);
    const itemLabel = item.servingsLabel
      ? `${item.servingsLabel} of ${item.itemName}`
      : hasServings
        ? item.itemName
        : `${item.itemName} (${item.quantityKg.toFixed(1)} kg)`;
    return `🍱 Surplus Food Alert (MessMate): ${itemLabel} available for pickup at ${item.pickupLocation}. Please collect before ${pickupTime}.`;
  }

  async function handleCopyWhatsAppAlert(item: SurplusItem) {
    const message = buildWhatsAppAlert(item);
    let copied = false;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(message);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = message;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedId(item.id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current));
      }, 2500);
    } else {
      setError('Could not access clipboard automatically. Please copy the alert manually.');
    }
  }

  const loadSurplus = useCallback(async () => {
    try {
      const res = await fetchSurplusItems();
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load surplus food board.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSurplus();
  }, [loadSurplus]);

  useLiveEvents((evt) => {
    if (evt.type === 'surplus_updated') {
      void loadSurplus();
    }
  });

  const filteredItems = useMemo(() => {
    if (filter === 'ALL') return items;
    return items.filter((item) => item.status === filter);
  }, [filter, items]);

  const availableKg = useMemo(
    () =>
      items
        .filter((i) => i.status === 'AVAILABLE')
        .reduce((sum, i) => sum + i.quantityKg, 0),
    [items]
  );

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreating(true);
    try {
      const iso = new Date(deadlineLocal).toISOString();
      await createSurplusListing({
        itemName: itemName.trim(),
        quantityKg: Number(quantityKg),
        deadlineIso: iso,
        pickupLocation: pickupLocation.trim(),
        notes: notes.trim(),
      });
      setItemName('');
      setNotes('');
      setDeadlineLocal(defaultDeadlineLocalValue());
      setNotice('Surplus food alert published to the live donation board.');
      await loadSurplus();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthChange({ ...authStatus, authenticated: false });
      } else {
        setError(err instanceof Error ? err.message : 'Failed to publish surplus listing.');
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusUpdate(id: string, nextStatus: SurplusStatus) {
    setError(null);
    setNotice(null);
    setUpdatingId(id);
    try {
      const claimedBy = claimInputs[id]?.trim();
      await updateSurplusStatus(id, {
        status: nextStatus,
        ...((nextStatus === 'CLAIMED' || nextStatus === 'COLLECTED') && claimedBy
          ? { claimedBy }
          : {}),
      });
      setNotice(
        nextStatus === 'COLLECTED'
          ? 'Marked surplus listing as Collected.'
          : `Updated surplus listing status to ${nextStatus}.`
      );
      await loadSurplus();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthChange({ ...authStatus, authenticated: false });
        setShowPinGate(true);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to update status.');
      }
    } finally {
      setUpdatingId(null);
    }
  }

  function handleMarkCollectedClick(item: SurplusItem) {
    if (authStatus.authenticated) {
      void handleStatusUpdate(item.id, 'COLLECTED');
      return;
    }
    setError(null);
    setShowPinGate(true);
    setNotice(
      'Enter the Kitchen Admin PIN above (Demo PIN: 1234) to mark surplus food as collected.'
    );
    window.setTimeout(() => {
      pinGateRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  }

  async function handleDelete(id: string) {
    setError(null);
    setUpdatingId(id);
    try {
      await removeSurplusListing(id);
      await loadSurplus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete listing.');
    } finally {
      setUpdatingId(null);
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
            Live NGO & Shelter Donation Board · Safe Pickup Coordination
          </p>
          <h1 className="mt-1 text-3xl font-bold text-[#0B261A]">Surplus Food Rescue</h1>
          <p className="mt-1.5 text-sm text-[#4B6658] max-w-2xl">
            Public live board of unserved, hygienic hostel mess surplus available for timely NGO or
            community shelter pickup. Creation and status updates are PIN-protected.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {authStatus.authenticated ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ECF7F0] hover:bg-[#DDF1E4] text-[#143D2B] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock Admin Controls
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowPinGate((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              {showPinGate ? 'Hide Admin Login' : 'Kitchen Admin Controls'}
            </button>
          )}
        </div>
      </div>

      {/* Inline PIN gate when staff want to create/update listings */}
      {!authStatus.authenticated && showPinGate && (
        <div ref={pinGateRef}>
          <AdminPinGate
            title="Unlock Surplus Management"
            description="Enter your Kitchen Admin PIN to publish new surplus food alerts and update CLAIMED, COLLECTED, or EXPIRED statuses."
            authStatus={authStatus}
            onAuthenticated={(next) => {
              onAuthChange(next);
              setShowPinGate(false);
            }}
          />
        </div>
      )}

      {/* Admin Create Form */}
      {authStatus.authenticated && (
        <section className="bg-white border border-[#257550] rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E8F1EC]">
            <div>
              <h2 className="text-lg font-semibold text-[#102A1E]">Post Surplus Food Alert</h2>
              <p className="text-xs text-[#597466]">
                Broadcasts immediately to the live donation board for campus NGOs and shelters.
              </p>
            </div>
            <span className="text-xs font-mono text-[#257550]">Admin Unlocked</span>
          </div>

          <form onSubmit={handleCreate} className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <label htmlFor="surplus-item" className="block text-xs font-medium text-[#102A1E] mb-1">
                Food Item(s)
              </label>
              <input
                id="surplus-item"
                type="text"
                required
                maxLength={100}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g. Unserved Veg Pulao & Raita Trays"
                className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] text-sm text-[#102A1E]"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="surplus-kg" className="block text-xs font-medium text-[#102A1E] mb-1">
                Weight (kg)
              </label>
              <input
                id="surplus-kg"
                type="number"
                step="0.5"
                min="0.5"
                max="500"
                required
                value={quantityKg}
                onChange={(e) => setQuantityKg(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] font-mono text-sm text-[#102A1E]"
              />
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="surplus-deadline"
                className="block text-xs font-medium text-[#102A1E] mb-1"
              >
                Safe Pickup Deadline
              </label>
              <input
                id="surplus-deadline"
                type="datetime-local"
                required
                value={deadlineLocal}
                onChange={(e) => setDeadlineLocal(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] font-mono text-sm text-[#102A1E]"
              />
            </div>

            <div className="md:col-span-6">
              <label
                htmlFor="surplus-location"
                className="block text-xs font-medium text-[#102A1E] mb-1"
              >
                Pickup Location
              </label>
              <input
                id="surplus-location"
                type="text"
                required
                maxLength={120}
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] text-sm text-[#102A1E]"
              />
            </div>

            <div className="md:col-span-4">
              <label htmlFor="surplus-notes" className="block text-xs font-medium text-[#102A1E] mb-1">
                Storage / Packaging Notes (Optional)
              </label>
              <input
                id="surplus-notes"
                type="text"
                maxLength={200}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Sealed trays, pure veg, bring containers..."
                className="w-full px-3 py-2 rounded-lg border border-[#C6DAD0] text-sm text-[#102A1E]"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={creating}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {creating ? 'Posting...' : 'Publish'}
              </button>
            </div>
          </form>
        </section>
      )}

      {notice && (
        <div className="p-3.5 rounded-lg bg-[#F4FAF6] border border-[#9AD8B4] text-sm text-[#143D2B] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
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

      {/* Filter Bar & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EBF3EE] rounded-lg w-fit">
          {(['ALL', ...STATUS_OPTIONS] as Array<SurplusStatus | 'ALL'>).map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-[#143D2B] shadow-xs'
                    : 'text-[#4B6658] hover:text-[#143D2B]'
                }`}
              >
                {tab === 'ALL' ? `All (${items.length})` : tab}
              </button>
            );
          })}
        </div>

        <p className="text-xs font-mono tabular-nums text-[#3C5A4B]">
          Currently available for pickup: <strong className="text-[#143D2B]">{availableKg.toFixed(1)} kg</strong>
        </p>
      </div>

      {/* Live Donation Board Listings */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-28 rounded-xl bg-white border border-[#DCE8E1] animate-pulse" />
          <div className="h-28 rounded-xl bg-white border border-[#DCE8E1] animate-pulse" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-[#DCE8E1] rounded-xl p-10 text-center">
          <p className="text-base font-semibold text-[#102A1E]">
            No surplus food listings match this filter.
          </p>
          <p className="mt-1.5 text-sm text-[#597466]">
            {items.length === 0
              ? 'Kitchen staff can unlock Admin Controls above to post surplus trays, or seed the Demo dataset from the Kitchen Dashboard.'
              : 'Try switching to All to inspect claimed or collected food rescue logs.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const badge = getStatusBadgeMeta(item);
            const deadlineDate = new Date(item.deadlineIso);
            const isPast = deadlineDate.getTime() < Date.now();
            const isCollected = item.status === 'COLLECTED';
            const isPending = item.status === 'AVAILABLE' || item.status === 'CLAIMED';

            const pickupTimeLabel = isCollected
              ? item.pickupDisplayTime ||
                `Collected at ${new Date(item.updatedAt).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}`
              : item.pickupDisplayTime
                ? `Pickup by ${item.pickupDisplayTime}`
                : `Pickup by ${deadlineDate.toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}${isPast ? ' (Elapsed)' : ''}`;

            return (
              <article
                key={item.id}
                className={`rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 transition-colors ${
                  isCollected
                    ? 'bg-[#F4FAF6] border border-[#C8EAD5] border-l-4 border-l-[#15803D]'
                    : 'bg-white border border-[#DCE8E1]'
                }`}
              >
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border font-semibold ${badge.badgeClass}`}
                    >
                      {isCollected ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                      )}
                      {badge.label}
                    </span>
                    {item.isDemo && (
                      <span className="font-mono text-[#597466]">Sample Entry</span>
                    )}
                    {isCollected && (
                      <span className="font-medium text-[#15803D]">Donation Completed</span>
                    )}
                  </div>

                  <h3
                    className={`text-lg font-semibold ${
                      isCollected ? 'text-[#2D4B3B]' : 'text-[#102A1E]'
                    }`}
                  >
                    {item.itemName}{' '}
                    <span className="font-mono tabular-nums text-sm font-semibold text-[#143D2B]">
                      · {item.servingsLabel ? item.servingsLabel : `${item.quantityKg.toFixed(1)} kg`}
                    </span>
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#4B6658]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#257550] shrink-0" />
                      {item.pickupLocation}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono tabular-nums ${
                        isCollected ? 'text-[#15803D] font-medium' : ''
                      }`}
                    >
                      {isCollected ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-[#257550] shrink-0" />
                      )}
                      {pickupTimeLabel}
                    </span>
                  </div>

                  {item.notes && (
                    <p
                      className={`text-sm pt-1 ${
                        isCollected ? 'text-[#526D5E]' : 'text-[#4B6658]'
                      }`}
                    >
                      {item.notes}
                    </p>
                  )}
                </div>

                {/* Action Column: Copy WhatsApp Alert + Mark as Collected + Optional Admin Controls */}
                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0 pt-4 lg:pt-0 border-t lg:border-t-0 border-[#E8F1EC]">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyWhatsAppAlert(item)}
                      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                        copiedId === item.id
                          ? 'bg-[#143D2B] border-[#143D2B] text-white'
                          : 'bg-[#ECF7F0] hover:bg-[#DDF1E4] border-[#C8EAD5] text-[#143D2B]'
                      }`}
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                          Copy WhatsApp Alert
                        </>
                      )}
                    </button>

                    {isPending && (
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => handleMarkCollectedClick(item)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#143D2B] hover:bg-[#1B4D36] disabled:opacity-60 text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        {updatingId === item.id ? 'Updating...' : 'Mark as Collected'}
                      </button>
                    )}
                  </div>

                  {authStatus.authenticated && (
                    <>
                      {item.status === 'AVAILABLE' && (
                        <input
                          type="text"
                          placeholder="NGO / Shelter name (optional)"
                          value={claimInputs[item.id] ?? ''}
                          onChange={(e) =>
                            setClaimInputs((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="px-3 py-1.5 rounded-lg border border-[#C6DAD0] text-xs text-[#102A1E] w-full sm:w-52"
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {STATUS_OPTIONS.map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={updatingId === item.id || item.status === st}
                            onClick={() => void handleStatusUpdate(item.id, st)}
                            className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                              item.status === st
                                ? 'bg-[#143D2B] border-[#143D2B] text-white'
                                : 'bg-[#F7FAF8] border-[#DCE8E1] text-[#3C5A4B] hover:border-[#143D2B] hover:text-[#143D2B]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}

                        <button
                          type="button"
                          aria-label={`Delete ${item.itemName}`}
                          disabled={updatingId === item.id}
                          onClick={() => void handleDelete(item.id)}
                          className="p-1.5 rounded-md border border-[#DCE8E1] text-[#597466] hover:text-[#B91C1C] hover:border-[#FECACA] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
