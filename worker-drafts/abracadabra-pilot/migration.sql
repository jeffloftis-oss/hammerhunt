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
