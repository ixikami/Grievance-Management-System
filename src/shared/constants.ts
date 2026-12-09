import type {
  DemoPersona,
  GrievanceCategory,
  GrievancePriority,
  GrievanceStatus,
  StaffDirectoryEntry,
  UserRole,
} from './types.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'mohd.arsh_cs26@gla.ac.in';
export const REOPEN_WINDOW_DAYS = 7;
export const MAX_ATTACHMENT_BYTES = 700 * 1024; // 700 KB per file (fits cleanly in Firestore doc < 1MB)

export const GLA_DEPARTMENTS = [
  'Computer Engineering & Applications',
  'Electronics & Communication Engineering',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Biotechnology',
  'Institute of Pharmaceutical Research',
  'Institute of Business Management',
  'Faculty of Law',
  'Applied Sciences & Humanities',
  'Hostel & Residential Life',
  'Campus Infrastructure & Maintenance',
  'Examination & Controller Cell',
  'Accounts & Scholarships',
  'Proctor & Internal Complaints Committee',
  'Transport & Fleet Operations',
  'Central Library & Laboratories',
] as const;

export const DEFAULT_CATEGORIES: GrievanceCategory[] = [
  {
    id: 'academic-issues',
    name: 'Academic Issues',
    department: 'Computer Engineering & Applications',
    defaultPriority: 'MEDIUM',
    expectedResolutionHours: 72,
    escalationThresholdHours: 96,
    isActive: true,
  },
  {
    id: 'faculty-related',
    name: 'Faculty-related Complaints',
    department: 'Applied Sciences & Humanities',
    defaultPriority: 'HIGH',
    expectedResolutionHours: 48,
    escalationThresholdHours: 72,
    isActive: true,
  },
  {
    id: 'hostel-issues',
    name: 'Hostel Issues',
    department: 'Hostel & Residential Life',
    defaultPriority: 'HIGH',
    expectedResolutionHours: 36,
    escalationThresholdHours: 48,
    isActive: true,
  },
  {
    id: 'infrastructure-maintenance',
    name: 'Infrastructure and Maintenance',
    department: 'Campus Infrastructure & Maintenance',
    defaultPriority: 'MEDIUM',
    expectedResolutionHours: 48,
    escalationThresholdHours: 72,
    isActive: true,
  },
  {
    id: 'examination-results',
    name: 'Examination and Results',
    department: 'Examination & Controller Cell',
    defaultPriority: 'HIGH',
    expectedResolutionHours: 48,
    escalationThresholdHours: 72,
    isActive: true,
  },
  {
    id: 'fees-scholarships',
    name: 'Fees and Scholarships',
    department: 'Accounts & Scholarships',
    defaultPriority: 'MEDIUM',
    expectedResolutionHours: 72,
    escalationThresholdHours: 120,
    isActive: true,
  },
  {
    id: 'harassment-misconduct',
    name: 'Harassment and Misconduct',
    department: 'Proctor & Internal Complaints Committee',
    defaultPriority: 'URGENT',
    expectedResolutionHours: 24,
    escalationThresholdHours: 36,
    isActive: true,
  },
  {
    id: 'transportation',
    name: 'Transportation',
    department: 'Transport & Fleet Operations',
    defaultPriority: 'MEDIUM',
    expectedResolutionHours: 48,
    escalationThresholdHours: 72,
    isActive: true,
  },
  {
    id: 'library-laboratory',
    name: 'Library and Laboratory',
    department: 'Central Library & Laboratories',
    defaultPriority: 'MEDIUM',
    expectedResolutionHours: 48,
    escalationThresholdHours: 72,
    isActive: true,
  },
  {
    id: 'other',
    name: 'Other',
    department: 'Campus Infrastructure & Maintenance',
    defaultPriority: 'LOW',
    expectedResolutionHours: 96,
    escalationThresholdHours: 144,
    isActive: true,
  },
];

export const TIMELINE_STAGES: { status: GrievanceStatus; label: string; description: string }[] = [
  { status: 'SUBMITTED', label: 'Submitted', description: 'Grievance logged with tracking ID.' },
  { status: 'ACKNOWLEDGED', label: 'Acknowledged', description: 'Receipt acknowledged by Grievance Cell.' },
  { status: 'UNDER_REVIEW', label: 'Under Review', description: 'Initial triage and policy verification.' },
  { status: 'ASSIGNED', label: 'Assigned to Staff', description: 'Routed to responsible department coordinator.' },
  { status: 'IN_PROGRESS', label: 'Investigation / In Progress', description: 'Active investigation and action underway.' },
  { status: 'AWAITING_STUDENT', label: 'Awaiting Student Info', description: 'Additional clarification requested.' },
  { status: 'RESOLVED', label: 'Resolved', description: 'Resolution recorded and awaiting feedback.' },
  { status: 'CLOSED', label: 'Closed', description: 'Case finalized and archived.' },
];

export const STATUS_LABELS: Record<GrievanceStatus, string> = {
  SUBMITTED: 'Submitted',
  ACKNOWLEDGED: 'Acknowledged',
  UNDER_REVIEW: 'Under Review',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  AWAITING_STUDENT: 'Awaiting Student',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
  REOPENED: 'Reopened',
};

export const PRIORITY_LABELS: Record<GrievancePriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  URGENT: 'Urgent',
};

