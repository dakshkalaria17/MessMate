import { useState, type FormEvent } from 'react';
import { Lock, KeyRound, ShieldCheck } from 'lucide-react';
import { loginAdminPin, setupAdminPin, ApiError } from '../lib/api.ts';
import type { AdminAuthStatus } from '../shared/types.ts';

interface AdminPinGateProps {
  title: string;
  description: string;
  authStatus: AdminAuthStatus;
  onAuthenticated: (nextStatus: AdminAuthStatus) => void;
}

export function AdminPinGate({
  title,
  description,
  authStatus,
  onAuthenticated,
}: AdminPinGateProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSetupMode = authStatus.requiresSetup;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = pin.trim();
    if (trimmed.length < 4 || trimmed.length > 12) {
      setError('Enter a PIN between 4 and 12 characters.');
      return;
    }

    if (isSetupMode && trimmed !== confirmPin.trim()) {
      setError('PIN entries do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = isSetupMode ? await setupAdminPin(trimmed) : await loginAdminPin(trimmed);
      setPin('');
      setConfirmPin('');
      onAuthenticated(res.auth);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to verify PIN right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto my-8 bg-white border border-[#DCE8E1] rounded-xl p-8">
      <div className="flex items-center gap-3 text-[#143D2B] mb-4">
        <div className="w-10 h-10 rounded-lg bg-[#ECF7F0] flex items-center justify-center shrink-0">
          {isSetupMode ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
        </div>
        <div>
          <h2 className="text-xl font-semibold text-[#102A1E]">
            {isSetupMode ? 'Set First-Run Kitchen Admin PIN' : title}
          </h2>
          <p className="text-xs text-[#597466]">
            {isSetupMode
              ? 'Server-side PIN protection · HttpOnly signed session cookie'
              : 'PIN verified strictly on the server · HttpOnly signed session cookie'}
          </p>
        </div>
      </div>

      <p className="text-sm text-[#4B6658] leading-relaxed mb-6">
        {isSetupMode
          ? 'No ADMIN_PIN environment secret is set on this server yet. Choose a 4–12 character Kitchen Admin PIN now to lock admin controls. You can override this anytime by setting ADMIN_PIN in Settings > Secrets or .env.'
          : description}
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="admin-pin-input" className="block text-sm font-medium text-[#102A1E] mb-1.5">
            {isSetupMode ? 'Choose Kitchen Admin PIN (4–12 characters)' : 'Kitchen Admin PIN'}
          </label>
          <input
            id="admin-pin-input"
            type="password"
            autoComplete={isSetupMode ? 'new-password' : 'current-password'}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter 4–12 character PIN"
            maxLength={12}
            required
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#C6DAD0] bg-white text-[#102A1E] font-mono text-sm placeholder:font-sans placeholder:text-[#7D988A] focus:border-[#143D2B]"
          />
          <p className="mt-1.5 text-xs text-neutral-500">Judge Demo PIN: 1234</p>
        </div>

        {isSetupMode && (
          <div>
            <label
              htmlFor="admin-pin-confirm"
              className="block text-sm font-medium text-[#102A1E] mb-1.5"
            >
              Confirm Kitchen Admin PIN
            </label>
            <input
              id="admin-pin-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              placeholder="Re-enter PIN"
              maxLength={12}
              required
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#C6DAD0] bg-white text-[#102A1E] font-mono text-sm placeholder:font-sans placeholder:text-[#7D988A] focus:border-[#143D2B]"
            />
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-lg bg-[#143D2B] hover:bg-[#1B4D36] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {submitting
            ? isSetupMode
              ? 'Saving PIN...'
              : 'Verifying PIN...'
            : isSetupMode
              ? 'Save PIN & Unlock Admin'
              : 'Unlock Admin Session'}
        </button>
      </form>

      <div className="mt-5 pt-4 border-t border-[#E8F1EC] flex items-start gap-2.5 text-xs text-[#597466]">
        <ShieldCheck className="w-4 h-4 text-[#257550] shrink-0 mt-0.5" />
        <span>
          Protected endpoints under <code className="font-mono">/api/admin/*</code> validate an
          HMAC-signed <code className="font-mono">HttpOnly</code> cookie on every request.
        </span>
      </div>
    </div>
  );
}
