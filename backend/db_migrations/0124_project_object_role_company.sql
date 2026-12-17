-- Company selected for a role before its contact is known.
-- When the contact is known, only company_contact_id is set and the company comes from the contact.
ALTER TABLE app.project_object_user_role
  ADD COLUMN company_id UUID REFERENCES app.company (id);

ALTER TABLE app.project_object_user_role
  DROP CONSTRAINT check_ids_not_both_null;

ALTER TABLE app.project_object_user_role
  ADD CONSTRAINT check_role_assignee_not_null
    CHECK (user_id IS NOT NULL OR company_contact_id IS NOT NULL OR company_id IS NOT NULL),
  ADD CONSTRAINT check_role_company_without_contact
    CHECK (company_id IS NULL OR (user_id IS NULL AND company_contact_id IS NULL));
