-- Administrador demo: es quien puede gestionar usuarios (rol BROKER_ADMIN).
-- Email: admin@demo.local  |  Contraseña: demo1234
-- Idempotente; en bases ya creadas se puede correr con: npm run demo:admin

INSERT INTO users (tenant_id, email, password_hash, role, display_name, is_active)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  'admin@demo.local',
  '$2a$10$jikbs3IgjdKbUtF12ViDdunF7bSi5cIP4joBygBB3tRsHUaKhmkBO',
  'BROKER_ADMIN',
  'Administración demo',
  true
)
ON CONFLICT (tenant_id, email) DO NOTHING;
