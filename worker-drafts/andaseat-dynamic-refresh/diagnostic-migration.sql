-- Read-only to all other catalogs, and append-only evidence for AndaSeat failures.
CREATE TABLE IF NOT EXISTS cj_andaseat_variant_diagnostics (
 attempt_at INTEGER NOT NULL,
 reason TEXT NOT NULL,
 observed_total INTEGER,
 received_before INTEGER NOT NULL,
 evidence_json TEXT NOT NULL CHECK(json_valid(evidence_json)),
 PRIMARY KEY(attempt_at,reason)
);
