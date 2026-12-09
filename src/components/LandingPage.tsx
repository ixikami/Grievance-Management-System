import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  GraduationCap,
  KeyRound,
  Lock,
  Moon,
  Shield,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { t } from '../shared/i18n.ts';
import type { UserRole } from '../shared/types.ts';
import { FaqsTabContent, HelplinesTabContent } from './HelpAndProfileView.tsx';

type LandingTab = 'overview' | 'faqs' | 'helplines';

interface LandingPageProps {
  onEnterPortal: (initialView?: 'dashboard' | 'submit' | 'grievances') => void;
  pendingTrackingCode: string | null;
}

export function LandingPage({ onEnterPortal, pendingTrackingCode }: LandingPageProps) {
  const {
    isAuthenticated,
    authError,
    signingInRole,
    effectiveRole,
    config,
    refreshConfig,
    signInWithGoogle,
    signInWithDemoId,
    theme,
    toggleTheme,
    language,
    setLanguage,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<LandingTab>(() => {
    const hash = window.location.hash.toLowerCase();
    if (hash === '#faq' || hash === '#faqs') return 'faqs';
    if (hash === '#helpline' || hash === '#helplines') return 'helplines';
    return 'overview';
  });
  const [pendingSectionAnchor, setPendingSectionAnchor] = useState<string | null>(null);
  const [trackHintOpen, setTrackHintOpen] = useState(Boolean(pendingTrackingCode));
  const [trackCodeInput, setTrackCodeInput] = useState(pendingTrackingCode || '');
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [selectedModalRole, setSelectedModalRole] = useState<UserRole>('STUDENT');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab === 'overview' && pendingSectionAnchor) {
      const target = document.getElementById(pendingSectionAnchor);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      setPendingSectionAnchor(null);
    }
  }, [activeTab, pendingSectionAnchor]);

  useEffect(() => {
    if (!signInModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setSignInModalOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [signInModalOpen]);

  useEffect(() => {
    if (!signInModalOpen) return;
    if (!loginId) {
      const firstAccount = config.demoAccounts.find((a) => a.role === selectedModalRole);
      if (firstAccount) {
        setLoginId(firstAccount.loginId);
      }
    }
  }, [signInModalOpen, selectedModalRole, config.demoAccounts, loginId]);

  function openSignInModal(role: UserRole) {
    setSelectedModalRole(role);
    setModalError(null);
    const defaultAcc = config.demoAccounts.find((a) => a.role === role);
    setLoginId(defaultAcc ? defaultAcc.loginId : '');
    setSignInModalOpen(true);
    void refreshConfig();
  }

  function handleSelectModalRole(role: UserRole) {
    setSelectedModalRole(role);
    setModalError(null);
    const defaultAcc = config.demoAccounts.find((a) => a.role === role);
    setLoginId(defaultAcc ? defaultAcc.loginId : '');
  }

  function selectLandingTab(tab: LandingTab, sectionId?: string) {
    setActiveTab(tab);
    if (tab === 'overview' && sectionId) {
      setPendingSectionAnchor(sectionId);
      window.history.replaceState({}, '', `#${sectionId}`);
    } else if (tab === 'faqs') {
      window.history.replaceState({}, '', '#faqs');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'helplines') {
      window.history.replaceState({}, '', '#helplines');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function handleRoleSignIn(role: UserRole) {
    if (isAuthenticated && effectiveRole === role) {
      setSignInModalOpen(false);
      onEnterPortal(role === 'STUDENT' ? 'dashboard' : undefined);
      return;
    }
    openSignInModal(role);
  }

  async function handleGoogleRoleSignIn(role: UserRole) {
    setModalError(null);
    await signInWithGoogle(role);
    setSignInModalOpen(false);
  }

  async function handleDemoCredentialsSubmit(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);
    const trimmedId = loginId.trim();
    if (!trimmedId) {
      setModalError('Please enter or select a Demo Login ID.');
      return;
    }
    if (!config.demoPasscodeConfigured && password.trim().length < 6) {
      setModalError('Choose a session password with at least 6 characters.');
      return;
    }
    if (!password.trim()) {
      setModalError('Please enter your demo password.');
      return;
    }

    try {
      await signInWithDemoId({
        loginId: trimmedId,
        password,
        expectedRole: selectedModalRole,
        isFirstRunSetup: !config.demoPasscodeConfigured,
      });
      setPassword('');
      setSignInModalOpen(false);
      onEnterPortal(selectedModalRole === 'STUDENT' ? 'dashboard' : undefined);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  }

  async function handlePrimarySubmit() {
    if (isAuthenticated) {
      onEnterPortal('submit');
      return;
    }
    openSignInModal('STUDENT');
  }

  async function handleTrackAction() {
    if (isAuthenticated) {
      onEnterPortal('grievances');
      return;
    }
    setTrackHintOpen(true);
  }

  const navLinkClass = (selected: boolean) =>
    `py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
      selected
        ? 'border-[#0F2A56] text-[#0F2A56] dark:border-teal-400 dark:text-teal-400'
        : 'border-transparent text-slate-600 hover:text-[#0F2A56] dark:text-slate-300 dark:hover:text-white'
    }`;

  const rolePortals: {
    role: UserRole;
    title: string;
    subtitle: string;
    buttonLabel: string;
    icon: React.ReactNode;
    primary?: boolean;
  }[] = [
    {
      role: 'STUDENT',
      title: 'Student Portal',
      subtitle: 'Submit new grievances, upload evidence, track live timelines, and message staff.',
      buttonLabel: t(language, 'signInStudent'),
      icon: <GraduationCap className="h-5 w-5 text-[#0F2A56] dark:text-teal-400" />,
      primary: true,
    },
    {
      role: 'STAFF',
      title: 'Staff Portal',
      subtitle: 'Review assigned grievances, add internal investigation notes, and update status.',
      buttonLabel: t(language, 'signInStaff'),
      icon: <UserCheck className="h-5 w-5 text-[#0F2A56] dark:text-teal-400" />,
    },
    {
      role: 'ADMIN',
      title: 'Admin Portal',
      subtitle: 'Triage grievances, assign coordinators, monitor escalations, and audit system logs.',
      buttonLabel: t(language, 'signInAdmin'),
      icon: <Shield className="h-5 w-5 text-[#0F2A56] dark:text-teal-400" />,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090E1A] dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0B1120]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={() => selectLandingTab('overview')}
            className="text-left text-lg font-bold tracking-tight text-[#0F2A56] dark:text-white whitespace-nowrap shrink-0"
          >
            {t(language, 'brandName')}
          </button>

          <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
            <button
              type="button"
              onClick={() => selectLandingTab('overview')}
              className={navLinkClass(activeTab === 'overview')}
            >
              {t(language, 'navHome')}
            </button>
            <button
              type="button"
              onClick={() => selectLandingTab('overview', 'how-it-works')}
              className={navLinkClass(false)}
            >
              {t(language, 'navHowItWorks')}
            </button>
            <button
              type="button"
              onClick={() => selectLandingTab('overview', 'confidentiality')}
              className={navLinkClass(false)}
            >
              {t(language, 'navPrivacy')}
            </button>
            <button
              type="button"
              onClick={() => selectLandingTab('faqs')}
              className={navLinkClass(activeTab === 'faqs')}
            >
              {t(language, 'navFaq')}
            </button>
            <button
              type="button"
              onClick={() => selectLandingTab('helplines')}
              className={navLinkClass(activeTab === 'helplines')}
            >
              {t(language, 'navHelplines')}
            </button>
          </nav>

          <div className="shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => onEnterPortal('dashboard')}
                className="rounded-lg bg-[#0F2A56] px-4 py-2 text-sm font-medium text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0"
              >
                Open Portal
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openSignInModal('STUDENT')}
                className="rounded-lg bg-[#0F2A56] px-4 py-2 text-sm font-medium text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0"
              >
                {t(language, 'signInGoogle')}
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top">
        {/* Non-sticky Mobile Tab Strip */}
        <div className="md:hidden border-b border-slate-200 bg-white px-6 py-2.5 dark:border-slate-800 dark:bg-[#0D1424]">
          <div className="flex items-center gap-5 overflow-x-auto">
            <button
              type="button"
              onClick={() => selectLandingTab('overview')}
              className={navLinkClass(activeTab === 'overview')}
            >
              {t(language, 'navHome')}
            </button>
            <button
              type="button"
              onClick={() => selectLandingTab('faqs')}
              className={navLinkClass(activeTab === 'faqs')}
            >
              {t(language, 'navFaq')}
            </button>
            <button
              type="button"
              onClick={() => selectLandingTab('helplines')}
              className={navLinkClass(activeTab === 'helplines')}
            >
              {t(language, 'navHelplines')}
            </button>
          </div>
        </div>

        {activeTab === 'faqs' ? (
          <section className="mx-auto max-w-6xl px-6 py-10 sm:py-14">
            <button
              type="button"
              onClick={() => selectLandingTab('overview')}
              className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0F2A56] dark:text-slate-400 dark:hover:text-teal-400 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to {t(language, 'navHome')}</span>
            </button>
            <FaqsTabContent />
          </section>
        ) : activeTab === 'helplines' ? (
          <section className="mx-auto max-w-4xl px-6 py-10 sm:py-14">
            <button
              type="button"
              onClick={() => selectLandingTab('overview')}
              className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0F2A56] dark:text-slate-400 dark:hover:text-teal-400 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to {t(language, 'navHome')}</span>
            </button>
            <HelplinesTabContent />
          </section>
        ) : (
          <>
            {/* Hero Split */}
            <section className="mx-auto max-w-6xl px-6 pt-12 pb-16 lg:pt-16">
              {authError && (
                <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  {authError}
                </div>
              )}

              <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
                <div className="flex flex-col justify-between lg:col-span-7">
                  <div>
                    <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      GLA University, Mathura · Official Student Grievance Cell
                    </p>
                    <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl dark:text-white [text-wrap:balance]">
                      {t(language, 'heroTitle')}
                    </h1>
                    <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                      {t(language, 'heroSubtitle')}
                    </p>

                    <div className="mt-8 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={handlePrimarySubmit}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#0F2A56] px-6 py-3 text-sm font-semibold text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>{t(language, 'ctaSubmit')}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={handleTrackAction}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <FileSearch className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                        <span>{t(language, 'ctaTrack')}</span>
                      </button>
                    </div>

                    {trackHintOpen && !isAuthenticated && (
                      <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex items-start gap-3">
                          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                          <div className="flex-1 text-sm">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              Sign in required for privacy-protected tracking
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              To prevent unauthorized status lookup by guessing tracking IDs, please sign in with your{' '}
                              <span className="font-mono-tabular font-medium">@gla.ac.in</span> account or Demo ID to view{' '}
                              {trackCodeInput ? (
                                <span className="font-mono-tabular font-semibold">{trackCodeInput}</span>
                              ) : (
                                'your grievances'
                              )}
                              .
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={trackCodeInput}
                                onChange={(e) => setTrackCodeInput(e.target.value)}
                                placeholder="Optional: GLA-2026-0001"
                                aria-label="Tracking ID"
                                className="w-48 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono-tabular text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => openSignInModal('STUDENT')}
                                className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
                              >
                                Sign In to Track
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-10 flex flex-wrap items-center gap-6 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <span>@gla.ac.in Verified Access</span>
                    <span aria-hidden="true">·</span>
                    <span>24h–72h SLA Tracking</span>
                    <span aria-hidden="true">·</span>
                    <span>Confidential Reporter Mode</span>
                    <div className="ml-auto flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setLanguage(language === 'en' ? 'hi' : 'en')}
                        className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {language === 'en' ? 'EN / हिंदी' : 'हिंदी / EN'}
                      </button>
                      <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label="Toggle color theme"
                        className="rounded-md border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800">
                    <img
                      src="/src/assets/images/hero_gla_campus_1796796671486.jpg"
                      alt="GLA University Mathura academic campus building and walkway"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-5 text-white">
                      <div className="text-xs font-medium text-teal-300">NH-19, Chaumuhan, Mathura</div>
                      <div className="mt-1 text-sm font-semibold">
                        Direct digital bridge to Academic, Hostel, Examination &amp; Proctor Cells
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Role-Specific Sign In Access */}
              <div id="portal-signin" className="mt-10 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Role-Based University Sign In
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Sign in with a Dummy Login ID &amp; Password for academic evaluation or use your verified @gla.ac.in Google account.
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Demo ID &amp; Password · Google @gla.ac.in
                  </span>
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-3">
                  {rolePortals.map((portal) => {
                    const isLoading = signingInRole === portal.role;
                    const sampleDemoAccount = config.demoAccounts.find((a) => a.role === portal.role);
                    return (
                      <div
                        key={portal.role}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div>
                          <div className="flex items-center gap-2.5">
                            {portal.icon}
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                              {portal.title}
                            </h3>
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {portal.subtitle}
                          </p>
                          {config.demoLoginEnabled && sampleDemoAccount && (
                            <p className="mt-2 font-mono-tabular text-[11px] font-medium text-teal-800 dark:text-teal-400">
                              Demo ID: {sampleDemoAccount.loginId}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={signingInRole !== null}
                          onClick={() => handleRoleSignIn(portal.role)}
                          className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                            portal.primary
                              ? 'bg-[#0F2A56] text-white hover:bg-[#173B75] dark:bg-teal-600 dark:hover:bg-teal-500'
                              : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span>{isLoading ? 'Signing In...' : portal.buttonLabel}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 4-column SLA & Process Strip */}
              <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: 'Target First Response',
                    value: '24 Hours',
                    note: 'Automatic receipt & tracking ID',
                  },
                  {
                    label: 'Redressal Stages',
                    value: '8 Stages',
                    note: 'Audit-logged status timeline',
                  },
                  {
                    label: 'Post-Resolution Review',
                    value: '7 Days',
                    note: 'Feedback & policy reopen window',
                  },
                  {
                    label: 'Campus Coverage',
                    value: '10 Categories',
                    note: 'Academic, Hostel, Exams & ICC',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">{item.label}</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
                      {item.value}
                    </div>
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.note}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* How It Works */}
            <section
              id="how-it-works"
              className="border-t border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-[#0D1424]"
            >
              <div className="mx-auto max-w-6xl px-6">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  How Campus Grievance Redressal Works
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
                  Every complaint passes through verifiable milestones stored directly in the university database.
                </p>

                <div className="mt-8 grid gap-6 md:grid-cols-3">
                  {[
                    {
                      num: '01. Submit Online',
                      desc: 'Log in with your @gla.ac.in account, select a category, attach evidence (PNG, JPG, WEBP, or PDF), and optionally enable Confidential Mode.',
                    },
                    {
                      num: '02. Coordinator Review',
                      desc: 'The Grievance Cell assigns the concerned department coordinator or hostel warden. Communicate directly inside the portal thread.',
                    },
                    {
                      num: '03. Resolution & Rating',
                      desc: 'Receive status notifications at each step. Once resolved, rate your experience or reopen within 7 days if the issue persists.',
                    },
                  ].map((step) => (
                    <div
                      key={step.num}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-900/70"
                    >
                      <h3 className="text-base font-semibold text-[#0F2A56] dark:text-teal-400">
                        {step.num}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {step.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Confidentiality & Privacy */}
            <section id="confidentiality" className="mx-auto max-w-6xl px-6 py-16">
              <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-5">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-200 dark:border-slate-800 dark:bg-slate-800">
                    <img
                      src="/src/assets/images/campus_support_desk_1796796672662.jpg"
                      alt="GLA University private student consultation desk"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
                <div className="lg:col-span-7">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Privacy &amp; Confidentiality Architecture</span>
                  </div>
                  <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Your Identity Remains Protected When Confidential Mode Is Enabled
                  </h2>
                  <ul className="mt-5 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                      <span>
                        <strong>Strict Student Isolation:</strong> Students can only view grievances submitted by their own account; tracking IDs never resolve publicly without authentication.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                      <span>
                        <strong>Confidential Staff Masking:</strong> When flagged confidential, assigned staff see &ldquo;Confidential Reporter&rdquo; and message you via the portal without accessing your name, email, or roll number.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                      <span>
                        <strong>Internal Note Boundary:</strong> Staff investigation notes are strictly isolated from student views, and attachments are verified by binary file signature before storage.
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Role Sign-In Modal */}
      {signInModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-signin-modal-title"
          onClick={() => setSignInModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="role-signin-modal-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  Sign In to GLA Grievance Portal
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Choose a portal role and authenticate with a Demo ID &amp; Password or official @gla.ac.in Google account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSignInModalOpen(false)}
                aria-label="Close sign-in options"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Role Selector Tabs */}
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
              {rolePortals.map((portal) => {
                const active = selectedModalRole === portal.role;
                return (
                  <button
                    key={portal.role}
                    type="button"
                    onClick={() => handleSelectModalRole(portal.role)}
                    className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0F2A56] text-white dark:bg-teal-600'
                        : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {portal.role === 'STUDENT' ? 'Student' : portal.role === 'STAFF' ? 'Staff' : 'Admin'}
                  </button>
                );
              })}
            </div>

            {config.demoLoginEnabled && (
              <form onSubmit={handleDemoCredentialsSubmit} className="mt-5 space-y-4">
                {(() => {
                  const roleAccounts = config.demoAccounts.filter((a) => a.role === selectedModalRole);
                  if (roleAccounts.length === 0) return null;
                  return (
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Quick-Fill Demo Account ({selectedModalRole})
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {roleAccounts.map((acc) => {
                          const isSelected = loginId.trim().toUpperCase() === acc.loginId.toUpperCase();
                          return (
                            <button
                              key={acc.loginId}
                              type="button"
                              onClick={() => {
                                setLoginId(acc.loginId);
                                setModalError(null);
                              }}
                              className={`rounded-lg border p-2.5 text-left transition-colors ${
                                isSelected
                                  ? 'border-[#0F2A56] bg-slate-100 dark:border-teal-500 dark:bg-slate-800'
                                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="font-mono-tabular text-xs font-bold text-[#0F2A56] dark:text-teal-400">
                                {acc.loginId}
                              </div>
                              <div className="mt-0.5 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                                {acc.label}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="demo-login-id"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Demo Login ID
                    </label>
                    <input
                      id="demo-login-id"
                      type="text"
                      required
                      value={loginId}
                      onChange={(e) => setLoginId(e.target.value)}
                      placeholder={
                        selectedModalRole === 'STUDENT'
                          ? 'GLA-STU-2026'
                          : selectedModalRole === 'STAFF'
                            ? 'GLA-STF-108'
                            : 'GLA-ADM-001'
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0F2A56] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="demo-login-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {config.demoPasscodeConfigured ? 'Demo Password' : 'Set Session Password'}
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="demo-login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={config.demoPasscodeConfigured ? 1 : 6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={config.demoPasscodeConfigured ? 'Enter demo password' : 'Min 6 characters'}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0F2A56] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {!config.demoPasscodeConfigured ? (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                    <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <strong>First-Run Academic Demo Setup:</strong> Set any password (at least 6 characters) once. It unlocks all Student, Staff, and Admin demo IDs for this session without needing real university emails.
                    </span>
                  </div>
                ) : config.demoPasscodeSource === 'env' ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Enter the demo password configured in <span className="font-mono-tabular font-medium">DEMO_LOGIN_PASSCODE</span> (Settings → Secrets) to sign in as{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedModalRole}</span>.
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Enter your session demo password to sign in directly as this{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{selectedModalRole}</span>.
                  </p>
                )}

                {modalError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                    {modalError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingInRole !== null}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F2A56] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173B75] disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors whitespace-nowrap"
                >
                  <span>
                    {signingInRole !== null
                      ? 'Verifying Credentials...'
                      : !config.demoPasscodeConfigured
                        ? `Initialize Password & Sign In (${selectedModalRole})`
                        : `Sign In as ${selectedModalRole === 'STUDENT' ? 'Student' : selectedModalRole === 'STAFF' ? 'Staff' : 'Admin'}`}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}

            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Or use official GLA University Google authentication:
              </div>
              <button
                type="button"
                disabled={signingInRole !== null}
                onClick={() => handleGoogleRoleSignIn(selectedModalRole)}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <span>
                  {signingInRole === selectedModalRole
                    ? 'Opening Google Sign-In...'
                    : `Continue with Google (@gla.ac.in) as ${selectedModalRole}`}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-slate-50 py-8 dark:border-slate-800 dark:bg-[#090E1A]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500 dark:text-slate-400">
          <span>GLA University, 17km Stone, NH-19, Mathura - 281406</span>
          <span>Campus Grievance Redressal Cell · Confidentiality &amp; SLA Audited</span>
        </div>
      </footer>
    </div>
  );
}
