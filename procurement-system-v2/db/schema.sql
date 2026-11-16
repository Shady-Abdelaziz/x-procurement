-- Purchase request system schema. Money is integer halalas (1 SAR = 100).
-- Timestamps are ISO 8601 UTC text; delegation dates are YYYY-MM-DD (Riyadh).

CREATE TABLE IF NOT EXISTS projects (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  pm_user_id  INTEGER REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  name           TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('employee','pm','cfo','ceo','deputy_ceo','finance','procurement','ops','admin','supplier')),
  project_id     INTEGER REFERENCES projects(id),
  supplier_id    INTEGER REFERENCES suppliers(id),
  active         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS requests (
  id                   INTEGER PRIMARY KEY,
  request_no           TEXT NOT NULL UNIQUE,
  requester_id         INTEGER NOT NULL REFERENCES users(id),
  project_id           INTEGER NOT NULL REFERENCES projects(id),
  supplier_id          INTEGER NOT NULL REFERENCES suppliers(id),
  item                 TEXT NOT NULL,
  quantity             REAL NOT NULL CHECK (quantity > 0),
  unit                 TEXT NOT NULL DEFAULT '',
  amount               INTEGER NOT NULL CHECK (amount > 0),
  notes                TEXT NOT NULL DEFAULT '',
  required_stages      TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','returned','cancelled')),
  replaces_request_id  INTEGER REFERENCES requests(id),
  created_at           TEXT NOT NULL,
  decided_at           TEXT
);
CREATE INDEX IF NOT EXISTS idx_requests_supplier ON requests(supplier_id, created_at);
CREATE INDEX IF NOT EXISTS idx_requests_requester ON requests(requester_id, created_at);
CREATE INDEX IF NOT EXISTS idx_requests_project ON requests(project_id, status);

CREATE TABLE IF NOT EXISTS approvals (
  id               INTEGER PRIMARY KEY,
  request_id       INTEGER NOT NULL REFERENCES requests(id),
  stage            TEXT NOT NULL CHECK (stage IN ('pm','cfo','ceo','deputy_ceo')),
  user_id          INTEGER NOT NULL REFERENCES users(id),
  on_behalf_of_id  INTEGER REFERENCES users(id),
  decision         TEXT NOT NULL CHECK (decision IN ('approved','rejected','returned')),
  comment          TEXT NOT NULL DEFAULT '',
  created_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_approvals_request ON approvals(request_id);

CREATE TABLE IF NOT EXISTS flags (
  id              INTEGER PRIMARY KEY,
  request_id      INTEGER NOT NULL REFERENCES requests(id),
  type            TEXT NOT NULL CHECK (type IN ('split','duplicate')),
  related_ids     TEXT NOT NULL,           -- JSON array of request ids
  combined        INTEGER,                 -- halalas, split only
  required_level  INTEGER CHECK (required_level IN (2,3,4)),
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_flags_request ON flags(request_id);

CREATE TABLE IF NOT EXISTS delegations (
  id              INTEGER PRIMARY KEY,
  from_user_id    INTEGER NOT NULL REFERENCES users(id),
  to_user_id      INTEGER NOT NULL REFERENCES users(id),
  starts_on       TEXT NOT NULL,
  ends_on         TEXT NOT NULL,
  reason          TEXT NOT NULL DEFAULT '',
  created_by      INTEGER NOT NULL REFERENCES users(id),
  created_at      TEXT NOT NULL,
  ended_early_at  TEXT,
  ended_by        INTEGER REFERENCES users(id),
  CHECK (ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS attachments (
  id             INTEGER PRIMARY KEY,
  request_id     INTEGER NOT NULL REFERENCES requests(id),
  kind           TEXT NOT NULL CHECK (kind IN ('quotation','supplier_quote')),
  stored_name    TEXT NOT NULL UNIQUE,
  original_name  TEXT NOT NULL,
  mime           TEXT NOT NULL,
  size           INTEGER NOT NULL,
  uploaded_by    INTEGER NOT NULL REFERENCES users(id),
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_request ON attachments(request_id);

CREATE TABLE IF NOT EXISTS supplier_invites (
  request_id   INTEGER NOT NULL REFERENCES requests(id),
  supplier_id  INTEGER NOT NULL REFERENCES suppliers(id),
  invited_by   INTEGER NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL,
  PRIMARY KEY (request_id, supplier_id)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  request_id  INTEGER REFERENCES requests(id),
  details     TEXT NOT NULL DEFAULT '{}',
  ip          TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_request ON audit_log(request_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  expires_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS counters (
  name   TEXT PRIMARY KEY,
  value  INTEGER NOT NULL
);

-- The decision record, the flags and the audit log cannot be changed by the app.
CREATE TRIGGER IF NOT EXISTS approvals_no_update BEFORE UPDATE ON approvals BEGIN SELECT RAISE(ABORT, 'approvals are append-only'); END;
CREATE TRIGGER IF NOT EXISTS approvals_no_delete BEFORE DELETE ON approvals BEGIN SELECT RAISE(ABORT, 'approvals are append-only'); END;
CREATE TRIGGER IF NOT EXISTS flags_no_update BEFORE UPDATE ON flags BEGIN SELECT RAISE(ABORT, 'flags are append-only'); END;
CREATE TRIGGER IF NOT EXISTS flags_no_delete BEFORE DELETE ON flags BEGIN SELECT RAISE(ABORT, 'flags are append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- A request's amount, requester, supplier and stages never change after submission.
CREATE TRIGGER IF NOT EXISTS requests_frozen BEFORE UPDATE OF request_no, requester_id, project_id, supplier_id, item, quantity, unit, amount, required_stages, created_at ON requests
BEGIN SELECT RAISE(ABORT, 'a submitted request cannot be edited'); END;
