import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  fetchGrievanceDetail,
  postGrievanceMessage,
  transitionGrievanceStatus,
  type GrievanceDetailBundle,
} from '../lib/grievanceService.ts';
import { STAFF_ALLOWED_TRANSITIONS, STATUS_LABELS } from '../shared/constants.ts';
import type { Grievance, GrievancePriority, GrievanceStatus } from '../shared/types.ts';
import { isGrievanceOverdue } from '../shared/validation.ts';
import { PriorityIndicator, StatusIndicator } from './StatusVisuals.tsx';

interface StaffInboxViewProps {
  grievances: Grievance[];
  loading: boolean;
  initialFilter?: 'all' | 'pending' | 'resolved';
  onRefresh: () => void;
}

type QueueTab = 'all' | 'pending' | 'high' | 'awaiting' | 'overdue' | 'resolved';

export function StaffInboxView({
  grievances,
  loading,
  initialFilter = 'all',
  onRefresh,
}: StaffInboxViewProps) {
  const { effectiveUid, effectiveName, effectiveRole, getIdToken } = useAuth();

  const [queueTab, setQueueTab] = useState<QueueTab>(initialFilter);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GrievanceDetailBundle | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [composerTab, setComposerTab] = useState<'reply' | 'note'>('reply');
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);

  const [nextStatus, setNextStatus] = useState<GrievanceStatus>('IN_PROGRESS');
  const [nextPriority, setNextPriority] = useState<GrievancePriority>('MEDIUM');
  const [statusRemarks, setStatusRemarks] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [rightTab, setRightTab] = useState<'details' | 'activity'>('details');
  const [aiDrafting, setAiDrafting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setQueueTab(initialFilter);
  }, [initialFilter]);

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances.filter((g) => {
      if (queueTab === 'pending' && ['RESOLVED', 'CLOSED'].includes(g.status)) return false;
      if (queueTab === 'high' && !['HIGH', 'URGENT'].includes(g.priority)) return false;
      if (queueTab === 'awaiting' && g.status !== 'AWAITING_STUDENT') return false;
      if (queueTab === 'overdue' && !isGrievanceOverdue(g)) return false;
      if (queueTab === 'resolved' && !['RESOLVED', 'CLOSED'].includes(g.status)) return false;
      if (q) {
        return (
          g.trackingCode.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          g.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [grievances, queueTab, search]);

  useEffect(() => {
    if (!selectedId && filteredQueue.length > 0) {
      setSelectedId(filteredQueue[0].id);
    } else if (selectedId && !filteredQueue.some((g) => g.id === selectedId)) {
      setSelectedId(filteredQueue[0]?.id || null);
    }
  }, [filteredQueue, selectedId]);

  const loadSelected = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      setActionError(null);
      try {
        const bundle = await fetchGrievanceDetail(id, effectiveRole);
        setDetail(bundle);
        if (bundle) {
          const allowed = STAFF_ALLOWED_TRANSITIONS[bundle.grievance.status] || [];
          setNextStatus(allowed[0] || bundle.grievance.status);
          setNextPriority(bundle.grievance.priority);
        }
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to load case details.');
      } finally {
        setDetailLoading(false);
      }
    },
    [effectiveRole]
  );

  useEffect(() => {
    if (selectedId) {
      void loadSelected(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadSelected]);

  async function handleSend(resolveAfter = false) {
    if (!detail || !composerText.trim()) return;
    setSending(true);
    setActionError(null);
    try {
      await postGrievanceMessage({
        grievance: detail.grievance,
        authorId: effectiveUid,
        authorName: effectiveName,
        authorRole: effectiveRole,
        body: composerText,
        messageType: composerTab === 'note' ? 'internal_note' : 'staff_message',
      });

      if (resolveAfter && composerTab === 'reply' && detail.grievance.status !== 'RESOLVED') {
        await transitionGrievanceStatus({
          grievance: detail.grievance,
          newStatus: 'RESOLVED',
          actorUid: effectiveUid,
          actorName: effectiveName,
          actorRole: effectiveRole,
          remarks: 'Resolution message sent to student.',
        });
        onRefresh();
      }

      setComposerText('');
      await loadSelected(detail.grievance.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to post message.');
    } finally {
      setSending(false);
    }
  }

  async function handleStatusUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setUpdatingStatus(true);
    setActionError(null);
    try {
      await transitionGrievanceStatus({
        grievance: detail.grievance,
        newStatus: nextStatus,
        actorUid: effectiveUid,
        actorName: effectiveName,
        actorRole: effectiveRole,
        remarks: statusRemarks.trim() || `Updated by ${effectiveName}`,
        newPriority: nextPriority,
      });
      setStatusRemarks('');
      await loadSelected(detail.grievance.id);
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Status update not allowed.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleAiDraft() {
    if (!detail) return;
    setAiDrafting(true);
    setActionError(null);
    try {
      const token = await getIdToken();
      const recentNotes = detail.messages
        .filter((m) => m.messageType !== 'internal_note')
        .map((m) => `${m.authorRole}: ${m.body}`);
      const res = await fetch('/api/ai/staff-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: detail.grievance.title,
          category: detail.grievance.category,
          status: detail.grievance.status,
          recentNotes,
          goal: 'Acknowledge concern, share current action status, or politely request needed clarification.',
        }),
      });
      const json = await res.json();
      if (json.ok && json.draft) {
        setComposerTab('reply');
        setComposerText(json.draft);
      } else {
        setActionError(json.message || 'AI draft helper unavailable right now.');
      }
    } catch {
      setActionError('Unable to reach AI draft assistant.');
    } finally {
      setAiDrafting(false);
    }
  }

  const allowedTransitions = detail
    ? STAFF_ALLOWED_TRANSITIONS[detail.grievance.status] || []
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Staff Inbox</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Showing only grievances assigned to {effectiveName}. Internal notes remain invisible to students.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-tabular dark:border-slate-800 dark:bg-slate-900">
            Assigned: {grievances.length}
          </span>
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-tabular dark:border-slate-800 dark:bg-slate-900">
            Pending: {grievances.filter((g) => !['RESOLVED', 'CLOSED'].includes(g.status)).length}
          </span>
        </div>
      </div>

      {/* 3-Pane Workspace inspired by Inbox Wireframe */}
      <div className="grid min-h-[640px] overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        {/* Pane 1: Queue List */}
        <div className="flex flex-col border-b border-slate-200 lg:col-span-4 lg:border-r lg:border-b-0 dark:border-slate-800">
          <div className="border-b border-slate-200 p-3 space-y-2.5 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search assigned cases..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'high', label: 'High/Urgent' },
                  { id: 'awaiting', label: 'Awaiting' },
                  { id: 'overdue', label: 'Overdue' },
                  { id: 'resolved', label: 'Resolved' },
                ] as { id: QueueTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueTab(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    queueTab === tab.id
                      ? 'bg-[#0F2A56] text-white dark:bg-teal-600'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
            {loading ? (
              <div className="p-4 text-xs text-slate-500">Loading assigned queue...</div>
            ) : filteredQueue.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No cases match this queue filter.
              </div>
            ) : (
              filteredQueue.map((g) => {
                const isSelected = g.id === selectedId;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedId(g.id)}
                    className={`block w-full p-3.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-slate-100/90 dark:bg-slate-800/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular font-semibold text-[#0F2A56] dark:text-teal-400">
                        {g.trackingCode}
                      </span>
                      <span className="font-mono-tabular">{g.updatedAt.toLocaleDateString()}</span>
                    </div>
                    <div className="mt-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {g.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {g.isConfidential ? 'Confidential Reporter' : g.reporterLabel}
                      </span>
                      <StatusIndicator status={g.status} />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Pane 2: Active Case Conversation + Composer */}
        <div className="flex flex-col border-b border-slate-200 lg:col-span-5 lg:border-r lg:border-b-0 dark:border-slate-800">
          {!detail ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500">
              {detailLoading ? 'Loading case workspace...' : 'Select an assigned case from the left inbox.'}
            </div>
          ) : (
            <>
              <div className="border-b border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-[#0F2A56] dark:text-teal-400">
                    {detail.grievance.trackingCode}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <PriorityIndicator priority={detail.grievance.priority} />
                    <StatusIndicator status={detail.grievance.status} />
                  </div>
                </div>
                <h2 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  {detail.grievance.title}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {detail.grievance.description}
                </p>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
                {detail.messages.map((msg) => {
                  const isInternal = msg.messageType === 'internal_note';
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl border p-3 text-xs ${
                        isInternal
                          ? 'border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100'
                          : msg.messageType === 'system_message'
                            ? 'border-slate-200 bg-white text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                            : 'border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] opacity-80">
                        <span className="font-semibold">
                          {isInternal ? `Internal Note · ${msg.authorName}` : `${msg.authorName} · ${msg.authorRole}`}
                        </span>
                        <span className="font-mono-tabular">{msg.createdAt.toLocaleString()}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                    </div>
                  );
                })}
              </div>

              {/* Composer */}
              {detail.grievance.status !== 'CLOSED' && (
                <div className="border-t border-slate-200 p-3.5 space-y-2.5 dark:border-slate-800">
                  {actionError && (
                    <div className="text-xs text-red-600 dark:text-red-400">{actionError}</div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setComposerTab('reply')}
                        className={`rounded-md px-3 py-1 text-xs font-semibold ${
                          composerTab === 'reply'
                            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Reply to Student
                      </button>
                      <button
                        type="button"
                        onClick={() => setComposerTab('note')}
                        className={`rounded-md px-3 py-1 text-xs font-semibold ${
                          composerTab === 'note'
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        Private Note
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleAiDraft}
                      disabled={aiDrafting}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-slate-700 dark:text-teal-300 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{aiDrafting ? 'Drafting...' : 'AI Draft'}</span>
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder={
                      composerTab === 'note'
                        ? 'Add a private internal note (hidden from student)...'
                        : 'Write a response to the student (review AI drafts before sending)...'
                    }
                    className={`w-full rounded-lg border px-3 py-2 text-xs text-slate-900 dark:text-slate-100 ${
                      composerTab === 'note'
                        ? 'border-amber-300 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/20'
                        : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950'
                    }`}
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={sending || !composerText.trim()}
                      onClick={() => handleSend(false)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{composerTab === 'note' ? 'Save Note' : 'Send'}</span>
                    </button>

                    {composerTab === 'reply' && detail.grievance.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        disabled={sending || !composerText.trim()}
                        onClick={() => handleSend(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2A56] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Send & Resolve</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pane 3: Details & Activity Accordion */}
        <div className="flex flex-col lg:col-span-3">
          <div className="flex border-b border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setRightTab('details')}
              className={`flex-1 py-3 text-xs font-semibold ${
                rightTab === 'details'
                  ? 'border-b-2 border-[#0F2A56] text-[#0F2A56] dark:border-teal-400 dark:text-teal-400'
                  : 'text-slate-500'
              }`}
            >
              Details
            </button>
            <button
              type="button"
              onClick={() => setRightTab('activity')}
              className={`flex-1 py-3 text-xs font-semibold ${
                rightTab === 'activity'
                  ? 'border-b-2 border-[#0F2A56] text-[#0F2A56] dark:border-teal-400 dark:text-teal-400'
                  : 'text-slate-500'
              }`}
            >
              Activity
            </button>
          </div>

          {!detail ? (
            <div className="p-4 text-xs text-slate-500">No case selected.</div>
          ) : rightTab === 'details' ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              <div>
                <div className="font-semibold text-slate-700 dark:text-slate-300">Reporter</div>
                {detail.grievance.isConfidential ? (
                  <div className="mt-1 flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <Lock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    <span>Confidential Reporter (Identity Hidden)</span>
                  </div>
                ) : (
                  <div className="mt-1 text-slate-600 dark:text-slate-400">
                    {detail.grievance.reporterLabel}
                  </div>
                )}
              </div>

              <div>
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  Category & Location
                </div>
                <div className="mt-1 text-slate-600 dark:text-slate-400">
                  {detail.grievance.category}
                  {detail.grievance.location ? ` · ${detail.grievance.location}` : ''}
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 dark:text-slate-300">SLA Deadline</div>
                <div className="mt-1 font-mono-tabular text-slate-600 dark:text-slate-400">
                  {detail.grievance.dueAt.toLocaleString()}
                </div>
              </div>

              {/* Status & Priority Update Form */}
              {allowedTransitions.length > 0 && (
                <form
                  onSubmit={handleStatusUpdate}
                  className="border-t border-slate-200 pt-3 space-y-2.5 dark:border-slate-800"
                >
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Update Case Status
                  </div>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as GrievanceStatus)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {allowedTransitions.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>

                  <select
                    value={nextPriority}
                    onChange={(e) => setNextPriority(e.target.value as GrievancePriority)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as GrievancePriority[]).map((p) => (
                      <option key={p} value={p}>
                        Priority: {p}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={statusRemarks}
                    onChange={(e) => setStatusRemarks(e.target.value)}
                    placeholder="Remarks / resolution notes..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />

                  <button
                    type="submit"
                    disabled={updatingStatus}
                    className="w-full rounded-lg bg-[#0F2A56] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600"
                  >
                    {updatingStatus ? 'Updating...' : 'Apply Status Update'}
                  </button>
                </form>
              )}

              {/* Attachments */}
              <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Attachments ({detail.attachments.length})
                </div>
                {detail.attachments.length === 0 ? (
                  <p className="mt-1 text-slate-500">None</p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {detail.attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => {
                          const link = document.createElement('a');
                          link.href = `data:${att.fileType};base64,${att.dataBase64}`;
                          link.download = att.originalFilename;
                          link.click();
                        }}
                        className="flex w-full items-center justify-between rounded-md border border-slate-200 px-2.5 py-1.5 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                      >
                        <span className="truncate">{att.originalFilename}</span>
                        <Download className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 text-xs">
              {detail.history.map((h) => (
                <div
                  key={h.id}
                  className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800"
                >
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {h.newStatus.replace('_', ' ')}
                  </div>
                  <div className="mt-0.5 text-slate-600 dark:text-slate-400">{h.remarks}</div>
                  <div className="mt-1 font-mono-tabular text-[11px] text-slate-400">
                    {h.changedByName} · {h.createdAt.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
