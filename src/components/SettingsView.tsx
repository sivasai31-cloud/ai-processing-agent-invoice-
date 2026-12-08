import type { User } from 'firebase/auth';
import { CheckCircle2, RotateCcw, Shield } from 'lucide-react';
import { DEFAULT_WORKSPACE_SETTINGS, type WorkspaceSettings } from '../shared/types';

export function SettingsView({
  settings,
  onUpdateSettings,
  user,
  onSignIn,
  onSignOut,
  onResetDemo,
  onClearLocalLive,
}: {
  settings: WorkspaceSettings;
  onUpdateSettings: (next: WorkspaceSettings) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onResetDemo: () => void;
  onClearLocalLive: () => void;
}) {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[#F7F8F5]">
          Audit Engine & Workspace Settings
        </h2>
        <p className="text-sm text-[#A1ABA5] mt-1">
          Configure deterministic validation thresholds, Indian GST strictness, and account
          persistence.
        </p>
      </div>

      {/* Deterministic Validation Rules */}
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
            Deterministic Validation Thresholds
          </h3>
          <button
            type="button"
            onClick={() => onUpdateSettings(DEFAULT_WORKSPACE_SETTINGS)}
            className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F7F8F5] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset defaults</span>
          </button>
        </div>

        <div className="space-y-4">
          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#F7F8F5]">Strict Indian GST Validation</div>
              <div className="text-xs text-[#9CA3AF]">
                Flag missing Vendor GSTINs and verify 15-character format & MOD-36 checksum locally.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.strictGstValidation}
              onChange={(e) =>
                onUpdateSettings({ ...settings, strictGstValidation: e.target.checked })
              }
              className="mt-1 h-4 w-4 accent-[#D5FF32]"
            />
          </label>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#F7F8F5]">Duplicate Invoice Detection</div>
              <div className="text-xs text-[#9CA3AF]">
                Compare invoice number, vendor identity, date, and grand total against workspace
                history.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.duplicateCheckEnabled}
              onChange={(e) =>
                onUpdateSettings({ ...settings, duplicateCheckEnabled: e.target.checked })
              }
              className="mt-1 h-4 w-4 accent-[#D5FF32]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label
                htmlFor="setting-threshold-inr"
                className="block text-xs font-medium text-[#A1ABA5] mb-1.5"
              >
                High-Value Anomaly Threshold (INR)
              </label>
              <input
                id="setting-threshold-inr"
                type="number"
                value={settings.highValueThresholdInr}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    highValueThresholdInr: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#090B0A] border border-white/[0.1] font-mono text-xs text-[#F7F8F5] tabular-nums focus:outline-none focus:border-[#D5FF32]"
              />
            </div>

            <div>
              <label
                htmlFor="setting-confidence"
                className="block text-xs font-medium text-[#A1ABA5] mb-1.5"
              >
                Human Review Confidence Cutoff (0.50 – 0.95)
              </label>
              <input
                id="setting-confidence"
                type="number"
                step="0.05"
                min="0.5"
                max="0.95"
                value={settings.lowConfidenceThreshold}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    lowConfidenceThreshold: Math.min(0.95, Math.max(0.5, Number(e.target.value) || 0.75)),
                  })
                }
                className="w-full px-3 py-2 rounded-lg bg-[#090B0A] border border-white/[0.1] font-mono text-xs text-[#F7F8F5] tabular-nums focus:outline-none focus:border-[#D5FF32]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Account & Storage Management */}
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
          <Shield className="w-4 h-4 text-[#D5FF32]" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
            Account & Cloud Persistence
          </h3>
        </div>

        {user ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-[#0D0F0B] border border-white/[0.06]">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#D5FF32] shrink-0" aria-hidden="true" />
              <div className="text-xs">
                <div className="font-medium text-[#F7F8F5]">
                  Connected as {user.displayName || user.email}
                </div>
                <div className="text-[#9CA3AF]">
                  Live Workspace invoices sync privately to your Firestore account.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="px-3 py-1.5 rounded-lg border border-white/[0.12] text-xs font-medium text-[#F7F8F5] hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-[#0D0F0B] border border-white/[0.06]">
            <div className="text-xs text-[#A1ABA5]">
              Sign in with Google to sync your Live Workspace invoice history across sessions via
              Firestore. Without sign-in, records persist locally in your browser.
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-semibold hover:bg-[#E2FF66] cursor-pointer shrink-0"
            >
              Sign in with Google
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onResetDemo}
            className="px-3.5 py-2 rounded-lg border border-white/[0.12] bg-[#171A14] text-xs font-medium text-[#F7F8F5] hover:bg-white/[0.08] cursor-pointer"
          >
            Restore Default Demo Records
          </button>
          <button
            type="button"
            onClick={onClearLocalLive}
            className="px-3.5 py-2 rounded-lg border border-white/[0.2] bg-white/[0.06] text-xs font-medium text-[#F7F8F5] hover:bg-white/[0.12] cursor-pointer"
          >
            Clear Local Browser Cache
          </button>
        </div>
      </div>
    </div>
  );
}
