CREATE TABLE IF NOT EXISTS cj_blocked_retry_state (
 advertiser_id TEXT PRIMARY KEY CHECK(advertiser_id IN ('7954971','6404897','7797916','7016567')),
 status TEXT NOT NULL DEFAULT 'queued',
 next_attempt INTEGER NOT NULL DEFAULT 0,
 last_attempt INTEGER NOT NULL DEFAULT 0,
 cursor TEXT, expected_total INTEGER, received INTEGER NOT NULL DEFAULT 0,
 last_total INTEGER, last_links INTEGER, last_result TEXT
);
CREATE TABLE IF NOT EXISTS cj_blocked_retry_products (
 advertiser_id TEXT NOT NULL CHECK(advertiser_id IN ('7954971','6404897','7797916','7016567')),
 product_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
 image_url TEXT, destination_url TEXT, affiliate_url TEXT, price_cents INTEGER,
 deleted INTEGER NOT NULL DEFAULT 0, availability TEXT NOT NULL DEFAULT 'unknown',
 updated_at INTEGER NOT NULL, PRIMARY KEY(advertiser_id,product_id)
);
CREATE TABLE IF NOT EXISTS cj_blocked_retry_slot (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1), last_slot INTEGER NOT NULL
);
INSERT OR IGNORE INTO cj_blocked_retry_slot VALUES (1,-1);
INSERT OR IGNORE INTO cj_blocked_retry_state(advertiser_id) VALUES ('7954971'),('6404897'),('7797916'),('7016567');
