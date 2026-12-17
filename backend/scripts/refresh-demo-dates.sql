-- Moves the demo tenant's sample data to dates relative to today.
-- Safe to run any number of times. Only touches the demo tenant.
-- Usage: npm run demo:dates
\set ON_ERROR_STOP on
\set tenant '''00000000-0000-0000-0000-000000000000'''
BEGIN;

-- Policies: one about to renew (15 days), one soon (25 days), one mid-term.
UPDATE policies SET start_date = CURRENT_DATE - 350, end_date = CURRENT_DATE + 15
 WHERE tenant_id = :tenant AND policy_number = 'SAN-2026-1001';
UPDATE policies SET start_date = CURRENT_DATE - 340, end_date = CURRENT_DATE + 25
 WHERE tenant_id = :tenant AND policy_number = 'ZUR-2026-4403';
UPDATE policies SET start_date = CURRENT_DATE - 200, end_date = CURRENT_DATE + 165
 WHERE tenant_id = :tenant AND policy_number = 'SAN-2026-2001';

-- Tasks: exactly one overdue, the rest upcoming.
UPDATE tasks t SET due_at = now() + v.delta
  FROM (VALUES
    ('SLA demo: seguimiento vencido (VIP)', interval '-1 day'),
    ('Revisión estándar — vence en 48h', interval '2 days'),
    ('Llamar a María González — renovación en 15 días', interval '7 days'),
    ('Revisar documentación siniestro auto — Juan Pérez (IN_REVIEW)', interval '1 day'),
    ('Contactar para renovación SAN-2026-1001', interval '10 days')
  ) AS v(title, delta)
 WHERE t.tenant_id = :tenant AND t.title = v.title AND t.status IN ('OPEN', 'IN_PROGRESS');

-- Conversations: keep the order, last message of each thread a few minutes ago.
WITH ordered AS (
  SELECT m.id, row_number() OVER (PARTITION BY m.conversation_id ORDER BY m.created_at DESC, m.id DESC) AS pos
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
   WHERE c.tenant_id = :tenant
)
UPDATE messages m SET created_at = now() - (o.pos * interval '4 minutes')
  FROM ordered o WHERE o.id = m.id;

-- Laura's draft: the pipe broke this morning.
UPDATE claim_drafts
   SET event_datetime = LEAST(now() - interval '30 minutes',
                              (CURRENT_DATE + time '08:00') AT TIME ZONE 'America/Argentina/Buenos_Aires')
 WHERE id = '80000000-0000-0000-0000-000000000001' AND status = 'DRAFT';

-- Closed claim kept as history.
UPDATE claims SET event_datetime = now() - interval '45 days'
 WHERE tenant_id = :tenant AND id = '40000000-0000-0000-0000-000000000002';

COMMIT;
