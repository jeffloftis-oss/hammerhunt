-- Additive migration; v21 state, private stage and all public data stay intact.
-- A queued retry is allowed only for the exact untouched count-mismatch checkpoint.
CREATE TABLE IF NOT EXISTS cj_andaseat_launch_refresh_state_v2 (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 status TEXT NOT NULL CHECK(status IN ('queued','collecting','finalizing','ready','review')),
 baseline_checkpoint INTEGER NOT NULL,
 baseline_total INTEGER NOT NULL CHECK(baseline_total>0),
 buffer INTEGER NOT NULL CHECK(buffer=MAX(10,(baseline_total+9)/10)),
 expected_total INTEGER,
 observed_total INTEGER,
 cursor TEXT,
 received INTEGER NOT NULL DEFAULT 0 CHECK(received>=0 AND received<=baseline_total+buffer),
 restart_count INTEGER NOT NULL DEFAULT 0 CHECK(restart_count BETWEEN 0 AND 2),
 last_attempt INTEGER NOT NULL DEFAULT 0,
 first_saved INTEGER NOT NULL DEFAULT 0,
 last_result TEXT NOT NULL DEFAULT 'awaiting_reserved_slot',
 CHECK(expected_total IS NULL OR (expected_total>0 AND ABS(expected_total-baseline_total)<=buffer AND received<=expected_total)),
 CHECK(expected_total IS NOT NULL OR received=0)
);
CREATE TABLE IF NOT EXISTS cj_andaseat_launch_refresh_products_v2 (
 product_id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
 image_url TEXT NOT NULL, destination_url TEXT NOT NULL UNIQUE, affiliate_url TEXT NOT NULL,
 price_cents INTEGER NOT NULL CHECK(price_cents>0), updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO cj_andaseat_launch_refresh_state_v2(singleton,status,baseline_checkpoint,baseline_total,buffer,last_attempt)
 SELECT 1,'queued',r.updated_at,r.received,MAX(10,(r.received+9)/10),v.last_attempt
 FROM cj_refresh_state r JOIN cj_andaseat_launch_refresh_state v ON v.singleton=1 AND v.baseline_checkpoint=r.updated_at
 WHERE r.advertiser_id='6936377' AND r.complete=1 AND r.received=r.expected_total AND r.received>0
 AND (v.status='queued' OR (v.status='review' AND v.last_result='unexpected_total_or_page_review'))
 AND v.received=0 AND v.cursor IS NULL AND NOT EXISTS(SELECT 1 FROM cj_andaseat_launch_refresh_products)
 AND (SELECT COUNT(*) FROM cj_refresh_products WHERE advertiser_id='6936377' AND deleted=0)=r.received
 AND (SELECT COUNT(*) FROM cj_refresh_products WHERE advertiser_id='6936377')=r.received;
