import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../shared/constants.ts';
import type { DemoPersona, SupportedLanguage, UserProfile, UserRole } from '../shared/types.ts';
import { auth, db, googleProvider } from '../lib/firebase.ts';
import { setDemoSessionTokenGetter } from '../lib/grievanceService.ts';
import { ensureDemoPortalSeeded } from '../lib/seedService.ts';

export interface DemoAccountOption {
  loginId: string;
  role: UserRole;
  label: string;
  department: string;
}

interface RuntimeConfig {
  allowedEmailDomain: string;
  demoMode: boolean;
  demoLoginEnabled: boolean;
  demoPasscodeConfigured: boolean;
  demoPasscodeSource: 'env' | 'session' | 'none';
  demoAccounts: DemoAccountOption[];
  aiConfigured: boolean;
  reopenWindowDays: number;
  maxAttachmentBytes: number;
}

export interface RoleMismatchState {
  intendedRole: UserRole;
  actualRole: UserRole;
  email: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  isAuthenticated: boolean;
  authMode: 'firebase' | 'demo' | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  roleMismatch: RoleMismatchState | null;
  signingInRole: UserRole | null;
  config: RuntimeConfig;
  demoPersonas: DemoPersona[];
  activePersona: DemoPersona | null;
  effectiveUid: string;
  effectiveRole: UserRole;
  effectiveName: string;
  effectiveEmail: string;
  effectiveUniversityId: string;
  theme: 'light' | 'dark';
  language: SupportedLanguage;
  toggleTheme: () => void;
  setLanguage: (lang: SupportedLanguage) => void;
  refreshConfig: () => Promise<void>;
  signInWithGoogle: (intendedRole?: UserRole) => Promise<void>;
  signInWithDemoId: (params: {
    loginId: string;
    password: string;
    expectedRole?: UserRole;
    isFirstRunSetup?: boolean;
  }) => Promise<void>;
  clearRoleMismatch: () => void;
  logout: () => Promise<void>;
  switchDemoPersona: (personaId: string | null) => void;
  updateOwnProfile: (updates: {
    fullName: string;
    universityId: string;
    department: string;
    preferredLanguage: SupportedLanguage;
  }) => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [demoToken, setDemoToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [roleMismatch, setRoleMismatch] = useState<RoleMismatchState | null>(null);
  const [signingInRole, setSigningInRole] = useState<UserRole | null>(null);
  const [config, setConfig] = useState<RuntimeConfig>({
    allowedEmailDomain: 'gla.ac.in',
    demoMode: false,
    demoLoginEnabled: true,
    demoPasscodeConfigured: false,
    demoPasscodeSource: 'none',
    demoAccounts: [],
    aiConfigured: false,
    reopenWindowDays: 7,
    maxAttachmentBytes: 700 * 1024,
  });
  const [demoPersonas, setDemoPersonas] = useState<DemoPersona[]>([]);
  const [activePersona, setActivePersona] = useState<DemoPersona | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('gla_portal_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [language, setLanguageState] = useState<SupportedLanguage>('en');
  const intendedRoleRef = useRef<UserRole | null>(null);
  const demoTokenRef = useRef<string | null>(null);

  useEffect(() => {
    demoTokenRef.current = demoToken;
    setDemoSessionTokenGetter(() => demoTokenRef.current);
    return () => setDemoSessionTokenGetter(null);
  }, [demoToken]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('gla_portal_theme', theme);
  }, [theme]);

  const refreshConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data) setConfig(data);
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const applyIntendedRoleCheck = useCallback(
    (
      requestedRole: UserRole | null,
      loadedProfile: UserProfile,
      personasList: DemoPersona[],
      demoEnabled: boolean,
      isBootAdmin: boolean
    ) => {
      if (!requestedRole) {
        setRoleMismatch(null);
        return;
      }

      if (demoEnabled && isBootAdmin && personasList.length > 0) {
        if (requestedRole === 'STUDENT') {
          const studentPersona = personasList.find((p) => p.role === 'STUDENT') || null;
          setActivePersona(studentPersona);
          setRoleMismatch(null);
          return;
        }
        if (requestedRole === 'STAFF') {
          const staffPersona = personasList.find((p) => p.role === 'STAFF') || null;
          setActivePersona(staffPersona);
          setRoleMismatch(null);
          return;
        }
        setActivePersona(null);
        setRoleMismatch(null);
        return;
      }

      if (requestedRole !== loadedProfile.role) {
        setActivePersona(null);
        setRoleMismatch({
          intendedRole: requestedRole,
          actualRole: loadedProfile.role,
          email: loadedProfile.email,
        });
      } else {
        setActivePersona(null);
        setRoleMismatch(null);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthError(null);
      setFirebaseUser(user);

      if (!user) {
        // Keep active demo session untouched if signed in via Dummy ID + Password
        if (!demoTokenRef.current) {
          setProfile(null);
          setDemoPersonas([]);
          setActivePersona(null);
          setRoleMismatch(null);
        }
        intendedRoleRef.current = null;
        setAuthReady(true);
        return;
      }

      // Firebase Google Sign-In supersedes any in-memory demo session
      demoTokenRef.current = null;
      setDemoToken(null);

      try {
        const token = await user.getIdToken();
        const sessionRes = await fetch('/api/auth/session', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });

        if (!sessionRes.ok) {
          const errBody = await sessionRes.json().catch(() => ({}));
          await signOut(auth);
          setProfile(null);
          setRoleMismatch(null);
          intendedRoleRef.current = null;
          setAuthError(
            errBody.error ||
              'Access is restricted to verified @gla.ac.in university Google accounts.'
          );
          setAuthReady(true);
          return;
        }

        const sessionData = await sessionRes.json();
        const userRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userRef);
        const isBootAdmin =
          (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

        let loadedProfile: UserProfile;
        if (userSnap.exists()) {
          const raw = userSnap.data();
          loadedProfile = {
            uid: String(raw.uid),
            universityId: String(raw.universityId || ''),
            fullName: String(raw.fullName || user.displayName || 'GLA Member'),
            email: String(raw.email || user.email),
            role: isBootAdmin ? 'ADMIN' : (raw.role as UserRole),
            department: String(raw.department || 'Computer Engineering & Applications'),
            preferredLanguage: (raw.preferredLanguage as SupportedLanguage) || 'en',
            createdAt: new Date(),
            updatedAt: new Date(),
          };
        } else {
          const initialRole: UserRole = isBootAdmin ? 'ADMIN' : 'STUDENT';
          const defaultName = user.displayName || user.email?.split('@')[0] || 'GLA Student';
          await setDoc(userRef, {
            uid: user.uid,
            universityId: isBootAdmin ? 'ADM-GLA-001' : '',
            fullName: defaultName,
            email: user.email,
            role: initialRole,
            department: 'Computer Engineering & Applications',
            preferredLanguage: 'en',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          loadedProfile = {
            uid: user.uid,
            universityId: isBootAdmin ? 'ADM-GLA-001' : '',
            fullName: defaultName,
            email: user.email || '',
            role: initialRole,
            department: 'Computer Engineering & Applications',
            preferredLanguage: 'en',
            createdAt: new Date(),
            updatedAt: new Date(),
          };
        }

        setProfile(loadedProfile);
        setLanguageState(loadedProfile.preferredLanguage || 'en');

        if (isBootAdmin) {
          void ensureDemoPortalSeeded(user.uid);
        }

        let loadedPersonas: DemoPersona[] = [];
        if (sessionData.demoMode && sessionData.isBootstrappedAdmin) {
          const demoRes = await fetch('/api/demo/personas', {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (demoRes.ok) {
            const demoJson = await demoRes.json();
            loadedPersonas = demoJson.personas || [];
            setDemoPersonas(loadedPersonas);
          }
        } else {
          setDemoPersonas([]);
          setActivePersona(null);
        }

        const requestedRole = intendedRoleRef.current;
        intendedRoleRef.current = null;
        applyIntendedRoleCheck(
          requestedRole,
          loadedProfile,
          loadedPersonas,
          Boolean(sessionData.demoMode),
          isBootAdmin
        );
      } catch (err) {
        console.error('Auth hydration error:', err);
        setAuthError('Could not verify your university session. Please try signing in again.');
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [applyIntendedRoleCheck]);

  const signInWithGoogle = useCallback(
    async (intendedRole?: UserRole) => {
      setAuthError(null);
      setRoleMismatch(null);
      const targetRole = intendedRole ?? null;
      intendedRoleRef.current = targetRole;
      setSigningInRole(targetRole);
      try {
        const result = await signInWithPopup(auth, googleProvider);
        if (profile && !demoTokenRef.current && result.user.uid === profile.uid) {
          const isBootAdmin =
            (profile.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
          intendedRoleRef.current = null;
          applyIntendedRoleCheck(
            targetRole,
            profile,
            demoPersonas,
            config.demoMode,
            isBootAdmin
          );
        }
      } catch (err) {
        intendedRoleRef.current = null;
        const message = err instanceof Error ? err.message : 'Sign-in was cancelled.';
        if (!message.includes('popup-closed-by-user')) {
          setAuthError(message);
        }
      } finally {
        setSigningInRole(null);
      }
    },
    [applyIntendedRoleCheck, config.demoMode, demoPersonas, profile]
  );

  const signInWithDemoId = useCallback(
    async (params: {
      loginId: string;
      password: string;
      expectedRole?: UserRole;
      isFirstRunSetup?: boolean;
    }) => {
      setAuthError(null);
      setRoleMismatch(null);
      setSigningInRole(params.expectedRole ?? 'STUDENT');
      try {
        let res = await fetch(
          params.isFirstRunSetup ? '/api/auth/demo-bootstrap' : '/api/auth/demo-login',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              loginId: params.loginId.trim(),
              password: params.password,
              expectedRole: params.expectedRole,
            }),
          }
        );

        // If client had stale config and server already configured a passcode, sync config and retry login
        if (params.isFirstRunSetup && res.status === 409) {
          await refreshConfig();
          res = await fetch('/api/auth/demo-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              loginId: params.loginId.trim(),
              password: params.password,
              expectedRole: params.expectedRole,
            }),
          });
        }

        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.token || !json.user) {
          throw new Error(json.error || 'Could not sign in with those credentials.');
        }

        if (auth.currentUser) {
          await signOut(auth);
        }

        const loaded: UserProfile = {
          uid: String(json.user.uid),
          universityId: String(json.user.universityId || ''),
          fullName: String(json.user.fullName),
          email: String(json.user.email),
          role: json.user.role as UserRole,
          department: String(json.user.department || 'Computer Engineering & Applications'),
          preferredLanguage: (json.user.preferredLanguage as SupportedLanguage) || 'en',
          createdAt: new Date(json.user.createdAt || Date.now()),
          updatedAt: new Date(json.user.updatedAt || Date.now()),
        };

        demoTokenRef.current = String(json.token);
        setDemoToken(String(json.token));
        setActivePersona(null);
        setDemoPersonas([]);
        setProfile(loaded);
        setLanguageState(loaded.preferredLanguage || 'en');
        setConfig((prev) => ({
          ...prev,
          demoPasscodeConfigured: true,
          demoPasscodeSource: prev.demoPasscodeSource === 'env' ? 'env' : 'session',
        }));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Sign-in failed.';
        setAuthError(message);
        throw err;
      } finally {
        setSigningInRole(null);
      }
    },
    [refreshConfig]
  );

