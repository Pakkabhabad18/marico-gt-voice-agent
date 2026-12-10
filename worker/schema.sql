-- worker/schema.sql: the stand-in for a distributor's order system (Cloudflare D1, which is SQLite).
-- One row per confirmed order. Apply once:
--   npx wrangler d1 execute gt-orders --remote --file worker/schema.sql
CREATE TABLE IF NOT EXISTS orders (
  order_id        TEXT PRIMARY KEY,          -- ORD-R042-YUG1ZV, made by the agent at confirmation
  idempotency_key TEXT NOT NULL UNIQUE,      -- call + order version: a retried post cannot add a second order
  dms_ref         TEXT NOT NULL,             -- the receipt number the "distributor system" gives back
  retailer_id     TEXT NOT NULL,
  distributor_id  TEXT NOT NULL,
  total_inr       INTEGER NOT NULL,          -- at distributor billing price
  lines_json      TEXT NOT NULL,             -- [{sku, qty, price}]
  status          TEXT NOT NULL,             -- received_by_distributor
  created_at      TEXT NOT NULL,             -- when the retailer said yes (from the page)
  received_at     TEXT NOT NULL              -- when this system stored it
);
CREATE INDEX IF NOT EXISTS orders_by_time ON orders (received_at);
