-- Phase 1: Full relational + pgvector schema for Proofr

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS candidate_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  headline VARCHAR(255) NOT NULL DEFAULT '',
  education JSONB NOT NULL DEFAULT '[]'::jsonb,
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  demonstrated_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  experience JSONB NOT NULL DEFAULT '[]'::jsonb,
  interests JSONB NOT NULL DEFAULT '[]'::jsonb,
  inferred_interests JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  technologies JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_resume_path TEXT,
  raw_resume_text TEXT,
  extraction_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  profile_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  embedding vector(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS candidate_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  technologies JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_text TEXT NOT NULL DEFAULT '',
  embedding vector(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS startups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  normalized_name VARCHAR(255) NOT NULL,
  website TEXT NOT NULL,
  domain VARCHAR(255) NOT NULL UNIQUE,
  industry VARCHAR(255),
  description TEXT,
  product TEXT,
  problem_solved TEXT,
  technologies JSONB NOT NULL DEFAULT '[]'::jsonb,
  location VARCHAR(255),
  source VARCHAR(120) NOT NULL,
  source_url TEXT NOT NULL,
  hiring_status VARCHAR(40) NOT NULL DEFAULT 'unknown'
    CHECK (hiring_status IN ('verified_open', 'uncertain', 'none_found', 'unknown')),
  job_opening_url TEXT,
  verification_status VARCHAR(40) NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('verified', 'probable', 'pending', 'rejected')),
  last_checked_at TIMESTAMPTZ,
  embedding vector(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS founders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  startup_id UUID NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  role VARCHAR(160) NOT NULL,
  profile_url TEXT,
  bio TEXT,
  background JSONB NOT NULL DEFAULT '{}'::jsonb,
  identity_status VARCHAR(32) NOT NULL DEFAULT 'unverified'
    CHECK (identity_status IN ('verified', 'probable', 'unverified', 'conflicting')),
  identity_confidence INTEGER NOT NULL DEFAULT 0
    CHECK (identity_confidence >= 0 AND identity_confidence <= 100),
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS founder_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_id UUID NOT NULL REFERENCES founders(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  source_url TEXT,
  discovery_method VARCHAR(80) NOT NULL DEFAULT 'unknown',
  verification_status VARCHAR(40) NOT NULL DEFAULT 'unverified'
    CHECK (
      verification_status IN (
        'publicly_listed',
        'pattern_confirmed_passive',
        'smtp_mailbox_confirmed',
        'smtp_catch_all_candidate',
        'syntax_valid',
        'domain_valid',
        'smtp_inconclusive',
        'unverified',
        'conflicting'
      )
    ),
  confidence_score INTEGER NOT NULL DEFAULT 0
    CHECK (confidence_score >= 0 AND confidence_score <= 100),
  syntax_valid BOOLEAN NOT NULL DEFAULT FALSE,
  mx_valid BOOLEAN NOT NULL DEFAULT FALSE,
  check_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (founder_id, email)
);

CREATE TABLE IF NOT EXISTS evidence_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(40) NOT NULL
    CHECK (entity_type IN ('startup', 'founder', 'founder_contact', 'candidate_profile', 'match', 'email_draft')),
  entity_id UUID NOT NULL,
  source_url TEXT NOT NULL,
  claim TEXT NOT NULL,
  snippet TEXT,
  collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES candidate_profiles(id) ON DELETE CASCADE,
  startup_id UUID NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  relevant_project_id UUID REFERENCES candidate_projects(id) ON DELETE SET NULL,
  score NUMERIC(5,2) NOT NULL CHECK (score >= 0 AND score <= 100),
  score_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  explanation TEXT NOT NULL DEFAULT '',
  evidence_used JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, startup_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL REFERENCES founders(id) ON DELETE CASCADE,
  startup_id UUID NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
  status VARCHAR(32) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'contacted', 'replied', 'meeting_set', 'completed')),
  intended_email VARCHAR(255) NOT NULL,
  test_mode BOOLEAN NOT NULL DEFAULT TRUE CHECK (test_mode = TRUE),
  actual_test_recipient VARCHAR(255),
  outreach_angle TEXT,
  personalisation_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction VARCHAR(16) NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sending', 'sent', 'failed', 'received')),
  intended_recipient VARCHAR(255),
  actual_recipient VARCHAR(255),
  message_id VARCHAR(255) UNIQUE,
  in_reply_to VARCHAR(255),
  references_header TEXT,
  evidence_used JSONB NOT NULL DEFAULT '[]'::jsonb,
  sent_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'completed', 'cancelled', 'rescheduled')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id UUID,
  action VARCHAR(80) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_candidate_projects_profile_id ON candidate_projects(profile_id);
CREATE INDEX IF NOT EXISTS idx_startups_normalized_name ON startups(normalized_name);
CREATE INDEX IF NOT EXISTS idx_startups_verification_status ON startups(verification_status);
CREATE INDEX IF NOT EXISTS idx_founders_startup_id ON founders(startup_id);
CREATE INDEX IF NOT EXISTS idx_founder_contacts_founder_id ON founder_contacts(founder_id);
CREATE INDEX IF NOT EXISTS idx_evidence_sources_entity ON evidence_sources(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_matches_profile_score ON matches(profile_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_user_status ON conversations(user_id, status);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_in_reply_to ON messages(in_reply_to);
CREATE INDEX IF NOT EXISTS idx_meetings_user_scheduled ON meetings(user_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user_created ON activity_logs(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_candidate_profiles_embedding
  ON candidate_profiles USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_candidate_projects_embedding
  ON candidate_projects USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_startups_embedding
  ON startups USING hnsw (embedding vector_cosine_ops);

-- Auto-update updated_at triggers
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_candidate_profiles_updated_at ON candidate_profiles;
CREATE TRIGGER trg_candidate_profiles_updated_at BEFORE UPDATE ON candidate_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_candidate_projects_updated_at ON candidate_projects;
CREATE TRIGGER trg_candidate_projects_updated_at BEFORE UPDATE ON candidate_projects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_startups_updated_at ON startups;
CREATE TRIGGER trg_startups_updated_at BEFORE UPDATE ON startups
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_founders_updated_at ON founders;
CREATE TRIGGER trg_founders_updated_at BEFORE UPDATE ON founders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_founder_contacts_updated_at ON founder_contacts;
CREATE TRIGGER trg_founder_contacts_updated_at BEFORE UPDATE ON founder_contacts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_matches_updated_at ON matches;
CREATE TRIGGER trg_matches_updated_at BEFORE UPDATE ON matches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_conversations_updated_at ON conversations;
CREATE TRIGGER trg_conversations_updated_at BEFORE UPDATE ON conversations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_messages_updated_at ON messages;
CREATE TRIGGER trg_messages_updated_at BEFORE UPDATE ON messages
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_meetings_updated_at ON meetings;
CREATE TRIGGER trg_meetings_updated_at BEFORE UPDATE ON meetings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();