  const clearRoleMismatch = useCallback(() => {
    setRoleMismatch(null);
  }, []);

  const logout = useCallback(async () => {
    intendedRoleRef.current = null;
    setRoleMismatch(null);
    setActivePersona(null);
    demoTokenRef.current = null;
    setDemoToken(null);
    setProfile(null);
    if (auth.currentUser) {
      await signOut(auth);
    }
  }, []);

  const switchDemoPersona = useCallback(
    (personaId: string | null) => {
      if (!config.demoMode || demoPersonas.length === 0) return;
      if (!personaId) {
        setActivePersona(null);
        return;
      }
      const match = demoPersonas.find((p) => p.id === personaId) || null;
      setActivePersona(match);
    },
    [config.demoMode, demoPersonas]
  );

  const updateOwnProfile = useCallback(
    async (updates: {
      fullName: string;
      universityId: string;
      department: string;
      preferredLanguage: SupportedLanguage;
    }) => {
      if (!profile) return;
      if (demoTokenRef.current) {
        const res = await fetch('/api/demo-portal/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${demoTokenRef.current}`,
          },
          body: JSON.stringify(updates),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || 'Unable to save profile.');
        }
        setProfile({
          ...profile,
          ...updates,
          updatedAt: new Date(),
        });
        setLanguageState(updates.preferredLanguage);
        return;
      }

