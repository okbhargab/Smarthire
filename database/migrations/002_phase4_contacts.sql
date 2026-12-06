-- Phase 4: Add contact_type to founders and pattern_inferred_unverified status to founder_contacts

ALTER TABLE founders
  ADD COLUMN IF NOT EXISTS contact_type VARCHAR(32) NOT NULL DEFAULT 'founder'
  CHECK (contact_type IN ('founder', 'recruiter', 'senior_engineer'));

ALTER TABLE founder_contacts
  DROP CONSTRAINT IF EXISTS founder_contacts_verification_status_check;

ALTER TABLE founder_contacts
  ADD CONSTRAINT founder_contacts_verification_status_check
  CHECK (
    verification_status IN (
      'publicly_listed',
      'pattern_confirmed_passive',
      'smtp_mailbox_confirmed',
      'smtp_catch_all_candidate',
      'pattern_inferred_unverified',
      'syntax_valid',
      'domain_valid',
      'smtp_inconclusive',
      'unverified',
      'conflicting'
    )
  );