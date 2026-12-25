-- Run this once in Cloudflare D1 Console for an existing DoctorStore database.
CREATE TABLE IF NOT EXISTS wallet_accounts (
  user_id TEXT PRIMARY KEY, balance REAL NOT NULL DEFAULT 0, updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS topup_payments (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount REAL NOT NULL, method TEXT NOT NULL DEFAULT 'other',
  status TEXT NOT NULL, trans_ref TEXT UNIQUE, amount_in_slip REAL, receiver_name TEXT, receiver_bank TEXT,
  reason TEXT, file_name TEXT, created_at TEXT NOT NULL, verified_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_topup_user_created ON topup_payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_topup_status_created ON topup_payments(status, created_at DESC);
CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, topup_id TEXT UNIQUE, amount REAL NOT NULL,
  type TEXT NOT NULL DEFAULT 'topup', created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (topup_id) REFERENCES topup_payments(id) ON DELETE CASCADE
);
