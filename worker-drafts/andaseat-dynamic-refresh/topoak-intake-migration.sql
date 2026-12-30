CREATE TABLE IF NOT EXISTS cj_topoak_intake_state (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 status TEXT NOT NULL CHECK(status IN ('queued','collecting','finalizing','ready','review')),
 baseline_checkpoint INTEGER NOT NULL,
 baseline_total INTEGER NOT NULL,
 approved_total INTEGER NOT NULL,
 evidence_checksum TEXT NOT NULL,
 verified_at INTEGER NOT NULL,
 received INTEGER NOT NULL DEFAULT 0,
 cursor TEXT,
 first_saved INTEGER NOT NULL DEFAULT 0,
 last_attempt INTEGER NOT NULL DEFAULT 0,
 observed_total INTEGER,
 last_result TEXT NOT NULL,
 diagnostic_json TEXT
);
CREATE TABLE IF NOT EXISTS cj_topoak_intake_approvals (
 product_id TEXT PRIMARY KEY,
 destination_url TEXT NOT NULL,
 price_cents INTEGER NOT NULL CHECK(price_cents>0),
 image_checksum TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cj_topoak_intake_products (
 product_id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 image_url TEXT NOT NULL,
 destination_url TEXT NOT NULL,
 affiliate_url TEXT NOT NULL,
 price_cents INTEGER NOT NULL CHECK(price_cents>0),
 updated_at INTEGER NOT NULL
);
