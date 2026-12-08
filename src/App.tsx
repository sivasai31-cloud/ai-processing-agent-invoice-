/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogle,
  signOutAccount,
  testConnection,
} from './services/firebase';
import {
  deleteInvoiceFromFirestore,
  fetchUserInvoices,
  loadLocalLiveInvoices,
  loadWorkspaceSettings,
  saveInvoiceToFirestore,
  saveLocalLiveInvoices,
  saveWorkspaceSettings,
} from './services/invoiceStorage';
import { buildDemoWorkspaceInvoices } from './shared/sampleInvoices';
import type { InvoiceAuditRecord, WorkspaceSettings } from './shared/types';
import { DashboardLayout, type DashboardRoute } from './components/DashboardLayout';
import { LandingPage } from './components/LandingPage';
import { OverviewView } from './components/OverviewView';
import { ProcessInvoiceView } from './components/ProcessInvoiceView';
import { InvoiceHistoryView } from './components/InvoiceHistoryView';
import { ValidationResultsView } from './components/ValidationResultsView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { DocumentAnalysisView } from './components/DocumentAnalysisView';
import { LiveTranslationView } from './components/LiveTranslationView';
import { ErrorBoundary } from './components/ErrorBoundary';

function AppShell() {
  const prefersReducedMotion = useReducedMotion();
  const initialAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [inDashboard, setInDashboard] = useState(initialAutostart);
  const [route, setRoute] = useState<DashboardRoute>('overview');
  const [workspaceMode, setWorkspaceMode] = useState<'live' | 'demo'>('live');

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  const [liveInvoices, setLiveInvoices] = useState<InvoiceAuditRecord[]>(() =>
    loadLocalLiveInvoices()
  );
  const [demoInvoices, setDemoInvoices] = useState<InvoiceAuditRecord[]>(() =>
    buildDemoWorkspaceInvoices()
  );
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettings>(() =>
    loadWorkspaceSettings()
  );
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const remote = await fetchUserInvoices(nextUser.uid);
          setLiveInvoices(remote);
        } catch (err) {
          setBannerNotice(
            err instanceof Error
              ? 'Unable to sync cloud invoices; showing local session records.'
              : 'Cloud sync unavailable.'
          );
        }
      } else {
        setLiveInvoices(loadLocalLiveInvoices());
      }
    });
    return unsub;
  }, []);

  const activeRecords = workspaceMode === 'demo' ? demoInvoices : liveInvoices;
  const activeSelectedReport =
    activeRecords.find((r) => r.id === selectedReportId) ?? activeRecords[0] ?? null;

  const handleSignIn = async () => {
    setAuthLoading(true);
    setBannerNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setBannerNotice(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    setLiveInvoices(loadLocalLiveInvoices());
  };

  const handleProcessComplete = async (
    record: InvoiceAuditRecord,
    targetWorkspace: 'live' | 'demo'
  ) => {
    setWorkspaceMode(targetWorkspace);
    setSelectedReportId(record.id);
    setRoute('reports');

    if (targetWorkspace === 'demo') {
      setDemoInvoices((prev) => [record, ...prev]);
    } else {
      const nextLive = [record, ...liveInvoices];
      setLiveInvoices(nextLive);
      saveLocalLiveInvoices(nextLive);
      if (authReady && user) {
        try {
          await saveInvoiceToFirestore(record);
        } catch {
          setBannerNotice('Saved locally; cloud Firestore sync failed.');
        }
      }
    }
  };

  const handleUpdateRecord = async (updated: InvoiceAuditRecord) => {
    if (updated.workspace_mode === 'demo') {
      setDemoInvoices((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } else {
      const nextLive = liveInvoices.map((r) => (r.id === updated.id ? updated : r));
      setLiveInvoices(nextLive);
      saveLocalLiveInvoices(nextLive);
      if (authReady && user) {
        try {
          await saveInvoiceToFirestore(updated);
        } catch {
          setBannerNotice('Updated locally; cloud Firestore sync failed.');
        }
      }
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (workspaceMode === 'demo') {
      setDemoInvoices((prev) => prev.filter((r) => r.id !== id));
    } else {
      const nextLive = liveInvoices.filter((r) => r.id !== id);
      setLiveInvoices(nextLive);
      saveLocalLiveInvoices(nextLive);
      if (authReady && user) {
        await deleteInvoiceFromFirestore(id);
      }
    }
    if (selectedReportId === id) {
      setSelectedReportId(null);
    }
  };

  const handleUpdateSettings = (next: WorkspaceSettings) => {
    setSettings(next);
    saveWorkspaceSettings(next);
  };

  const enterDashboard = (initialRoute: DashboardRoute) => {
    setRoute(initialRoute);
    setInDashboard(true);
  };

  const transitionProps = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0.22 },
      };

  return (
    <AnimatePresence mode="wait">
      {!inDashboard ? (
        <motion.div key="landing" {...transitionProps}>
          <LandingPage
            onStartProcessing={() => enterDashboard('process')}
            onOpenDashboard={() => enterDashboard('overview')}
            onSelectFeature={(targetRoute) => enterDashboard(targetRoute)}
          />
        </motion.div>
      ) : (
        <motion.div key="dashboard" {...transitionProps}>
          <DashboardLayout
            activeRoute={route}
            onNavigate={setRoute}
            onBackToLanding={() => setInDashboard(false)}
            workspaceMode={workspaceMode}
            onToggleWorkspaceMode={(mode) => {
              setWorkspaceMode(mode);
              setSelectedReportId(null);
            }}
            user={user}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            authLoading={authLoading}
          >
            {bannerNotice && (
              <div className="mb-4 p-3 rounded-lg border border-[#D5FF32]/35 bg-[#11130F] text-xs text-[#F7F8F5] flex items-center justify-between gap-2">
                <span>{bannerNotice}</span>
                <button
                  type="button"
                  onClick={() => setBannerNotice(null)}
                  className="text-[#D5FF32] underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {route === 'overview' && (
              <OverviewView
                records={activeRecords}
                workspaceMode={workspaceMode}
                onOpenReport={(rec) => {
                  setSelectedReportId(rec.id);
                  setRoute('reports');
                }}
                onGoToProcess={() => setRoute('process')}
                onSwitchToDemo={() => setWorkspaceMode('demo')}
              />
            )}

            {route === 'process' && (
              <ProcessInvoiceView
                existingInvoices={liveInvoices}
                demoInvoices={demoInvoices}
                settings={settings}
                onComplete={handleProcessComplete}
              />
            )}

            {route === 'history' && (
              <InvoiceHistoryView
                records={activeRecords}
                onOpenReport={(rec) => {
                  setSelectedReportId(rec.id);
                  setRoute('reports');
                }}
                onDeleteRecord={handleDeleteRecord}
                onGoToProcess={() => setRoute('process')}
              />
            )}

            {route === 'reports' && (
              <ValidationResultsView
                record={activeSelectedReport}
                existingInvoices={activeRecords}
                settings={settings}
                onUpdateRecord={handleUpdateRecord}
                onGoToProcess={() => setRoute('process')}
              />
            )}

            {route === 'analytics' && (
              <AnalyticsView
                records={activeRecords}
                workspaceMode={workspaceMode}
                onGoToProcess={() => setRoute('process')}
              />
            )}

            {route === 'analyze' && <DocumentAnalysisView />}

            {route === 'translate' && <LiveTranslationView />}

            {route === 'settings' && (
              <SettingsView
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                user={user}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onResetDemo={() => {
                  setDemoInvoices(buildDemoWorkspaceInvoices());
                  setWorkspaceMode('demo');
                }}
                onClearLocalLive={() => {
                  saveLocalLiveInvoices([]);
                  if (!user) setLiveInvoices([]);
                }}
              />
            )}
          </DashboardLayout>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
