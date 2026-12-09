import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  FileText,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  adminUpdateUserRole,
  assignStaffToGrievance,
  escalateGrievanceCase,
  listAllUsersAdmin,
  listAuditLogs,
  listCategories,
  listStaffDirectory,
  saveCategoryConfig,
} from '../lib/grievanceService.ts';
import { DEFAULT_CATEGORIES, SEEDED_STAFF_DIRECTORY } from '../shared/constants.ts';
import type {
  AuditLog,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
  StaffDirectoryEntry,
  UserProfile,
  UserRole,
} from '../shared/types.ts';
import { isGrievanceOverdue } from '../shared/validation.ts';
import { PriorityIndicator, StatusIndicator } from './StatusVisuals.tsx';

export type AdminSection =
  | 'overview'
  | 'all'
  | 'assignments'
  | 'analytics'
  | 'users'
  | 'categories'
  | 'audits';

interface AdminConsoleViewProps {
  section: AdminSection;
  grievances: Grievance[];
  loading: boolean;
  onRefresh: () => void;
  onViewDetail: (id: string) => void;
}

export function AdminConsoleView({
  section,
  grievances,
  loading,
  onRefresh,
  onViewDetail,
}: AdminConsoleViewProps) {
  const { effectiveUid, effectiveName, getIdToken } = useAuth();

  const [staffList, setStaffList] = useState<StaffDirectoryEntry[]>(SEEDED_STAFF_DIRECTORY);
  const [categories, setCategories] = useState<GrievanceCategory[]>(DEFAULT_CATEGORIES);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');

  const [assignTarget, setAssignTarget] = useState<Grievance | null>(null);
  const [selectedStaffUid, setSelectedStaffUid] = useState('');
  const [assignRemarks, setAssignRemarks] = useState('');
  const [savingAssign, setSavingAssign] = useState(false);

  const [dupCategory, setDupCategory] = useState(DEFAULT_CATEGORIES[2].name);
  const [dupLoading, setDupLoading] = useState(false);
  const [dupResult, setDupResult] = useState<{
    matches: { trackingCode: string; similarityReason: string }[];
    sharedIncidentNote: string;
  } | null>(null);
  const [dupError, setDupError] = useState<string | null>(null);

  const [catSavingId, setCatSavingId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    listStaffDirectory().then(setStaffList);
    listCategories().then(setCategories);
    if (section === 'users') {
      listAllUsersAdmin().then(setUsers).catch(() => {});
    }
    if (section === 'audits') {
      listAuditLogs().then(setAuditLogs).catch(() => {});
    }
  }, [section]);

  const overdueCases = useMemo(
    () => grievances.filter((g) => isGrievanceOverdue(g)),
    [grievances]
  );

  const openCases = useMemo(
    () => grievances.filter((g) => !['RESOLVED', 'CLOSED'].includes(g.status)),
    [grievances]
  );

  const resolvedCases = useMemo(
    () => grievances.filter((g) => ['RESOLVED', 'CLOSED'].includes(g.status)),
    [grievances]
  );

  const escalatedCases = useMemo(
    () => grievances.filter((g) => g.isEscalated),
    [grievances]
  );

  const avgResolutionHours = useMemo(() => {
    const withResolved = grievances.filter((g) => g.resolvedAt);
    if (withResolved.length === 0) return null;
    const totalMs = withResolved.reduce(
      (sum, g) => sum + Math.max(0, g.resolvedAt!.getTime() - g.createdAt.getTime()),
      0
    );
    return Math.round(totalMs / withResolved.length / 3600000);
  }, [grievances]);

  const slaCompliancePct = useMemo(() => {
    if (resolvedCases.length === 0) return 100;
    const onTime = resolvedCases.filter(
      (g) => !g.resolvedAt || g.resolvedAt.getTime() <= g.dueAt.getTime()
    ).length;
    return Math.round((onTime / resolvedCases.length) * 100);
  }, [resolvedCases]);

  const filteredGrievances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances.filter((g) => {
      if (statusFilter === 'OVERDUE' && !isGrievanceOverdue(g)) return false;
      if (statusFilter === 'ESCALATED' && !g.isEscalated) return false;
      if (
        statusFilter !== 'ALL' &&
        statusFilter !== 'OVERDUE' &&
        statusFilter !== 'ESCALATED' &&
        g.status !== statusFilter
      ) {
        return false;
      }
      if (categoryFilter !== 'ALL' && g.category !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && g.priority !== priorityFilter) return false;
      if (q) {
        return (
          g.trackingCode.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          g.reporterLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [grievances, search, statusFilter, categoryFilter, priorityFilter]);

  // Smart staff recommendation: match department & lowest open caseload
  const rankedStaffForTarget = useMemo(() => {
    if (!assignTarget) return [];
    const openCounts = new Map<string, number>();
    for (const g of openCases) {
      if (g.assignedStaffId) {
        openCounts.set(g.assignedStaffId, (openCounts.get(g.assignedStaffId) || 0) + 1);
      }
    }
    return [...staffList]
      .filter((s) => s.isActive)
      .map((s) => ({
        staff: s,
        openCount: openCounts.get(s.uid) || 0,
        deptMatch: s.department === assignTarget.department,
      }))
      .sort((a, b) => {
        if (a.deptMatch !== b.deptMatch) return a.deptMatch ? -1 : 1;
        return a.openCount - b.openCount;
      });
  }, [assignTarget, staffList, openCases]);

  async function handleConfirmAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTarget || !selectedStaffUid) return;
    const staff = staffList.find((s) => s.uid === selectedStaffUid);
    if (!staff) return;
    setSavingAssign(true);
    try {
      await assignStaffToGrievance({
        grievance: assignTarget,
        staff,
        adminUid: effectiveUid,
        adminName: effectiveName,
        remarks: assignRemarks,
      });
      setAssignTarget(null);
      setAssignRemarks('');
      setStatusNotice(`Assigned ${assignTarget.trackingCode} to ${staff.fullName}.`);
      onRefresh();
    } finally {
      setSavingAssign(false);
    }
  }

  async function handleEscalate(g: Grievance) {
    await escalateGrievanceCase({
      grievance: g,
      adminUid: effectiveUid,
      adminName: effectiveName,
      reason: 'SLA deadline exceeded without resolution.',
    });
    setStatusNotice(`Escalation flag activated for ${g.trackingCode}.`);
    onRefresh();
  }

  async function handleDetectRecurring() {
    setDupLoading(true);
    setDupError(null);
    setDupResult(null);
    try {
      const sameCategory = grievances
        .filter((g) => g.category === dupCategory)
        .slice(0, 12);
      if (sameCategory.length < 2) {
        setDupError(`Need at least 2 cases in ${dupCategory} to compare patterns.`);
        return;
      }
      const token = await getIdToken();
      const latest = sameCategory[0];
      const candidates = sameCategory.slice(1).map((c) => ({
        trackingCode: c.trackingCode,
        title: c.title,
        location: c.location,
        status: c.status,
      }));
      const res = await fetch('/api/ai/duplicates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: latest.title,
          description: latest.description,
          candidates,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setDupResult({
          matches: json.matches || [],
          sharedIncidentNote: json.sharedIncidentNote || '',
        });
      } else {
        setDupError(json.message || 'Recurring analysis unavailable.');
      }
    } catch {
      setDupError('Unable to run recurring incident scan.');
    } finally {
      setDupLoading(false);
    }
  }

  async function handleSaveCategory(cat: GrievanceCategory) {
    setCatSavingId(cat.id);
    try {
      await saveCategoryConfig(cat);
      setStatusNotice(`Saved SLA configuration for ${cat.name}.`);
    } finally {
      setCatSavingId(null);
    }
  }

  async function handleRoleChange(user: UserProfile, nextRole: UserRole) {
    await adminUpdateUserRole(user, nextRole, effectiveUid, effectiveName);
    setUsers((prev) => prev.map((u) => (u.uid === user.uid ? { ...u, role: nextRole } : u)));
    setStatusNotice(`Updated ${user.email} role to ${nextRole}.`);
  }

  const categoryBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of grievances) {
      counts.set(g.category, (counts.get(g.category) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [grievances]);

  const staffWorkload = useMemo(() => {
    return staffList.map((s) => {
      const assigned = grievances.filter((g) => g.assignedStaffId === s.uid);
      const pending = assigned.filter((g) => !['RESOLVED', 'CLOSED'].includes(g.status)).length;
      const resolved = assigned.length - pending;
      return { staff: s, total: assigned.length, pending, resolved };
    });
  }, [staffList, grievances]);

  return (
    <div className="space-y-6">
      {statusNotice && (
        <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-2.5 text-xs font-medium text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-200">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {(section === 'overview' || section === 'analytics') && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {section === 'analytics'
                  ? 'Resolution Analytics & Recurring Issues'
                  : 'Admin Grievance Control Center'}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Monitor SLA compliance, overdue escalations, staff workload, and recurring campus trends.
              </p>
            </div>
          </div>

          {/* 5 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                label: 'Total Grievances',
                value: grievances.length,
                icon: <FileText className="h-4 w-4 text-[#0F2A56] dark:text-teal-400" />,
              },
              {
                label: 'Open Cases',
                value: openCases.length,
                icon: <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
              },
              {
                label: 'Overdue (SLA)',
                value: overdueCases.length,
                icon: <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
              },
              {
                label: 'Escalated Flagged',
                value: escalatedCases.length,
                icon: <AlertOctagon className="h-4 w-4 text-red-600 dark:text-red-400" />,
              },
              {
                label: 'Avg Resolution',
                value: avgResolutionHours !== null ? `${avgResolutionHours}h` : '—',
                icon: <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{kpi.label}</span>
                  {kpi.icon}
                </div>
                <div className="mt-2 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                  {loading ? '—' : kpi.value}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Analytics + Recurring Detection */}
      {section === 'analytics' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Grievances by Category
              </h2>
              <span className="font-mono-tabular text-xs text-slate-500">
                SLA On-Time: {slaCompliancePct}%
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {categoryBreakdown.map(([cat, count]) => (
                <div key={cat}>
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{cat}</span>
                    <span className="font-mono-tabular text-slate-500">{count}</span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-2 rounded-full bg-[#0F2A56] dark:bg-teal-500"
                      style={{
                        width: `${Math.max(8, Math.round((count / Math.max(1, grievances.length)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Staff Workload Distribution
            </h2>
            <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {staffWorkload.map((item) => (
                <div key={item.staff.uid} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.staff.fullName}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {item.staff.department}
                    </div>
                  </div>
                  <div className="font-mono-tabular text-right">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {item.pending} open / {item.resolved} resolved
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Pre-Filtered Recurring Issue Detection */}
          <div className="lg:col-span-12 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                  <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Recurring Campus Issue Detector (Pre-Filtered by Category)</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Filters cases by category first, then compares anonymized titles and locations to spot shared campus incidents.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={dupCategory}
                  onChange={(e) => setDupCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleDetectRecurring}
                  disabled={dupLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2A56] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600"
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  <span>{dupLoading ? 'Scanning...' : 'Scan Category'}</span>
                </button>
              </div>
            </div>

            {dupError && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{dupError}</p>}
            {dupResult && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {dupResult.sharedIncidentNote || 'No shared incident cluster detected.'}
                </div>
                {dupResult.matches.length > 0 && (
                  <ul className="mt-2 space-y-1 text-slate-600 dark:text-slate-300">
                    {dupResult.matches.map((m) => (
                      <li key={m.trackingCode}>
                        <span className="font-mono-tabular font-semibold">{m.trackingCode}</span>:{' '}
                        {m.similarityReason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Overview / All Grievances / Assignments Table */}
      {(section === 'overview' || section === 'all' || section === 'assignments') && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {section === 'assignments'
                ? 'Staff Assignment & Overdue Escalation Queue'
                : 'Complaints Management'}
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID or title..."
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ALL">All Status</option>
                <option value="OVERDUE">Overdue SLA</option>
                <option value="ESCALATED">Escalated Flagged</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="ASSIGNED">Assigned</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="RESOLVED">Resolved</option>
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ALL">All Priorities</option>
                {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as GrievancePriority[]).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Tracking</th>
                  <th className="px-4 py-3">Case</th>
                  <th className="px-4 py-3">Assigned Staff</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredGrievances.map((g) => {
                  const overdue = isGrievanceOverdue(g);
                  return (
                    <tr key={g.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono-tabular font-semibold text-[#0F2A56] dark:text-teal-400 whitespace-nowrap">
                        {g.trackingCode}
                        {overdue && (
                          <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            Overdue
                          </div>
                        )}
                        {g.isEscalated && (
                          <div className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                            Escalated
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-sm">
                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {g.title}
                        </div>
                        <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                          {g.category} · {g.reporterLabel}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {g.assignedStaffName || (
                          <span className="text-amber-700 dark:text-amber-400">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <PriorityIndicator priority={g.priority} />
                          <StatusIndicator status={g.status} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAssignTarget(g);
                            setSelectedStaffUid(g.assignedStaffId || staffList[0]?.uid || '');
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                        >
                          <UserPlus className="h-3 w-3" />
                          <span>{g.assignedStaffId ? 'Reassign' : 'Assign'}</span>
                        </button>
                        {overdue && !g.isEscalated && (
                          <button
                            type="button"
                            onClick={() => handleEscalate(g)}
                            className="rounded-md border border-red-300 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
                          >
                            Escalate
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onViewDetail(g.id)}
                          className="rounded-md bg-[#0F2A56] px-2.5 py-1 font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Users & Staff Management */}
      {section === 'users' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              University User & Role Directory
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-4 py-3">Name & Email</th>
                  <th className="px-4 py-3">University ID</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {u.fullName}
                      </div>
                      <div className="text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">{u.universityId || '—'}</td>
                    <td className="px-4 py-3">{u.department}</td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="STUDENT">STUDENT</option>
                        <option value="STAFF">STAFF</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categories & SLA Settings */}
      {section === 'categories' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Grievance Categories & SLA Deadlines
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs"
              >
                <div className="min-w-48">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{cat.name}</div>
                  <div className="text-slate-500">{cat.department}</div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5">
                    <span className="text-slate-500">Priority</span>
                    <select
                      value={cat.defaultPriority}
                      onChange={(e) =>
                        setCategories((prev) =>
                          prev.map((c) =>
                            c.id === cat.id
                              ? { ...c, defaultPriority: e.target.value as GrievancePriority }
                              : c
                          )
                        )
                      }
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="text-slate-500">SLA (hrs)</span>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      value={cat.expectedResolutionHours}
                      onChange={(e) =>
                        setCategories((prev) =>
                          prev.map((c) =>
                            c.id === cat.id
                              ? { ...c, expectedResolutionHours: Number(e.target.value) || 48 }
                              : c
                          )
                        )
                      }
                      className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono-tabular dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleSaveCategory(cat)}
                    disabled={catSavingId === cat.id}
                    className="rounded-md bg-[#0F2A56] px-3 py-1.5 font-semibold text-white dark:bg-teal-600"
                  >
                    {catSavingId === cat.id ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit Logs */}
      {section === 'audits' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Administrative & Case Audit Logs
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
              >
                <div>
                  <span className="font-mono-tabular font-semibold text-[#0F2A56] dark:text-teal-400">
                    {log.action}
                  </span>{' '}
                  <span className="text-slate-800 dark:text-slate-200">by {log.actorName}</span>
                  <div className="text-slate-500">{log.details}</div>
                </div>
                <span className="font-mono-tabular text-slate-400">
                  {log.createdAt.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Smart Staff Assignment Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleConfirmAssign}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Assign {assignTarget.trackingCode}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Ranked by department match ({assignTarget.department}) and lowest open caseload:
            </p>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {rankedStaffForTarget.map((item) => (
                <label
                  key={item.staff.uid}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border p-3 text-xs ${
                    selectedStaffUid === item.staff.uid
                      ? 'border-[#0F2A56] bg-slate-50 dark:border-teal-500 dark:bg-slate-800'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="staffSelect"
                      value={item.staff.uid}
                      checked={selectedStaffUid === item.staff.uid}
                      onChange={() => setSelectedStaffUid(item.staff.uid)}
                    />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.staff.fullName}
                      </div>
                      <div className="text-slate-500">{item.staff.department}</div>
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <div className="text-slate-700 dark:text-slate-300">
                      {item.openCount} open
                    </div>
                    {item.deptMatch && (
                      <div className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                        Dept Match
                      </div>
                    )}
                  </div>
                </label>
              ))}
            </div>

            <input
              type="text"
              value={assignRemarks}
              onChange={(e) => setAssignRemarks(e.target.value)}
              placeholder="Optional assignment instructions..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAssign || !selectedStaffUid}
                className="rounded-lg bg-[#0F2A56] px-4 py-2 text-xs font-semibold text-white dark:bg-teal-600"
              >
                {savingAssign ? 'Assigning...' : 'Confirm Assignment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
