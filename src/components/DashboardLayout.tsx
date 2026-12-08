import { useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileSpreadsheet,
  History,
  Languages,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Settings as SettingsIcon,
  X,
} from 'lucide-react';

export type DashboardRoute =
  | 'overview'
  | 'process'
  | 'history'
  | 'reports'
  | 'analytics'
  | 'analyze'
  | 'translate'
  | 'settings';

const NAV_ITEMS: Array<{
  id: DashboardRoute;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'process', label: 'Process Invoice', icon: FilePlus2 },
  { id: 'history', label: 'Invoice History', icon: History },
  { id: 'reports', label: 'Validation Reports', icon: CheckSquare },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'analyze', label: 'Analyze Docs', icon: FileSpreadsheet },
  { id: 'translate', label: 'Live Translation', icon: Languages },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export function DashboardLayout({
  activeRoute,
  onNavigate,
  onBackToLanding,
  workspaceMode,
  onToggleWorkspaceMode,
  user,
  onSignIn,
  onSignOut,
  authLoading,
  children,
}: {
  activeRoute: DashboardRoute;
  onNavigate: (route: DashboardRoute) => void;
  onBackToLanding: () => void;
  workspaceMode: 'live' | 'demo';
  onToggleWorkspaceMode: (mode: 'live' | 'demo') => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  authLoading: boolean;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeRoute)?.label ?? 'Overview';

  const SidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-[#0C0E0A] border-r border-white/[0.08]">
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.08]">
        {(!collapsed || isMobile) && (
          <button
            type="button"
            onClick={onBackToLanding}
            className="font-display text-base font-extrabold tracking-tight text-[#F7F8F5] hover:text-[#D5FF32] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            VERIFLOW AI
          </button>
        )}
        {!isMobile ? (
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-[#A1A69C] hover:text-[#F7F8F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-md text-[#A1A69C] hover:text-[#F7F8F5] cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <nav aria-label="Dashboard navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                if (isMobile) setMobileMenuOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D5FF32] ${
                isActive
                  ? 'bg-[#D5FF32]/12 text-[#D5FF32] border border-[#D5FF32]/35'
                  : 'text-[#A1A69C] hover:text-[#F7F8F5] hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {(!collapsed || isMobile) && <span>{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Account / Sync Footer inside Sidebar */}
      <div className="p-3 border-t border-white/[0.08]">
        {user ? (
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            {(!collapsed || isMobile) && (
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F7F8F5] truncate">
                  {user.displayName || 'Signed In'}
                </div>
                <div className="text-[11px] text-[#A1A69C] truncate">{user.email}</div>
              </div>
            )}
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="p-1.5 rounded-md text-[#A1A69C] hover:text-[#F7F8F5] hover:bg-white/[0.06] shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authLoading}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-white/[0.12] bg-[#11130F] text-xs font-medium text-[#F7F8F5] hover:border-[#D5FF32]/40 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {(!collapsed || isMobile) && (
              <span>{authLoading ? 'Connecting...' : 'Sign in with Google'}</span>
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#090B08] text-[#F7F8F5] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{SidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{SidebarContent(true)}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b border-white/[0.08] bg-[#090B08]/95 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-white/[0.1] text-[#A1A69C] hover:text-[#F7F8F5] cursor-pointer"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#A1A69C] hidden sm:inline">Workspace</span>
              <span className="text-[#6E736A] hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-[#F7F8F5] truncate">{activeLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              role="group"
              aria-label="Workspace mode"
              className="flex items-center p-1 rounded-lg bg-[#11130F] border border-white/[0.09]"
            >
              <button
                type="button"
                onClick={() => onToggleWorkspaceMode('live')}
                aria-label="Live Workspace"
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  workspaceMode === 'live'
                    ? 'bg-[#D5FF32] text-[#090B08] font-bold'
                    : 'text-[#A1A69C] hover:text-[#F7F8F5]'
                }`}
              >
                <span className="sm:hidden">Live</span>
                <span className="hidden sm:inline">Live Workspace</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleWorkspaceMode('demo')}
                aria-label="Demo Workspace"
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  workspaceMode === 'demo'
                    ? 'bg-[#F7F8F5] text-[#090B08] font-bold'
                    : 'text-[#A1A69C] hover:text-[#F7F8F5]'
                }`}
              >
                <span className="sm:hidden">Demo</span>
                <span className="hidden sm:inline">Demo Workspace</span>
              </button>
            </div>

            {activeRoute !== 'process' && (
              <button
                type="button"
                onClick={() => onNavigate('process')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-bold hover:bg-[#E2FF66] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Process Invoice</span>
              </button>
            )}
          </div>
        </header>

        {workspaceMode === 'demo' && (
          <div className="px-4 sm:px-6 py-2 border-b border-white/[0.12] bg-[#11130F] flex flex-wrap items-center justify-between gap-2 text-xs text-[#D4D6D0]">
            <span>
              Viewing isolated <strong className="text-[#F7F8F5]">Demo Workspace</strong> records.
              Sample data is strictly separated from your Live Workspace uploads.
            </span>
            <button
              type="button"
              onClick={() => onToggleWorkspaceMode('live')}
              className="font-semibold text-[#D5FF32] underline underline-offset-2 hover:text-white cursor-pointer"
            >
              Switch to Live Workspace
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
