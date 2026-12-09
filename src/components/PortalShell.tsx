import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  ClipboardList,
  FilePlus2,
  FolderCog,
  HelpCircle,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  ScrollText,
  ShieldCheck,
  Sun,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { t } from '../shared/i18n.ts';

export type PortalRoute =
  | 'dashboard'
  | 'submit'
  | 'grievances'
  | 'detail'
  | 'staff-inbox'
  | 'staff-pending'
  | 'staff-resolved'
  | 'admin-all'
  | 'admin-assignments'
  | 'admin-analytics'
  | 'admin-users'
  | 'admin-categories'
  | 'admin-audits'
  | 'notifications'
  | 'faqs'
  | 'helplines'
  | 'profile';

interface PortalShellProps {
  activeRoute: PortalRoute;
  onNavigate: (route: PortalRoute) => void;
  onGoHome: () => void;
  unreadNotifications: number;
  breadcrumb: string;
  children: React.ReactNode;
}

export function PortalShell({
  activeRoute,
  onNavigate,
  onGoHome,
  unreadNotifications,
  breadcrumb,
  children,
}: PortalShellProps) {
  const {
    effectiveRole,
    effectiveName,
    effectiveEmail,
    config,
    demoPersonas,
    activePersona,
    switchDemoPersona,
    theme,
    toggleTheme,
    language,
    setLanguage,
    logout,
  } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);

  const studentNav: { route: PortalRoute; label: string; icon: React.ReactNode }[] = [
    { route: 'dashboard', label: t(language, 'dashboard'), icon: <LayoutDashboard className="h-4 w-4" /> },
    { route: 'submit', label: t(language, 'submitGrievance'), icon: <FilePlus2 className="h-4 w-4" /> },
    { route: 'grievances', label: t(language, 'myGrievances'), icon: <ClipboardList className="h-4 w-4" /> },
    { route: 'notifications', label: t(language, 'notifications'), icon: <Bell className="h-4 w-4" /> },
    { route: 'faqs', label: t(language, 'faqsTab'), icon: <HelpCircle className="h-4 w-4" /> },
    { route: 'helplines', label: t(language, 'helplinesTab'), icon: <PhoneCall className="h-4 w-4" /> },
    { route: 'profile', label: t(language, 'profile'), icon: <UserCircle className="h-4 w-4" /> },
  ];

  const staffNav: { route: PortalRoute; label: string; icon: React.ReactNode }[] = [
    { route: 'staff-inbox', label: t(language, 'staffInbox'), icon: <Inbox className="h-4 w-4" /> },
    { route: 'staff-pending', label: 'Pending Cases', icon: <ClipboardList className="h-4 w-4" /> },
    { route: 'staff-resolved', label: 'Resolved Cases', icon: <ShieldCheck className="h-4 w-4" /> },
    { route: 'notifications', label: t(language, 'notifications'), icon: <Bell className="h-4 w-4" /> },
    { route: 'faqs', label: t(language, 'faqsTab'), icon: <HelpCircle className="h-4 w-4" /> },
    { route: 'helplines', label: t(language, 'helplinesTab'), icon: <PhoneCall className="h-4 w-4" /> },
    { route: 'profile', label: t(language, 'profile'), icon: <UserCircle className="h-4 w-4" /> },
  ];

  const adminNav: { route: PortalRoute; label: string; icon: React.ReactNode }[] = [
    { route: 'dashboard', label: t(language, 'adminOverview'), icon: <LayoutDashboard className="h-4 w-4" /> },
    { route: 'admin-all', label: 'All Grievances', icon: <ClipboardList className="h-4 w-4" /> },
    { route: 'admin-assignments', label: 'Assignments', icon: <Inbox className="h-4 w-4" /> },
    { route: 'admin-analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { route: 'admin-users', label: t(language, 'userDirectory'), icon: <Users className="h-4 w-4" /> },
    { route: 'admin-categories', label: t(language, 'categoriesSla'), icon: <FolderCog className="h-4 w-4" /> },
    { route: 'admin-audits', label: t(language, 'auditLogs'), icon: <ScrollText className="h-4 w-4" /> },
    { route: 'notifications', label: t(language, 'notifications'), icon: <Bell className="h-4 w-4" /> },
    { route: 'faqs', label: t(language, 'faqsTab'), icon: <HelpCircle className="h-4 w-4" /> },
    { route: 'helplines', label: t(language, 'helplinesTab'), icon: <PhoneCall className="h-4 w-4" /> },
    { route: 'profile', label: t(language, 'profile'), icon: <UserCircle className="h-4 w-4" /> },
  ];

  const navItems =
    effectiveRole === 'ADMIN'
      ? adminNav
      : effectiveRole === 'STAFF'
        ? staffNav
        : studentNav;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#0D1424] border-r border-slate-200 dark:border-slate-800">
      <div>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onGoHome}
            className="text-left text-base font-bold tracking-tight text-[#0F2A56] dark:text-white"
          >
            GLA Grievance Cell
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-slate-500 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1 p-3">
          {navItems.map((item) => {
            const isActive =
              activeRoute === item.route ||
              (activeRoute === 'detail' &&
                (item.route === 'grievances' ||
                  item.route === 'staff-inbox' ||
                  item.route === 'admin-all'));
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => {
                  onNavigate(item.route);
                  setMobileOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0F2A56] text-white dark:bg-teal-600 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.route === 'notifications' && unreadNotifications > 0 && (
                  <span className="font-mono-tabular rounded-md bg-teal-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800 space-y-3">
        {config.demoMode && demoPersonas.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <label
              htmlFor="demo-persona-select"
              className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400"
            >
              Demo Mode Persona
            </label>
            <select
              id="demo-persona-select"
              value={activePersona?.id || 'admin'}
              onChange={(e) => switchDemoPersona(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {demoPersonas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="px-1">
          <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {effectiveName}
          </div>
          <div className="truncate text-xs text-slate-500 dark:text-slate-400">
            {effectiveEmail} · {effectiveRole}
          </div>
        </div>

        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090E1A] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#0B1120]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate text-sm font-medium text-slate-600 dark:text-slate-300">
              <span>GLA Portal</span>
              <span className="mx-2 text-slate-400">/</span>
              <span className="font-semibold text-slate-900 dark:text-white">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'hi' : 'en')}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {language === 'en' ? 'EN' : 'हिंदी'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Light or Dark mode"
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            {effectiveRole === 'STUDENT' && activeRoute !== 'submit' && (
              <button
                type="button"
                onClick={() => onNavigate('submit')}
                className="rounded-lg bg-[#0F2A56] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap"
              >
                Submit Grievance
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-5 sm:p-7">{children}</main>
      </div>
    </div>
  );
}
