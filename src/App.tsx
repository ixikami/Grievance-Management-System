import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { PortalShell, type PortalRoute } from './components/PortalShell.tsx';
import { StudentDashboard } from './components/StudentDashboard.tsx';
import { SubmitGrievanceForm } from './components/SubmitGrievanceForm.tsx';
import { MyGrievancesView } from './components/MyGrievancesView.tsx';
import { GrievanceDetailView } from './components/GrievanceDetailView.tsx';
import { StaffInboxView } from './components/StaffInboxView.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { FaqsView, HelplinesView, ProfileView } from './components/HelpAndProfileView.tsx';
import {
  findAuthorizedGrievanceByTrackingCode,
  listGrievancesForRole,
  listNotificationsForUser,
} from './lib/grievanceService.ts';
import type { AppNotification, Grievance } from './shared/types.ts';

function PortalRouter() {
  const {
    isAuthenticated,
    authReady,
    roleMismatch,
    clearRoleMismatch,
    logout,
    effectiveUid,
    effectiveRole,
  } = useAuth();

  const [inPortal, setInPortal] = useState(false);
  const [route, setRoute] = useState<PortalRoute>('dashboard');
  const [selectedGrievanceId, setSelectedGrievanceId] = useState<string | null>(null);
  const [pendingTrackCode, setPendingTrackCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('track');
  });

  const [grievances, setGrievances] = useState<Grievance[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const refreshPortalData = useCallback(async () => {
    if (!isAuthenticated || !effectiveUid) return;
    setLoadingData(true);
    try {
      const [gList, nList] = await Promise.all([
        listGrievancesForRole(effectiveUid, effectiveRole),
        listNotificationsForUser(effectiveUid),
      ]);
      setGrievances(gList);
      setNotifications(nList);
    } catch (err) {
      console.error('Portal refresh error:', err);
    } finally {
      setLoadingData(false);
    }
  }, [isAuthenticated, effectiveUid, effectiveRole]);

  useEffect(() => {
    if (isAuthenticated && effectiveUid) {
      setInPortal(true);
      void refreshPortalData();
    } else if (authReady && !isAuthenticated) {
      setInPortal(false);
      setGrievances([]);
      setNotifications([]);
    }
  }, [isAuthenticated, effectiveUid, authReady, refreshPortalData]);

  // Reset default route when switching Demo Persona or role
  useEffect(() => {
    if (effectiveRole === 'STAFF') {
      setRoute('staff-inbox');
    } else {
      setRoute('dashboard');
    }
    setSelectedGrievanceId(null);
  }, [effectiveRole, effectiveUid]);

  // Resolve ?track=GLA-2026-0001 only after login & authorization check
  useEffect(() => {
    if (!isAuthenticated || !effectiveUid || !pendingTrackCode) return;
    findAuthorizedGrievanceByTrackingCode(pendingTrackCode, effectiveUid, effectiveRole)
      .then((found) => {
        if (found) {
          setSelectedGrievanceId(found.id);
          setRoute('detail');
          setInPortal(true);
        }
      })
      .finally(() => {
        setPendingTrackCode(null);
        window.history.replaceState({}, '', window.location.pathname);
      });
  }, [isAuthenticated, effectiveUid, effectiveRole, pendingTrackCode]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090E1A]">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Initializing GLA University Grievance Portal...
        </div>
      </div>
    );
  }

  if (isAuthenticated && roleMismatch) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-6 py-12 dark:bg-[#090E1A]">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Portal Role Verification Required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            You signed in as{' '}
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
              {roleMismatch.email}
            </span>
            , whose verified account role is{' '}
            <span className="font-semibold text-[#0F2A56] dark:text-teal-400">
              {roleMismatch.actualRole}
            </span>
            . This account is not authorized for the{' '}
            <span className="font-semibold">{roleMismatch.intendedRole}</span> portal.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Staff and Admin access must be assigned by the GLA University Grievance Cell Administrator.
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                clearRoleMismatch();
                setInPortal(true);
              }}
              className="w-full rounded-lg bg-[#0F2A56] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap"
            >
              Open My {roleMismatch.actualRole} Portal
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                setInPortal(false);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !inPortal) {
    return (
      <LandingPage
        pendingTrackingCode={pendingTrackCode}
        onEnterPortal={(initialView) => {
          setInPortal(true);
          if (initialView) setRoute(initialView);
        }}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  function openGrievance(id: string) {
    setSelectedGrievanceId(id);
    setRoute('detail');
  }

  const breadcrumbMap: Record<PortalRoute, string> = {
    dashboard: effectiveRole === 'ADMIN' ? 'Admin Control Center' : 'Student Dashboard',
    submit: 'Submit Grievance',
    grievances: 'My Grievances',
    detail: 'Grievance Details & Timeline',
    'staff-inbox': 'Staff Inbox',
    'staff-pending': 'Pending Cases',
    'staff-resolved': 'Resolved Cases',
    'admin-all': 'All Grievances',
    'admin-assignments': 'Assignments & Escalations',
    'admin-analytics': 'Analytics & Recurring Issues',
    'admin-users': 'Users & Staff Directory',
    'admin-categories': 'Categories & SLA Settings',
    'admin-audits': 'Audit Logs',
    notifications: 'Notifications',
    faqs: 'FAQs & Policy Assistant',
    helplines: 'Campus Helplines',
    profile: 'Account Profile',
  };

  return (
    <PortalShell
      activeRoute={route}
      onNavigate={(next) => {
        setRoute(next);
        if (next !== 'detail') setSelectedGrievanceId(null);
        if (
          next === 'dashboard' ||
          next === 'grievances' ||
          next === 'staff-inbox' ||
          next === 'staff-pending' ||
          next === 'staff-resolved' ||
          next === 'admin-all' ||
          next === 'admin-assignments' ||
          next === 'admin-analytics' ||
          next === 'notifications'
        ) {
          void refreshPortalData();
        }
      }}
      onGoHome={() => setInPortal(false)}
      unreadNotifications={unreadCount}
      breadcrumb={breadcrumbMap[route]}
    >
      {route === 'detail' && selectedGrievanceId ? (
        <GrievanceDetailView
          grievanceId={selectedGrievanceId}
          onBack={() =>
            setRoute(
              effectiveRole === 'ADMIN'
                ? 'admin-all'
                : effectiveRole === 'STAFF'
                  ? 'staff-inbox'
                  : 'grievances'
            )
          }
          onRefreshList={refreshPortalData}
        />
      ) : route === 'notifications' ? (
        <NotificationsView
          notifications={notifications}
          onRefresh={refreshPortalData}
          onOpenGrievance={openGrievance}
        />
      ) : route === 'faqs' ? (
        <FaqsView />
      ) : route === 'helplines' ? (
        <HelplinesView />
      ) : route === 'profile' ? (
        <ProfileView />
      ) : effectiveRole === 'ADMIN' ? (
        <AdminConsoleView
          section={
            route === 'admin-all'
              ? 'all'
              : route === 'admin-assignments'
                ? 'assignments'
                : route === 'admin-analytics'
                  ? 'analytics'
                  : route === 'admin-users'
                    ? 'users'
                    : route === 'admin-categories'
                      ? 'categories'
                      : route === 'admin-audits'
                        ? 'audits'
                        : 'overview'
          }
          grievances={grievances}
          loading={loadingData}
          onRefresh={refreshPortalData}
          onViewDetail={openGrievance}
        />
      ) : effectiveRole === 'STAFF' ? (
        <StaffInboxView
          grievances={grievances}
          loading={loadingData}
          initialFilter={
            route === 'staff-pending'
              ? 'pending'
              : route === 'staff-resolved'
                ? 'resolved'
                : 'all'
          }
          onRefresh={refreshPortalData}
        />
      ) : route === 'submit' ? (
        <SubmitGrievanceForm
          onSubmitted={() => {
            void refreshPortalData();
          }}
          onViewGrievance={(id) => {
            void refreshPortalData();
            openGrievance(id);
          }}
          onBackToDashboard={() => {
            void refreshPortalData();
            setRoute('dashboard');
          }}
        />
      ) : route === 'grievances' ? (
        <MyGrievancesView
          grievances={grievances}
          loading={loadingData}
          onViewDetails={openGrievance}
          onSubmitNew={() => setRoute('submit')}
        />
      ) : (
        <StudentDashboard
          grievances={grievances}
          notifications={notifications}
          loading={loadingData}
          onSubmitNew={() => setRoute('submit')}
          onViewGrievance={openGrievance}
          onViewAll={() => setRoute('grievances')}
          onViewNotifications={() => setRoute('notifications')}
        />
      )}
    </PortalShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PortalRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
