-- Portable PostgreSQL Schema Reference for External Deployments (Supabase / Neon / Cloud SQL)
-- Active AI Studio deployment uses Firestore + hardened firestore.rules (see firebase-blueprint.json).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE SEQUENCE IF NOT EXISTS grievance_tracking_seq START 1 INCREMENT 1;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid TEXT NOT NULL UNIQUE,
  university_id VARCHAR(40),
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  role VARCHAR(16) NOT NULL CHECK (role IN ('STUDENT', 'STAFF', 'ADMIN')) DEFAULT 'STUDENT',
  department VARCHAR(120) NOT NULL DEFAULT 'Computer Engineering & Applications',
  preferred_language VARCHAR(4) NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS grievance_categories (
  id VARCHAR(64) PRIMARY KEY,
  category_name VARCHAR(80) NOT NULL UNIQUE,
  department VARCHAR(120) NOT NULL,
  default_priority VARCHAR(16) NOT NULL CHECK (default_priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  expected_resolution_hours INTEGER NOT NULL CHECK (expected_resolution_hours > 0),
  escalation_threshold_hours INTEGER NOT NULL CHECK (escalation_threshold_hours > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS grievances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_code VARCHAR(32) NOT NULL UNIQUE DEFAULT ('GLA-' || EXTRACT(YEAR FROM NOW())::TEXT || '-' || LPAD(nextval('grievance_tracking_seq')::TEXT, 4, '0')),
  student_id UUID NOT NULL REFERENCES users(id),
  category VARCHAR(80) NOT NULL,
  department VARCHAR(120) NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 20 AND 4000),
  location VARCHAR(160),
  status VARCHAR(32) NOT NULL CHECK (status IN ('SUBMITTED', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'AWAITING_STUDENT', 'RESOLVED', 'CLOSED', 'REOPENED')) DEFAULT 'SUBMITTED',
  assigned_staff_id UUID REFERENCES users(id),
  priority VARCHAR(16) NOT NULL CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')) DEFAULT 'MEDIUM',
  is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
  is_escalated BOOLEAN NOT NULL DEFAULT FALSE,
  escalated_at TIMESTAMPTZ,
  due_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  reopen_deadline_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grievances_student_id ON grievances(student_id);
CREATE INDEX IF NOT EXISTS idx_grievances_assigned_staff_id ON grievances(assigned_staff_id);
CREATE INDEX IF NOT EXISTS idx_grievances_status ON grievances(status);
CREATE INDEX IF NOT EXISTS idx_grievances_due_at ON grievances(due_at);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID NOT NULL REFERENCES grievances(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  message_type VARCHAR(24) NOT NULL CHECK (message_type IN ('student_message', 'staff_message', 'internal_note', 'system_message')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID NOT NULL REFERENCES grievances(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES users(id),
  storage_path TEXT NOT NULL,
  original_filename VARCHAR(180) NOT NULL,
  file_type VARCHAR(64) NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 716800),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID NOT NULL UNIQUE REFERENCES grievances(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comments VARCHAR(1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS grievance_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grievance_id UUID NOT NULL REFERENCES grievances(id) ON DELETE CASCADE,
  previous_status VARCHAR(32),
  new_status VARCHAR(32) NOT NULL,
  changed_by UUID NOT NULL REFERENCES users(id),
  remarks VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grievance_id UUID NOT NULL REFERENCES grievances(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(400) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES users(id),
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id UUID NOT NULL,
  details VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