export const STAFF_ALLOWED_TRANSITIONS: Record<GrievanceStatus, GrievanceStatus[]> = {
  SUBMITTED: ['ACKNOWLEDGED', 'UNDER_REVIEW', 'IN_PROGRESS'],
  ACKNOWLEDGED: ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED'],
  UNDER_REVIEW: ['IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED'],
  ASSIGNED: ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED'],
  IN_PROGRESS: ['AWAITING_STUDENT', 'RESOLVED'],
  AWAITING_STUDENT: ['IN_PROGRESS', 'RESOLVED'],
  REOPENED: ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED'],
  RESOLVED: ['CLOSED'],
  CLOSED: [],
};

export const ADMIN_ALLOWED_TRANSITIONS: Record<GrievanceStatus, GrievanceStatus[]> = {
  SUBMITTED: ['ACKNOWLEDGED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  ACKNOWLEDGED: ['UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED', 'CLOSED'],
  UNDER_REVIEW: ['ASSIGNED', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED', 'CLOSED'],
  ASSIGNED: ['UNDER_REVIEW', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['ASSIGNED', 'AWAITING_STUDENT', 'RESOLVED', 'CLOSED'],
  AWAITING_STUDENT: ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['REOPENED', 'CLOSED'],
  CLOSED: ['REOPENED'],
  REOPENED: ['UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED', 'CLOSED'],
};

export const GLA_EMERGENCY_CONTACTS = {
  title: 'Immediate Support & Confidential Safety Authorities',
  subtitle:
    'If you are experiencing harassment, ragging, threats, or an urgent campus safety issue, do not wait for online ticket review—contact GLA University human authorities directly:',
  helplines: [
    { label: 'Chief Proctor & Anti-Ragging Helpline (24x7)', value: '+91-5662-250900 / Ext. 100' },
    { label: 'Internal Complaints Committee (ICC)', value: 'icc@gla.ac.in · Academic Block 1, Room 108' },
    { label: 'Campus Medical & Counseling Wellness Center', value: '+91-5662-250911 · Near Main Gate' },
    { label: 'UGC National Anti-Ragging Helpline', value: '1800-180-5522 (Toll-Free)' },
  ],
};

export const GLA_FAQ_ITEMS = [
  {
    q: 'How do I submit a campus grievance?',
    a: 'Sign in with your @gla.ac.in university Google account, click "Submit Grievance", select the relevant category, provide a clear description (at least 20 characters), attach optional supporting files, and submit to receive your GLA tracking ID.',
  },
  {
    q: 'How can I track my complaint status?',
    a: 'All grievance tracking requires university sign-in to protect your privacy. Open "My Grievances" or scan your acknowledgement QR code after signing in to view your live chronological timeline.',
  },
  {
    q: 'What does Confidential Reporting hide?',
    a: 'Enabling Confidential Mode hides your name, @gla.ac.in email, and university roll number from assigned department staff, showing you as "Confidential Reporter". Staff can still message you through the portal. Only authorized Senior Administrators can view reporter details when required for formal inquiry. Please avoid writing your name or roll number inside the description or attachments.',
  },
  {
    q: 'How long does resolution normally take?',
    a: 'Target resolution windows depend on category: Harassment & Misconduct (24h), Hostel Issues (36h), Infrastructure & Exams (48h), and Academic or Fee matters (72h). Overdue cases are automatically flagged for administrative escalation.',
  },
  {
    q: 'Can I reopen a grievance if I am unsatisfied?',
    a: 'Yes. Once a grievance is marked Resolved, you have a 7-day reopen window to submit a satisfaction rating and request a review if the issue persists.',
  },
];

export const SEEDED_STAFF_DIRECTORY: StaffDirectoryEntry[] = [
  {
    uid: 'demo-staff-priya',
    fullName: 'Dr. Priya Verma',
    department: 'Computer Engineering & Applications',
    designation: 'Faculty Grievance Coordinator',
    isActive: true,
  },
  {
    uid: 'demo-staff-raghav',
    fullName: 'Mr. Raghavendra Singh',
    department: 'Hostel & Residential Life',
    designation: 'Chief Hostel Warden',
    isActive: true,
  },
  {
    uid: 'demo-staff-anita',
    fullName: 'Dr. Anita Kulkarni',
    department: 'Proctor & Internal Complaints Committee',
    designation: 'ICC Presiding Officer',
    isActive: true,
  },
  {
    uid: 'demo-staff-vikram',
    fullName: 'Er. Vikram Chauhan',
    department: 'Campus Infrastructure & Maintenance',
    designation: 'Estate & Maintenance Engineer',
    isActive: true,
  },
];

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    id: 'student',
    uid: 'demo-student-aarav',
    fullName: 'Aarav Sharma',
    email: 'aarav.sharma_cs26@gla.ac.in',
    universityId: '2615000421',
    role: 'STUDENT',
    department: 'Computer Engineering & Applications',
    label: 'Student View (Aarav Sharma)',
  },
  {
    id: 'staff',
    uid: 'demo-staff-priya',
    fullName: 'Dr. Priya Verma',
    email: 'priya.verma@gla.ac.in',
    universityId: 'FAC-CEA-108',
    role: 'STAFF',
    department: 'Computer Engineering & Applications',
    label: 'Staff View (Dr. Priya Verma)',
  },
  {
    id: 'admin',
    uid: 'demo-admin-dean',
    fullName: 'Prof. S. K. Dubey (Dean Grievance Cell)',
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    universityId: 'ADM-GLA-001',
    role: 'ADMIN',
    department: 'Proctor & Internal Complaints Committee',
    label: 'Admin View (Grievance Cell)',
  },
];

export function canRoleSeePersona(role: UserRole): boolean {
  return role === 'ADMIN';
}
