import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  MessageSquare,
  PhoneCall,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  GLA_DEPARTMENTS,
  GLA_EMERGENCY_CONTACTS,
  GLA_FAQ_ITEMS,
} from '../shared/constants.ts';
import type { SupportedLanguage } from '../shared/types.ts';
import { SafetyHelplineBanner } from './StatusVisuals.tsx';

export function FaqsTabContent() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [faqQuery, setFaqQuery] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const filteredFaqs = GLA_FAQ_ITEMS.filter(
    (item) =>
      item.q.toLowerCase().includes(faqQuery.toLowerCase()) ||
      item.a.toLowerCase().includes(faqQuery.toLowerCase())
  );

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (question.trim().length < 3 || loading) return;
    setLoading(true);
    try {
      const res = await fetch('/api/ai/faq', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: question.trim() }),
      });
      const json = await res.json();
      setAnswer(json.answer || 'Please consult the approved FAQs on this page.');
    } catch {
      setAnswer('Assistant is temporarily unavailable. Please refer to the FAQ list.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Frequently Asked Questions
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Official answers on grievance filing, confidential mode, SLA timelines, and the 7-day reopen policy.
          </p>
        </div>

        <input
          type="search"
          value={faqQuery}
          onChange={(e) => setFaqQuery(e.target.value)}
          placeholder="Search FAQs..."
          aria-label="Filter FAQs"
          className="w-full sm:w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0F2A56] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>

      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7">
          {filteredFaqs.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              No FAQ entries match &ldquo;{faqQuery}&rdquo;. Try clearing your search or ask the Policy FAQ Assistant.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
              {filteredFaqs.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-slate-900 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <span>{item.q}</span>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <MessageSquare className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>GLA Policy FAQ Assistant</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Ask general portal policy questions (submission steps, SLA timelines, or confidentiality). This assistant has no access to private grievance records.
            </p>

            <form onSubmit={handleAsk} className="mt-4 space-y-3">
              <textarea
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g., How long does hostel complaint resolution take?"
                aria-label="Ask a policy question"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0F2A56] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={loading || question.trim().length < 3}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F2A56] px-4 py-2 text-sm font-medium text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{loading ? 'Checking Policy...' : 'Ask Policy Assistant'}</span>
              </button>
            </form>

            {answer && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                {answer}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const ESCALATION_AUTHORITIES = [
  {
    authority: 'Chief Proctor & Anti-Ragging Squad',
    scope: '24x7 immediate campus security, ragging prevention, physical threats, or hostel emergencies',
    contact: '+91-5662-250900 / Ext. 100',
    availability: '24x7 Emergency Response',
  },
  {
    authority: 'Internal Complaints Committee (ICC)',
    scope: 'Confidential statutory redressal for sexual harassment or gender-based misconduct',
    contact: 'icc@gla.ac.in · Academic Block 1, Room 108',
    availability: 'Mon–Sat · 09:00–17:00 (Urgent on-call)',
  },
  {
    authority: 'Medical & Counseling Wellness Center',
    scope: 'Immediate medical care, psychological counseling, and student mental health support',
    contact: '+91-5662-250911 · Near Main Gate',
    availability: '24x7 Campus Dispensary',
  },
  {
    authority: 'UGC National Anti-Ragging Helpline',
    scope: 'National statutory toll-free helpline and external escalation oversight',
    contact: '1800-180-5522 (Toll-Free)',
    availability: '24x7 National Toll-Free',
  },
];

export function HelplinesTabContent() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
          Campus Helplines &amp; Escalation Authorities
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Direct 24x7 GLA University safety contacts, Internal Complaints Committee desk, and national toll-free support.
        </p>
      </div>

      <SafetyHelplineBanner />

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldAlert className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>Authority Contact Directory</span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Use these direct contacts alongside or prior to filing an online grievance when immediate human intervention is required.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {GLA_EMERGENCY_CONTACTS.helplines.map((item, idx) => {
            const detail = ESCALATION_AUTHORITIES[idx];
            return (
              <div
                key={item.label}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {detail ? detail.authority : item.label}
                  </div>
                  {detail && (
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {detail.scope}
                    </p>
                  )}
                </div>

                <div className="shrink-0 sm:text-right">
                  <div className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-[#0F2A56] dark:text-teal-400">
                    <PhoneCall className="h-3.5 w-3.5" />
                    <span>{item.value}</span>
                  </div>
                  {detail && (
                    <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 sm:justify-end dark:text-slate-400">
                      <Clock className="h-3 w-3" />
                      <span>{detail.availability}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
          <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-white">
              Central Student Grievance Redressal Cell
            </div>
            <p className="mt-1">
              Academic Block 1, Ground Floor · GLA University, 17km Stone, NH-19, Chaumuhan, Mathura - 281406 ·
              In-person walk-in hours: Monday to Saturday, 09:30 AM – 05:00 PM.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FaqsView() {
  return (
    <div className="mx-auto max-w-5xl">
      <FaqsTabContent />
    </div>
  );
}

export function HelplinesView() {
  return (
    <div className="mx-auto max-w-4xl">
      <HelplinesTabContent />
    </div>
  );
}

export function ProfileView() {
  const { profile, effectiveRole, activePersona, updateOwnProfile } = useAuth();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [universityId, setUniversityId] = useState(profile?.universityId || '');
  const [department, setDepartment] = useState(
    profile?.department || GLA_DEPARTMENTS[0]
  );
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(
    profile?.preferredLanguage || 'en'
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await updateOwnProfile({
        fullName,
        universityId,
        department,
        preferredLanguage,
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Account Profile</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Your role ({effectiveRole}) is verified server-side and cannot be self-modified.
        </p>
      </div>

      {activePersona && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          Currently previewing seeded demo persona: <strong>{activePersona.label}</strong>. Profile edits below apply to your signed-in account ({profile?.email}).
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <label className="block text-xs font-medium text-slate-500">University Email</label>
          <input
            type="text"
            disabled
            value={profile?.email || ''}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Full Name
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              GLA University Roll / Employee ID
            </label>
            <input
              type="text"
              maxLength={40}
              value={universityId}
              onChange={(e) => setUniversityId(e.target.value)}
              placeholder="e.g., 2615000421"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Department
            </label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {GLA_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Preferred Language
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
            </select>
          </div>
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}
        {saved && (
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>Profile saved.</span>
          </div>
        )}

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#0F2A56] px-5 py-2 text-xs font-semibold text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
