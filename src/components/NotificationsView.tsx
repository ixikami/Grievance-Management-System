import React from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { markAllNotificationsRead, markNotificationRead } from '../lib/grievanceService.ts';
import type { AppNotification } from '../shared/types.ts';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onRefresh: () => void;
  onOpenGrievance: (grievanceId: string) => void;
}

export function NotificationsView({
  notifications,
  onRefresh,
  onOpenGrievance,
}: NotificationsViewProps) {
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  async function handleOpen(n: AppNotification) {
    if (!n.isRead) {
      await markNotificationRead(n.id);
      onRefresh();
    }
    onOpenGrievance(n.grievanceId);
  }

  async function handleMarkAll() {
    await markAllNotificationsRead(notifications);
    onRefresh();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time database alerts for submissions, assignments, messages, and SLA updates.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <CheckCheck className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>Mark All Read ({unreadCount})</span>
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {notifications.length === 0 ? (
          <div className="p-10 text-center">
            <Bell className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              No notifications yet.
            </p>
          </div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => handleOpen(n)}
              className={`flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors ${
                n.isRead
                  ? 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  : 'bg-teal-50/40 hover:bg-teal-50/70 dark:bg-teal-950/20 dark:hover:bg-teal-950/30'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {n.title}
                  </span>
                  {!n.isRead && (
                    <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      New
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
              </div>
              <span className="font-mono-tabular shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                {n.createdAt.toLocaleDateString()}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
