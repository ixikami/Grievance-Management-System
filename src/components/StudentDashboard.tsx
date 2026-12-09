import React from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  Eye,
  FilePlus2,
  FileText,
  ArrowRight,
} from 'lucide-react';
import type { AppNotification, Grievance } from '../shared/types.ts';
import { isGrievanceOverdue } from '../shared/validation.ts';
import { PriorityIndicator, StatusIndicator } from './StatusVisuals.tsx';

interface StudentDashboardProps {
  grievances: Grievance[];
  notifications: AppNotification[];
  loading: boolean;
  onSubmitNew: () => void;
  onViewGrievance: (id: string) => void;
  onViewAll: () => void;
  onViewNotifications: () => void;
}

export function StudentDashboard({
  grievances,
  notifications,
  loading,
  onSubmitNew,
  onViewGrievance,
  onViewAll,
  onViewNotifications,
}: StudentDashboardProps) {
  const total = grievances.length;
  const pending = grievances.filter((g) =>
    ['SUBMITTED', 'ACKNOWLEDGED', 'ASSIGNED', 'REOPENED'].includes(g.status)
  ).length;
  const underReview = grievances.filter((g) =>
    ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_STUDENT'].includes(g.status)
  ).length;
  const resolved = grievances.filter((g) =>
    ['RESOLVED', 'CLOSED'].includes(g.status)
  ).length;

  const recent = grievances.slice(0, 5);
  const unreadNotifications = notifications.filter((n) => !n.isRead).slice(0, 4);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Student Grievance Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track submitted complaints, respond to staff queries, and rate resolutions.
          </p>
        </div>
        <button
          type="button"
          onClick={onSubmitNew}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0F2A56] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors"
        >
          <FilePlus2 className="h-4 w-4" />
          <span>Submit New Grievance</span>
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Total Submitted',
            value: total,
            icon: <FileText className="h-5 w-5 text-[#0F2A56] dark:text-teal-400" />,
            bg: 'bg-slate-100 dark:bg-slate-800',
          },
          {
            label: 'Pending Triage',
            value: pending,
            icon: <Clock className="h-5 w-5 text-blue-700 dark:text-blue-400" />,
            bg: 'bg-blue-50 dark:bg-blue-950/60',
          },
          {
            label: 'Under Review & Active',
            value: underReview,
            icon: <Eye className="h-5 w-5 text-amber-700 dark:text-amber-400" />,
            bg: 'bg-amber-50 dark:bg-amber-950/60',
          },
          {
            label: 'Resolved & Closed',
            value: resolved,
            icon: <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />,
            bg: 'bg-emerald-50 dark:bg-emerald-950/60',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {card.label}
              </div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                {loading ? '—' : card.value}
              </div>
            </div>
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${card.bg}`}>
              {card.icon}
            </div>
          </div>
        ))}
      </div>

      {/* Category Distribution Bar */}
      {total > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Resolution Progress
          </h2>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 flex">
            <div
              className="bg-emerald-600 transition-all"
              style={{ width: `${Math.round((resolved / total) * 100)}%` }}
            />
            <div
              className="bg-teal-600 transition-all"
              style={{ width: `${Math.round((underReview / total) * 100)}%` }}
            />
            <div
              className="bg-blue-600 transition-all"
              style={{ width: `${Math.round((pending / total) * 100)}%` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-5 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-mono-tabular">Resolved: {resolved}</span>
            <span className="font-mono-tabular">Active Review: {underReview}</span>
            <span className="font-mono-tabular">Queued: {pending}</span>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recently Updated Grievances */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recently Updated Grievances
            </h2>
            <button
              type="button"
              onClick={onViewAll}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 dark:text-teal-400"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
                />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                You haven&apos;t submitted any grievances yet.
              </p>
              <button
                type="button"
                onClick={onSubmitNew}
                className="mt-3 rounded-lg bg-[#0F2A56] px-4 py-2 text-xs font-semibold text-white dark:bg-teal-600"
              >
                Submit Your First Grievance
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recent.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onViewGrievance(g.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {g.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
                        {g.trackingCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{g.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        Updated {g.updatedAt.toLocaleDateString()}
                      </span>
                      {isGrievanceOverdue(g) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-red-600 dark:text-red-400">
                            Overdue SLA
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PriorityIndicator priority={g.priority} />
                    <StatusIndicator status={g.status} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Unread Notifications */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Notifications
              </h2>
            </div>
            <button
              type="button"
              onClick={onViewNotifications}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400"
            >
              View All
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {unreadNotifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                You&apos;re all caught up—no unread notifications.
              </div>
            ) : (
              unreadNotifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onViewGrievance(n.grievanceId)}
                  className="block w-full px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {n.title}
                  </div>
                  <div className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {n.body}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
