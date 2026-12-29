CREATE TABLE IF NOT EXISTS cj_andaseat_variant_approvals (
 baseline_checkpoint INTEGER NOT NULL CHECK(baseline_checkpoint>0),
 product_id TEXT NOT NULL CHECK(length(product_id) BETWEEN 1 AND 250),
 old_destination TEXT NOT NULL CHECK(length(old_destination) BETWEEN 1 AND 2048),
 new_destination TEXT NOT NULL CHECK(length(new_destination) BETWEEN 1 AND 2048 AND new_destination<>old_destination),
 source TEXT NOT NULL CHECK(source='authenticated_cj_portal'),
 verified_at INTEGER NOT NULL CHECK(verified_at>0),
 PRIMARY KEY(baseline_checkpoint,product_id,old_destination,new_destination)
);
