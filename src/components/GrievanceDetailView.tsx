import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileUp,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  Star,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  addAttachmentToGrievance,
  fetchGrievanceDetail,
  postGrievanceMessage,
  submitGrievanceFeedback,
  transitionGrievanceStatus,
  type GrievanceDetailBundle,
} from '../lib/grievanceService.ts';
import { TIMELINE_STAGES } from '../shared/constants.ts';
import type { GrievanceStatus } from '../shared/types.ts';
import {
  canTransitionStatus,
  hasSensitiveSafetySignals,
  isGrievanceOverdue,
  messageSchema,
} from '../shared/validation.ts';
import {
  PriorityIndicator,
  SafetyHelplineBanner,
  StatusIndicator,
  TrackingQrCard,
} from './StatusVisuals.tsx';

interface GrievanceDetailViewProps {
  grievanceId: string;
  onBack: () => void;
  onRefreshList: () => void;
}

export function GrievanceDetailView({
  grievanceId,
  onBack,
  onRefreshList,
}: GrievanceDetailViewProps) {
  const {
    effectiveUid,
    effectiveName,
    effectiveRole,
    getIdToken,
  } = useAuth();

  const [bundle, setBundle] = useState<GrievanceDetailBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [messageBody, setMessageBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const [fbError, setFbError] = useState<string | null>(null);

  const [reopenReason, setReopenReason] = useState('');
  const [reopening, setReopening] = useState(false);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchGrievanceDetail(grievanceId, effectiveRole);
      if (!data) {
        setError('Grievance record not found or you do not have access.');
      } else {
        setBundle(data);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? 'You do not have permission to view this grievance.'
          : 'Failed to load grievance details.'
      );
    } finally {
      setLoading(false);
    }
  }, [grievanceId, effectiveRole]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle) return;
    const parsed = messageSchema.safeParse({
      body: messageBody,
      messageType: effectiveRole === 'STUDENT' ? 'student_message' : 'staff_message',
    });
    if (!parsed.success) return;

    setSendingMsg(true);
    try {
      await postGrievanceMessage({
        grievance: bundle.grievance,
        authorId: effectiveUid,
        authorName: effectiveName,
        authorRole: effectiveRole,
        body: parsed.data.body,
        messageType: parsed.data.messageType,
      });
      setMessageBody('');
      await loadDetail();
    } finally {
      setSendingMsg(false);
    }
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!bundle) return;
    setFbError(null);
    setSubmittingFb(true);
    try {
      await submitGrievanceFeedback({
        grievanceId: bundle.grievance.id,
        studentId: effectiveUid,
        rating,
        comments: feedbackComment,
      });
      await loadDetail();
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Feedback could not be saved.');
    } finally {
      setSubmittingFb(false);
    }
  }

  async function handleStudentAction(nextStatus: 'REOPENED' | 'CLOSED') {
    if (!bundle) return;
    setReopening(true);
    setError(null);
    try {
      await transitionGrievanceStatus({
        grievance: bundle.grievance,
        newStatus: nextStatus,
        actorUid: effectiveUid,
        actorName: effectiveName,
        actorRole: effectiveRole,
        remarks:
          nextStatus === 'REOPENED'
            ? reopenReason.trim() || 'Student requested review within reopen window.'
            : 'Student confirmed resolution and closed case.',
      });
      setReopenReason('');
      await loadDetail();
      onRefreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update case status.');
    } finally {
      setReopening(false);
    }
  }

  async function handleAddAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !bundle) return;
    setAttError(null);
    setUploadingAtt(true);
    try {
      const token = await getIdToken();
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const r = String(reader.result || '');
          resolve(r.includes(',') ? r.split(',')[1] : r);
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/attachments/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          base64Data,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setAttError(data.error || 'Attachment rejected.');
        return;
      }

      await addAttachmentToGrievance({
        grievanceId: bundle.grievance.id,
        uploadedBy: effectiveUid,
        attachment: {
          filename: data.sanitizedFilename,
          fileType: data.detectedMime,
          fileSize: data.fileSize,
          dataBase64: base64Data,
        },
      });
      await loadDetail();
    } catch (err) {
      setAttError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingAtt(false);
      e.target.value = '';
    }
  }

  function downloadAttachment(att: GrievanceDetailBundle['attachments'][number]) {
    const link = document.createElement('a');
    link.href = `data:${att.fileType};base64,${att.dataBase64}`;
    link.download = att.originalFilename;
    link.click();
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="h-64 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 dark:border-red-900/60 dark:bg-red-950/30">
        <p className="text-sm font-medium text-red-800 dark:text-red-200">
          {error || 'Grievance not found.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2A56] dark:text-teal-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>
      </div>
    );
  }

  const { grievance, privateIdentity, messages, history, attachments, feedback } = bundle;
  const reachedStatuses = new Set<GrievanceStatus>(history.map((h) => h.newStatus));
  reachedStatuses.add(grievance.status);

  const canReopenCheck = canTransitionStatus(
    grievance.status,
    'REOPENED',
    'STUDENT',
    grievance.reopenDeadlineAt
  );

  const showSafety = hasSensitiveSafetySignals(
    grievance.category,
    `${grievance.title} ${grievance.description}`
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to List</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {grievance.isEscalated && (
            <span className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Escalated
            </span>
          )}
          {isGrievanceOverdue(grievance) && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              Overdue SLA
            </span>
          )}
          <PriorityIndicator priority={grievance.priority} />
          <StatusIndicator status={grievance.status} />
        </div>
      </div>

      {showSafety && <SafetyHelplineBanner compact />}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left / Main Narrative & Communication */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono-tabular font-semibold text-[#0F2A56] dark:text-teal-400">
                {grievance.trackingCode}
              </span>
              <span aria-hidden="true">·</span>
              <span>{grievance.category}</span>
              <span aria-hidden="true">·</span>
              <span>{grievance.department}</span>
              {grievance.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{grievance.location}</span>
                </>
              )}
            </div>

            <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
              {grievance.title}
            </h1>

            <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {grievance.description}
            </p>

            {grievance.aiSummary && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <strong className="text-slate-800 dark:text-slate-200">Triage Summary:</strong>{' '}
                {grievance.aiSummary}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <div>
                Submitted by{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {grievance.isConfidential && effectiveRole === 'STAFF'
                    ? 'Confidential Reporter'
                    : privateIdentity?.fullName || grievance.reporterLabel}
                </strong>{' '}
                on {grievance.createdAt.toLocaleString()}
              </div>
              <div className="font-mono-tabular">
                Target Due: {grievance.dueAt.toLocaleDateString()}
              </div>
            </div>
          </div>

          {/* Attachments */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Supporting Attachments ({attachments.length})
              </h2>
              {grievance.status !== 'CLOSED' && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  <FileUp className="h-3.5 w-3.5" />
                  <span>{uploadingAtt ? 'Verifying...' : 'Upload Evidence'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={handleAddAttachment}
                    disabled={uploadingAtt}
                    className="hidden"
                  />
                </label>
              )}
            </div>
            {attError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{attError}</p>
            )}

            {attachments.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                No files attached to this grievance.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {att.originalFilename}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {att.fileType} · {Math.round(att.fileSize / 1024)} KB
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadAttachment(att)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Communication Thread */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Communication History
              </h2>
            </div>

            <div className="mt-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl border p-3.5 text-sm ${
                    msg.messageType === 'system_message'
                      ? 'border-slate-200 bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400'
                      : msg.authorRole === 'STUDENT'
                        ? 'border-blue-200/80 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/30'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {msg.authorName} · {msg.authorRole}
                    </span>
                    <span className="font-mono-tabular">{msg.createdAt.toLocaleString()}</span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                    {msg.body}
                  </p>
                </div>
              ))}
            </div>

            {grievance.status !== 'CLOSED' && (
              <form onSubmit={handleSendMessage} className="mt-4 space-y-2.5">
                <textarea
                  rows={3}
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  maxLength={2000}
                  placeholder={
                    grievance.isConfidential
                      ? 'Send a reply (your identity remains masked as Confidential Reporter)...'
                      : 'Write a message to the assigned coordinator...'
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sendingMsg || !messageBody.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2A56] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{sendingMsg ? 'Sending...' : 'Send Message'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Resolution Satisfaction & Reopen (Student) */}
          {(grievance.status === 'RESOLVED' || grievance.status === 'CLOSED') && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Resolution Feedback & Case Closure
              </h2>

              {feedback ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="flex items-center gap-1 text-amber-500">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-4 w-4 ${s <= feedback.rating ? 'fill-amber-400' : 'text-slate-300'}`}
                      />
                    ))}
                    <span className="ml-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Rated {feedback.rating} / 5
                    </span>
                  </div>
                  {feedback.comments && (
                    <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
                      {feedback.comments}
                    </p>
                  )}
                </div>
              ) : (
                effectiveRole === 'STUDENT' && (
                  <form onSubmit={handleSubmitFeedback} className="space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Rate Resolution:
                      </span>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setRating(s)}
                          aria-label={`Rate ${s} stars`}
                          className="p-1"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              s <= rating
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={feedbackComment}
                      onChange={(e) => setFeedbackComment(e.target.value)}
                      maxLength={1000}
                      placeholder="Optional comments on resolution speed and helpfulness..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {fbError && <p className="text-xs text-red-600">{fbError}</p>}
                    <button
                      type="submit"
                      disabled={submittingFb}
                      className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      {submittingFb ? 'Saving Rating...' : 'Submit Satisfaction Feedback'}
                    </button>
                  </form>
                )
              )}

              {effectiveRole === 'STUDENT' && grievance.status === 'RESOLVED' && (
                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      {grievance.reopenDeadlineAt
                        ? `Reopen window open until ${grievance.reopenDeadlineAt.toLocaleDateString()}.`
                        : 'You may confirm closure or request a review if unresolved.'}
                    </div>
                    <button
                      type="button"
                      disabled={reopening}
                      onClick={() => handleStudentAction('CLOSED')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Confirm & Close Case</span>
                    </button>
                  </div>

                  {canReopenCheck.allowed && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Reason if issue remains unresolved..."
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={reopening}
                        onClick={() => handleStudentAction('REOPENED')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Reopen Grievance</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Visual 8-Stage Timeline + Event History + QR */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Status Timeline
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Live progress from database events
            </p>

            {/* 8-stage checklist */}
            <ol className="mt-4 space-y-2.5">
              {TIMELINE_STAGES.map((stage, idx) => {
                const isDone = reachedStatuses.has(stage.status);
                const isCurrent = grievance.status === stage.status;
                return (
                  <li key={stage.status} className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                        isCurrent
                          ? 'bg-[#0F2A56] text-white dark:bg-teal-500'
                          : isDone
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                            : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                      }`}
                    >
                      {idx + 1}
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-semibold ${
                          isCurrent || isDone
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {stage.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {stage.description}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Actual Chronological DB History */}
            <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Recorded Events ({history.length})
              </h3>
              <div className="mt-3 space-y-2.5">
                {history.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {entry.newStatus.replace('_', ' ')}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.createdAt.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {entry.remarks}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      By {entry.changedByName} ({entry.changedByRole})
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <TrackingQrCard trackingCode={grievance.trackingCode} />

          {grievance.isConfidential && (
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
              <span>
                Confidentiality active: assigned staff see &ldquo;Confidential Reporter&rdquo; instead of your personal identity.
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
