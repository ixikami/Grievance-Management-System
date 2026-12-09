import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck,
  HelpCircle,
  Lock,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import QRCode from 'qrcode';
import { GLA_EMERGENCY_CONTACTS, PRIORITY_LABELS, STATUS_LABELS } from '../shared/constants.ts';
import type { GrievancePriority, GrievanceStatus } from '../shared/types.ts';

export function StatusIndicator({ status }: { status: GrievanceStatus }) {
  const map: Record<
    GrievanceStatus,
    { classes: string; icon: React.ReactNode }
  > = {
    SUBMITTED: {
      classes: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
      icon: <FileCheck className="h-3.5 w-3.5" />,
    },
    ACKNOWLEDGED: {
      classes: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    },
    UNDER_REVIEW: {
      classes: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
      icon: <Eye className="h-3.5 w-3.5" />,
    },
    ASSIGNED: {
      classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
      icon: <UserCheck className="h-3.5 w-3.5" />,
    },
    IN_PROGRESS: {
      classes: 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
      icon: <Clock className="h-3.5 w-3.5" />,
    },
    AWAITING_STUDENT: {
      classes: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
      icon: <HelpCircle className="h-3.5 w-3.5" />,
    },
    RESOLVED: {
      classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    },
    CLOSED: {
      classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      icon: <Lock className="h-3.5 w-3.5" />,
    },
    REOPENED: {
      classes: 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
      icon: <RefreshCw className="h-3.5 w-3.5" />,
    },
  };

  const cfg = map[status] || map.SUBMITTED;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${cfg.classes}`}
    >
      {cfg.icon}
      <span>{STATUS_LABELS[status] || status}</span>
    </span>
  );
}

export function PriorityIndicator({ priority }: { priority: GrievancePriority }) {
  const styles: Record<GrievancePriority, string> = {
    LOW: 'text-slate-600 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700',
    MEDIUM: 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/50 dark:border-blue-800',
    HIGH: 'text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800',
    URGENT: 'text-red-700 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:border-red-800',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${styles[priority]}`}
    >
      {priority === 'URGENT' && <AlertOctagon className="h-3 w-3" />}
      {priority === 'HIGH' && <AlertTriangle className="h-3 w-3" />}
      <span>{PRIORITY_LABELS[priority]}</span>
    </span>
  );
}

export function SafetyHelplineBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-900/60 dark:bg-red-950/30">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold text-red-900 dark:text-red-200">
            {GLA_EMERGENCY_CONTACTS.title}
          </h4>
          {!compact && (
            <p className="mt-1 text-xs leading-relaxed text-red-800/90 dark:text-red-200/80">
              {GLA_EMERGENCY_CONTACTS.subtitle}
            </p>
          )}
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            {GLA_EMERGENCY_CONTACTS.helplines.map((h) => (
              <div
                key={h.label}
                className="flex items-start gap-2 rounded-lg border border-red-200/80 bg-white/80 px-3 py-2 text-xs dark:border-red-900/50 dark:bg-slate-900/70"
              >
                <PhoneCall className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{h.label}</div>
                  <div className="font-mono-tabular text-red-700 dark:text-red-300">{h.value}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function TrackingQrCard({ trackingCode }: { trackingCode: string }) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const trackUrl = `${window.location.origin}/?track=${encodeURIComponent(trackingCode)}`;

  useEffect(() => {
    QRCode.toDataURL(trackUrl, {
      width: 144,
      margin: 1,
      color: { dark: '#0F2A56', light: '#FFFFFF' },
    })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [trackUrl]);

  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5 dark:border-slate-700">
        {dataUrl ? (
          <img src={dataUrl} alt={`Tracking QR for ${trackingCode}`} className="h-full w-full" />
        ) : (
          <div className="h-full w-full bg-slate-100" />
        )}
      </div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Login-Protected Tracking QR
        </div>
        <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-slate-900 dark:text-slate-100">
          {trackingCode}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Links directly to your sign-in-protected tracking page. Contains no personal details.
        </p>
      </div>
    </div>
  );
}