      if (!firebaseUser) return;
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        fullName: updates.fullName.trim(),
        universityId: updates.universityId.trim(),
        department: updates.department,
        preferredLanguage: updates.preferredLanguage,
        updatedAt: serverTimestamp(),
      });
      setProfile({
        ...profile,
        ...updates,
        updatedAt: new Date(),
      });
      setLanguageState(updates.preferredLanguage);
    },
    [firebaseUser, profile]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLanguageState(lang);
  }, []);

  const getIdToken = useCallback(async () => {
    if (demoTokenRef.current) return demoTokenRef.current;
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const isAuthenticated = Boolean((firebaseUser || demoToken) && profile);
  const authMode: 'firebase' | 'demo' | null = demoToken
    ? 'demo'
    : firebaseUser
      ? 'firebase'
      : null;

  const effectiveUid =
    activePersona && activePersona.role !== 'ADMIN'
      ? activePersona.uid
      : profile?.uid || '';
  const effectiveRole: UserRole = activePersona?.role || profile?.role || 'STUDENT';
  const effectiveName = activePersona?.fullName || profile?.fullName || '';
  const effectiveEmail = activePersona?.email || profile?.email || '';
  const effectiveUniversityId = activePersona?.universityId || profile?.universityId || '';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        isAuthenticated,
        authMode,
        profile,
        authReady,
        authError,
        roleMismatch,
        signingInRole,
        config,
        demoPersonas,
        activePersona,
        effectiveUid,
        effectiveRole,
        effectiveName,
        effectiveEmail,
        effectiveUniversityId,
        theme,
        language,
        toggleTheme,
        setLanguage,
        refreshConfig,
        signInWithGoogle,
        signInWithDemoId,
        clearRoleMismatch,
        logout,
        switchDemoPersona,
        updateOwnProfile,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
