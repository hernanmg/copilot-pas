-- Anulación y renovación de pólizas.
-- Idempotente; en bases ya creadas se aplica con: npm run db:policies

ALTER TABLE policies ADD COLUMN IF NOT EXISTS cancelled_at DATE;
ALTER TABLE policies ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
ALTER TABLE policies ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE policies ADD COLUMN IF NOT EXISTS renewed_from_id UUID REFERENCES policies(id) ON DELETE SET NULL;

-- A policy has at most one renewal that is not cancelled.
CREATE UNIQUE INDEX IF NOT EXISTS policies_renewed_from_live_uidx
  ON policies (renewed_from_id)
  WHERE renewed_from_id IS NOT NULL AND status <> 'CANCELLED';
