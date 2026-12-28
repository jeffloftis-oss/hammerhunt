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
CREATE TABLE IF NOT EXISTS cj_abracadabra_pilot_state (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 status TEXT NOT NULL CHECK(status IN ('queued','collecting','review')),
 cursor TEXT, expected_total INTEGER, scanned INTEGER NOT NULL DEFAULT 0 CHECK(scanned BETWEEN 0 AND 1000),
 accepted INTEGER NOT NULL DEFAULT 0 CHECK(accepted BETWEEN 0 AND 500),
 pages INTEGER NOT NULL DEFAULT 0 CHECK(pages BETWEEN 0 AND 20),
 policy_skipped INTEGER NOT NULL DEFAULT 0, metadata_skipped INTEGER NOT NULL DEFAULT 0,
 link_skipped INTEGER NOT NULL DEFAULT 0, cap_skipped INTEGER NOT NULL DEFAULT 0,
 last_attempt INTEGER NOT NULL DEFAULT 0, last_result TEXT NOT NULL DEFAULT 'awaiting_reserved_slot'
);
CREATE TABLE IF NOT EXISTS cj_abracadabra_pilot_seen (product_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS cj_abracadabra_pilot_products (
 product_id TEXT PRIMARY KEY, advertiser_id TEXT NOT NULL CHECK(advertiser_id='7889430'),
 title TEXT NOT NULL, description TEXT NOT NULL, image_url TEXT NOT NULL, destination_url TEXT NOT NULL,
 affiliate_url TEXT NOT NULL, price_cents INTEGER NOT NULL CHECK(price_cents>0),
 availability TEXT NOT NULL CHECK(availability='unknown'), updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO cj_abracadabra_pilot_state(singleton,status) VALUES(1,'queued');
CREATE TABLE IF NOT EXISTS cj_andaseat_launch_refresh_state (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 status TEXT NOT NULL CHECK(status IN ('queued','collecting','finalizing','ready','review')),
 baseline_checkpoint INTEGER NOT NULL, cursor TEXT,
 received INTEGER NOT NULL DEFAULT 0 CHECK(received BETWEEN 0 AND 138),
 last_attempt INTEGER NOT NULL DEFAULT 0, first_saved INTEGER NOT NULL DEFAULT 0,
 last_result TEXT NOT NULL DEFAULT 'awaiting_reserved_slot'
);
CREATE TABLE IF NOT EXISTS cj_andaseat_launch_refresh_products (
 product_id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
 image_url TEXT NOT NULL, destination_url TEXT NOT NULL, affiliate_url TEXT NOT NULL,
 price_cents INTEGER NOT NULL CHECK(price_cents>0), updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO cj_andaseat_launch_refresh_state(singleton,status,baseline_checkpoint)
 SELECT 1,'queued',updated_at FROM cj_refresh_state
 WHERE advertiser_id='6936377' AND complete=1 AND received=138 AND expected_total=138
 AND (SELECT COUNT(*) FROM cj_refresh_products WHERE advertiser_id='6936377')=138;
