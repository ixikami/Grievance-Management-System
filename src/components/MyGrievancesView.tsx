import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { DEFAULT_CATEGORIES, STATUS_LABELS } from '../shared/constants.ts';
import type { Grievance, GrievanceStatus } from '../shared/types.ts';
import { isGrievanceOverdue } from '../shared/validation.ts';
import { PriorityIndicator, StatusIndicator } from './StatusVisuals.tsx';

interface MyGrievancesViewProps {
  grievances: Grievance[];
  loading: boolean;
  onViewDetails: (id: string) => void;
  onSubmitNew?: () => void;
  title?: string;
  subtitle?: string;
}

const PAGE_SIZE = 8;

export function MyGrievancesView({
  grievances,
  loading,
  onViewDetails,
  onSubmitNew,
  title = 'My Grievances',
  subtitle = 'Search by tracking ID, filter by category or status, and open any grievance timeline.',
}: MyGrievancesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grievances
      .filter((g) => {
        if (statusFilter !== 'ALL' && g.status !== statusFilter) return false;
        if (categoryFilter !== 'ALL' && g.category !== categoryFilter) return false;
        if (q) {
          return (
            g.trackingCode.toLowerCase().includes(q) ||
            g.title.toLowerCase().includes(q) ||
            g.category.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) =>
        sortOrder === 'desc'
          ? b.createdAt.getTime() - a.createdAt.getTime()
          : a.createdAt.getTime() - b.createdAt.getTime()
      );
  }, [grievances, searchQuery, statusFilter, categoryFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
        </div>
        {onSubmitNew && (
          <button
            type="button"
            onClick={onSubmitNew}
            className="rounded-lg bg-[#0F2A56] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            Submit Grievance
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID (GLA-2026-...) or title"
            aria-label="Search grievances"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="ALL">All Statuses</option>
          {(Object.keys(STATUS_LABELS) as GrievanceStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by category"
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="ALL">All Categories</option>
          {DEFAULT_CATEGORIES.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as 'desc' | 'asc')}
          aria-label="Sort by submission date"
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="desc">Newest First</option>
          <option value="asc">Oldest First</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : pageRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No grievances match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Tracking ID</th>
                  <th className="px-4 py-3">Title & Category</th>
                  <th className="px-4 py-3">Assigned To</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {pageRows.map((g) => (
                  <tr
                    key={g.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3.5 font-mono-tabular text-xs font-semibold text-[#0F2A56] dark:text-teal-400 whitespace-nowrap">
                      {g.trackingCode}
                      {g.isEscalated && (
                        <div className="mt-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                          Escalated
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 max-w-md">
                      <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {g.title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{g.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>Submitted {g.createdAt.toLocaleDateString()}</span>
                        {g.isConfidential && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Confidential</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700 dark:text-slate-300">
                      <div>{g.assignedStaffName || 'Pending Assignment'}</div>
                      <div className="text-slate-500 dark:text-slate-400">{g.department}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusIndicator status={g.status} />
                        <PriorityIndicator priority={g.priority} />
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {g.updatedAt.toLocaleDateString()}
                      {isGrievanceOverdue(g) && (
                        <div className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                          Overdue
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onViewDetails(g.id)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span className="font-mono-tabular">
            Showing {pageRows.length} of {filtered.length} records
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-tabular">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
