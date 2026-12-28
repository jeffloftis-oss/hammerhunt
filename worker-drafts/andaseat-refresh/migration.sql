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
