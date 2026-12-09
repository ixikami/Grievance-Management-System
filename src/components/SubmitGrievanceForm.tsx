import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Lock,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  listCategories,
  submitGrievance,
  type ValidatedAttachmentInput,
} from '../lib/grievanceService.ts';
import { DEFAULT_CATEGORIES, GLA_DEPARTMENTS } from '../shared/constants.ts';
import type {
  AIClassificationResult,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
} from '../shared/types.ts';
import {
  grievanceSubmissionSchema,
  hasSensitiveSafetySignals,
} from '../shared/validation.ts';
import { SafetyHelplineBanner, TrackingQrCard } from './StatusVisuals.tsx';

interface SubmitGrievanceFormProps {
  onViewGrievance: (grievanceId: string) => void;
  onBackToDashboard: () => void;
  onSubmitted?: (grievance: Grievance) => void;
}

export function SubmitGrievanceForm({
  onViewGrievance,
  onBackToDashboard,
  onSubmitted,
}: SubmitGrievanceFormProps) {
  const {
    effectiveUid,
    effectiveName,
    effectiveEmail,
    effectiveUniversityId,
    getIdToken,
  } = useAuth();

  const draftStorageKey = `gla_grievance_draft_${effectiveUid}`;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [categories, setCategories] = useState<GrievanceCategory[]>(DEFAULT_CATEGORIES);

  const [category, setCategory] = useState<string>(DEFAULT_CATEGORIES[0].name);
  const [department, setDepartment] = useState<string>(DEFAULT_CATEGORIES[0].department);
  const [priority, setPriority] = useState<GrievancePriority>('MEDIUM');
  const [location, setLocation] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [attachments, setAttachments] = useState<ValidatedAttachmentInput[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [aiResult, setAiResult] = useState<AIClassificationResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedGrievance, setSubmittedGrievance] = useState<Grievance | null>(null);
  const [draftSavedNotice, setDraftSavedNotice] = useState(false);

  useEffect(() => {
    listCategories().then((rows) => {
      const active = rows.filter((c) => c.isActive);
      if (active.length > 0) setCategories(active);
    });
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.category) setCategory(parsed.category);
        if (parsed.department) setDepartment(parsed.department);
        if (parsed.priority) setPriority(parsed.priority);
        if (parsed.location) setLocation(parsed.location);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.description) setDescription(parsed.description);
        if (typeof parsed.isConfidential === 'boolean') setIsConfidential(parsed.isConfidential);
      }
    } catch {
      // ignore malformed draft
    }
  }, [draftStorageKey]);

  function saveDraft() {
    try {
      localStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          category,
          department,
          priority,
          location,
          title,
          description,
          isConfidential,
        })
      );
      setDraftSavedNotice(true);
      setTimeout(() => setDraftSavedNotice(false), 2500);
    } catch {
      // ignore quota errors
    }
  }

  function handleCategoryChange(catName: string) {
    setCategory(catName);
    const match = categories.find((c) => c.name === catName);
    if (match) {
      setDepartment(match.department);
      setPriority(match.defaultPriority);
    }
  }

  async function handleRunAiClassification() {
    if (title.trim().length < 5 || description.trim().length < 20) {
      setAiMessage('Enter at least a 5-character title and 20-character description first.');
      return;
    }
    setAiLoading(true);
    setAiMessage(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/ai/classify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title, description, location }),
      });
      const json = await res.json();
      if (json.ok && json.data) {
        setAiResult(json.data);
      } else {
        setAiResult(null);
        setAiMessage(json.message || 'AI suggestion unavailable; continue with manual selection.');
      }
    } catch {
      setAiResult(null);
      setAiMessage('AI suggestion unavailable; you can still submit normally.');
    } finally {
      setAiLoading(false);
    }
  }

  function applyAiSuggestions() {
    if (!aiResult) return;
    setCategory(aiResult.suggestedCategory);
    setDepartment(aiResult.suggestedDepartment);
    setPriority(aiResult.suggestedPriority);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadError(null);
    setUploading(true);

    try {
      const token = await getIdToken();
      for (const file of files.slice(0, 3 - attachments.length)) {
        if (file.size > 700 * 1024) {
          setUploadError(`${file.name} exceeds the 700 KB limit.`);
          continue;
        }
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result || '');
            const base64 = result.includes(',') ? result.split(',')[1] : result;
            resolve(base64);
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
          setUploadError(data.error || `Rejected ${file.name}.`);
          continue;
        }

        setAttachments((prev) => [
          ...prev,
          {
            filename: data.sanitizedFilename,
            fileType: data.detectedMime,
            fileSize: data.fileSize,
            dataBase64: base64Data,
          },
        ]);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'File upload validation failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleFinalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = grievanceSubmissionSchema.safeParse({
      category,
      department,
      title,
      description,
      location: location || null,
      priority,
      isConfidential,
      consentAccepted,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'Please check the form fields.');
      return;
    }

    setSubmitting(true);
    try {
      const catConfig = categories.find((c) => c.name === category);
      const expectedHours = catConfig?.expectedResolutionHours || 48;

      const created = await submitGrievance({
        studentId: effectiveUid,
        studentName: effectiveName,
        studentEmail: effectiveEmail,
        studentUniversityId: effectiveUniversityId,
        category: parsed.data.category,
        department: parsed.data.department,
        title: parsed.data.title,
        description: parsed.data.description,
        location: parsed.data.location,
        priority: parsed.data.priority,
        isConfidential: parsed.data.isConfidential,
        expectedResolutionHours: expectedHours,
        aiSummary: aiResult?.summary || null,
        aiSuggestedCategory: aiResult?.suggestedCategory || null,
        aiSuggestedPriority: aiResult?.suggestedPriority || null,
        aiUrgencyFlag:
          Boolean(aiResult?.urgencyFlag) || hasSensitiveSafetySignals(category, description),
        attachments,
      });

      localStorage.removeItem(draftStorageKey);
      setSubmittedGrievance(created);
      onSubmitted?.(created);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not submit your grievance right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const showSafetyBanner = hasSensitiveSafetySignals(category, `${title} ${description}`);
  const selectedCatObj = categories.find((c) => c.name === category);

  if (submittedGrievance) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-7 w-7" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Your grievance has been successfully submitted.
          </h2>
        </div>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          An official acknowledgement has been recorded in your timeline and notifications center.
        </p>

        <div className="mt-6 grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/60">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Grievance Tracking ID</div>
            <div className="mt-0.5 font-mono-tabular text-lg font-bold text-[#0F2A56] dark:text-teal-400">
              {submittedGrievance.trackingCode}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Submission Date & Time</div>
            <div className="mt-0.5 font-mono-tabular text-sm font-medium text-slate-900 dark:text-slate-100">
              {submittedGrievance.createdAt.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Selected Category</div>
            <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
              {submittedGrievance.category}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Current Status & SLA</div>
            <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
              Submitted · Target within {selectedCatObj?.expectedResolutionHours || 48} hours
            </div>
          </div>
        </div>

        <div className="mt-5">
          <TrackingQrCard trackingCode={submittedGrievance.trackingCode} />
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onViewGrievance(submittedGrievance.id)}
            className="rounded-lg bg-[#0F2A56] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            View Grievance Timeline
          </button>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Submit a Grievance</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Step {step} of 3 · {step === 1 ? 'Category & Location' : step === 2 ? 'Description & AI Triage' : 'Evidence & Consent'}
          </p>
        </div>
        <button
          type="button"
          onClick={saveDraft}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {draftSavedNotice ? 'Draft Saved' : 'Save Draft'}
        </button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { n: 1 as const, label: '01. Category' },
          { n: 2 as const, label: '02. Narrative' },
          { n: 3 as const, label: '03. Privacy & Submit' },
        ].map((item) => (
          <button
            key={item.n}
            type="button"
            onClick={() => setStep(item.n)}
            className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              step === item.n
                ? 'border-[#0F2A56] bg-[#0F2A56] text-white dark:border-teal-600 dark:bg-teal-600'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {showSafetyBanner && <SafetyHelplineBanner compact />}

      <form
        onSubmit={handleFinalSubmit}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900"
      >
        {formError && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Grievance Category *
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} (Target SLA: {c.expectedResolutionHours}h)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Concerned Department
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {GLA_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Campus Location (Optional)
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  maxLength={160}
                  placeholder="e.g., AB-2 Room 204 or Wing C Hostel"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-lg bg-[#0F2A56] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                Continue to Description
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Grievance Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                minLength={5}
                maxLength={160}
                placeholder="Brief, clear summary of your grievance"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                  Detailed Description *
                </label>
                <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                  {description.length} / 4000 (min 20)
                </span>
              </div>
              <textarea
                rows={6}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                minLength={20}
                maxLength={4000}
                placeholder="Describe dates, sequence of events, and what resolution you are requesting..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Privacy notice: If you plan to enable Confidential Mode, avoid typing your name, phone number, or roll ID inside the narrative.
              </p>
            </div>

            {/* Stage 4: Optional AI Classification Panel */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F2A56] dark:text-teal-400">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>AI Triage Suggestion (Optional)</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Suggests category and priority from your text. Explicit emails/IDs are scrubbed on a best-effort basis; attachments are never sent.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunAiClassification}
                  disabled={aiLoading}
                  className="rounded-lg border border-teal-700/30 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300"
                >
                  {aiLoading ? 'Analyzing...' : 'Suggest Category & Priority'}
                </button>
              </div>

              {aiMessage && (
                <p className="mt-2.5 text-xs text-amber-700 dark:text-amber-300">{aiMessage}</p>
              )}

              {aiResult && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Suggested: {aiResult.suggestedCategory} · {aiResult.suggestedPriority} Priority
                    </span>
                    <button
                      type="button"
                      onClick={applyAiSuggestions}
                      className="rounded-md bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800"
                    >
                      Apply Suggestions
                    </button>
                  </div>
                  <div className="mt-1 text-slate-600 dark:text-slate-400">
                    Department: {aiResult.suggestedDepartment} · Summary: {aiResult.summary}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Priority Level
              </label>
              <div className="mt-1.5 grid grid-cols-4 gap-2">
                {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as GrievancePriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      priority === p
                        ? 'border-[#0F2A56] bg-[#0F2A56] text-white dark:border-teal-600 dark:bg-teal-600'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="rounded-lg bg-[#0F2A56] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                Continue to Evidence & Privacy
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Supporting Evidence (Optional, up to 3 files · max 700 KB each)
              </label>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Permitted formats: PNG, JPG, WEBP, PDF. Server validates actual file signatures.
              </p>

              <label className="mt-2.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:bg-slate-900">
                <FileUp className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>{uploading ? 'Verifying file signature...' : 'Select Evidence File'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleFileSelect}
                  disabled={uploading || attachments.length >= 3}
                  className="hidden"
                />
              </label>

              {uploadError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{uploadError}</p>
              )}

              {attachments.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {attachments.map((att, index) => (
                    <li
                      key={`${att.filename}-${index}`}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {att.filename} ({Math.round(att.fileSize / 1024)} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((_, idx) => idx !== index))
                        }
                        aria-label={`Remove ${att.filename}`}
                        className="text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isConfidential}
                  onChange={(e) => setIsConfidential(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0F2A56]"
                />
                <div className="text-sm">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                    <Lock className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                    <span>Enable Confidential Reporting Mode</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Hides your name, university email, and roll number from assigned staff (displayed as &ldquo;Confidential Reporter&rdquo;). Staff can still reply to you inside the portal. Senior Administrators retain restricted audit-logged access.
                  </p>
                </div>
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0F2A56]"
                />
                <span className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  I declare that the information submitted is truthful to the best of my knowledge and I consent to GLA University Grievance Cell reviewing this submission under institutional policy.
                </span>
              </label>
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#0F2A56] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {submitting ? 'Submitting Grievance...' : 'Submit Grievance'}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
