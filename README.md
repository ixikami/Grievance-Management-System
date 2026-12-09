# GLA University Campus Grievance Management Portal

A full-stack, role-isolated grievance redressal portal for **GLA University, Mathura** built with React, TypeScript, Tailwind CSS, Express.js, Firebase Auth + Firestore (hardened via `firestore.rules`), and server-side Google Gemini AI triage.

---

## Folder Structure

```text
├── server.ts                       # Express server + Vite dev middleware + verified API routes
├── firebase-blueprint.json         # Entity schemas & Firestore collection map
├── firestore.rules                 # Zero-trust RBAC & PII-isolation security rules
├── security_spec.md                # Security invariants & adversarial payload test spec
├── eslint.config.mjs               # Firestore security rules ESLint config
├── .env.example                    # Environment variable template
├── docs/
│   └── postgres_schema.sql         # Portable PostgreSQL DDL reference (sequences & indexes)
├── tests/
│   └── portal.test.ts              # Vitest validation, magic-byte, transition & rule tests
└── src/
    ├── App.tsx                     # Root SPA router & role-aware portal shell
    ├── index.css                   # Tailwind v4 + Light/Dark theme tokens + typography
    ├── context/AuthContext.tsx     # @gla.ac.in Auth, gated DEMO_MODE persona switcher, theme, i18n
    ├── lib/
    │   ├── firebase.ts             # Firebase client initialization + startup connection check
    │   ├── firestoreErrors.ts      # Structured permission error context helper
    │   ├── grievanceService.ts     # Atomic sequence tracking IDs, CRUD, timeline, notifications
    │   └── seedService.ts          # Idempotent demo data & GLA category seeder
    ├── server/
    │   ├── firebaseAdmin.ts        # Firebase Admin ID token verification
    │   └── aiService.ts            # Server-side @google/genai wrapper reading GEMINI_MODEL
    ├── shared/
    │   ├── types.ts                # Domain interfaces
    │   ├── constants.ts            # GLA departments, categories, SLA matrix, helplines, FAQs
    │   ├── validation.ts           # Zod schemas, magic-byte inspector, transition matrix, PII scrub
    │   └── i18n.ts                 # English & Hindi translation dictionary
    └── components/
        ├── LandingPage.tsx         # University home, login-protected tracking, FAQ & policy bot
        ├── PortalShell.tsx         # Role-specific sidebars, breadcrumbs, theme & demo switcher
        ├── StudentDashboard.tsx    # Student KPIs, resolution progress & recent updates
        ├── SubmitGrievanceForm.tsx # 3-step submission, draft save, AI triage, QR receipt
        ├── MyGrievancesView.tsx    # Search, filter, sort & paginated student cases
        ├── GrievanceDetailView.tsx # 8-stage DB timeline, attachments, chat, 1-5 rating & reopen
        ├── StaffInboxView.tsx      # 3-pane inbox, Reply vs Private Note, AI reply draft
        ├── AdminConsoleView.tsx    # Admin KPIs, smart assignment, SLA config, recurring scan, audits
        ├── NotificationsView.tsx   # Role-specific notification center
        ├── HelpAndProfileView.tsx  # Helplines, FAQ assistant & profile/language editor
        └── StatusVisuals.tsx       # Semantic status/priority indicators, QR card & safety banner
```

---

## Environment Variables (`.env.example`)

| Variable | Purpose | Default |
|---|---|---|
| `GEMINI_API_KEY` | Server-side Gemini API key (configured via Secrets panel) | Required for AI features |
| `GEMINI_MODEL` | Configurable Gemini model ID | `gemini-4-hydrogen` |
| `ALLOWED_EMAIL_DOMAIN` | Enforced university email domain on sign-in | `gla.ac.in` |
| `DEMO_MODE` | Enables separate seeded Student/Staff/Admin demo views (`false` in prod) | `true` |
| `ATTACHMENT_SIGNING_SECRET` | Optional HMAC secret for attachment validation digests | Ephemeral dev secret |

---

## REST API Documentation

All authenticated routes require `Authorization: Bearer <Firebase_ID_Token>` verified server-side against `ALLOWED_EMAIL_DOMAIN`.

- `GET /api/config` — Returns public runtime config (`allowedEmailDomain`, `demoMode`, `aiConfigured`, `reopenWindowDays`, `maxAttachmentBytes`).
- `POST /api/auth/session` — Verifies Firebase ID token, `email_verified`, and `@gla.ac.in` membership on the server.
- `GET /api/demo/personas` — Returns seeded demo personas only when `DEMO_MODE=true` and caller is an authorized preview tester.
- `POST /api/attachments/validate` — Validates PNG/JPEG/WEBP/PDF binary magic bytes, enforces `<= 700 KB` limit, sanitizes filename, and returns an HMAC verification digest.
- `POST /api/ai/classify` — Rate-limited server-side Gemini triage suggesting category, department, priority, and summary (strips explicit PII; fails gracefully without blocking submission).
- `POST /api/ai/staff-draft` — Generates a polite draft response for staff review (never auto-sent).
- `POST /api/ai/duplicates` — Compares anonymized same-category pre-filtered cases to detect recurring campus issues.
- `POST /api/ai/faq` — Public/authenticated FAQ assistant grounded strictly in university policy (no access to private tickets).

---

## Local Setup, Testing & Deployment

1. **Install dependencies**: `npm install`
2. **Configure secrets**: Set `GEMINI_API_KEY` (and optional `GEMINI_MODEL`, `DEMO_MODE="false"` for production) in environment / Secrets panel.
3. **Run development server**: `npm run dev` (starts Express + Vite on port `3000`).
4. **Run security rule lint & automated tests**:
   - `npx eslint firestore.rules`
   - `npm test`
   - `npm run lint`
5. **Production build & start**:
   - `npm run build`
   - `NODE_ENV=production npm start`
