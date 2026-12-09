-- Datacenter Access Badge Management — Standalone MySQL Seed Script
-- Kan rechtstreeks geïmporteerd worden in MySQL (of automatisch via npm run seed).

INSERT IGNORE INTO companies (id, name, vat_number, contact_email, created_at) VALUES
  ('comp-cloudnova', 'CloudNova NV', 'BE0842.910.112', 'infra@cloudnova.be', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 90 DAY)),
  ('comp-finsecure', 'FinSecure BV', 'BE0719.442.801', 'ops@finsecure.be', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 75 DAY));

INSERT IGNORE INTO datacenters (id, code, name, location, created_at) VALUES
  ('dc-bru-01', 'DC-BRU-01', 'Brussel Campus North', 'Brussel, België', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 180 DAY)),
  ('dc-ant-02', 'DC-ANT-02', 'Antwerpen Port Hub', 'Antwerpen, België', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 150 DAY));

INSERT IGNORE INTO halls (id, datacenter_id, name, floor, created_at) VALUES
  ('hall-bru-a', 'dc-bru-01', 'Zaal A', 'Verdieping 1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 180 DAY)),
  ('hall-bru-b', 'dc-bru-01', 'Zaal B', 'Verdieping 2', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 180 DAY)),
  ('hall-ant-c', 'dc-ant-02', 'Zaal C', 'Gelijkvloers', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 150 DAY)),
  ('hall-ant-d', 'dc-ant-02', 'Zaal D', 'Verdieping 1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 150 DAY));

INSERT IGNORE INTO server_rooms (id, hall_id, company_id, name, rack_count, security_level, created_at) VALUES
  ('room-cn-bru-a1', 'hall-bru-a', 'comp-cloudnova', 'CloudNova Core Rack A1', 24, 'high', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 90 DAY)),
  ('room-cn-bru-b1', 'hall-bru-b', 'comp-cloudnova', 'CloudNova Storage Cage B1', 16, 'critical', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 85 DAY)),
  ('room-cn-ant-c1', 'hall-ant-c', 'comp-cloudnova', 'CloudNova Edge Pod C1', 12, 'standard', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 70 DAY)),
  ('room-fs-bru-b2', 'hall-bru-b', 'comp-finsecure', 'FinSecure Vault B2', 18, 'critical', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 75 DAY)),
  ('room-fs-ant-c2', 'hall-ant-c', 'comp-finsecure', 'FinSecure Clearing C2', 14, 'high', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 65 DAY)),
  ('room-fs-ant-d1', 'hall-ant-d', 'comp-finsecure', 'FinSecure Backup Suite D1', 10, 'standard', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 60 DAY));

INSERT IGNORE INTO users (id, email, password_hash, role, first_name, last_name, phone, company_id, created_at, updated_at) VALUES
  ('usr-superadmin', 'superadmin@datacenter.be', '$2b$10$drbDvIbRrtE.0QCcjBV6nuNXxUAmpvjgYUakgT9tkdXDrpTP6Vua2', 'superadmin', 'Alex', 'De Smet', '+32 2 555 01 00', NULL, DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 180 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 180 DAY)),
  ('usr-noc', 'noc@datacenter.be', '$2b$10$Ct349wrnUQbvUtmeUw8.yeMQIwx93FN.pht1btZylgpLFDEce76ha', 'noc_admin', 'Nadia', 'Claessens', '+32 2 555 01 10', NULL, DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 140 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 140 DAY)),
  ('usr-security', 'security@datacenter.be', '$2b$10$tcpe23gu39HUZVmBIrqMNO/NyK8NEgBnGInlFU1/JSzprzuho2M8W', 'security', 'Pieter', 'Willems', '+32 2 555 01 20', NULL, DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 130 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 130 DAY)),
  ('usr-client-cn-1', 'client@cloudnova.be', '$2b$10$MZ5HY9.YJ1svpF55JQsHo..8BrNxcR.FyfvhJhltCqpvkIhcVfJRq', 'client', 'Lotte', 'Vandenberghe', '+32 2 555 02 01', 'comp-cloudnova', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 85 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 85 DAY)),
  ('usr-client-cn-2', 'client2@cloudnova.be', '$2b$10$MZ5HY9.YJ1svpF55JQsHo..8BrNxcR.FyfvhJhltCqpvkIhcVfJRq', 'client', 'Bram', 'Goossens', '+32 2 555 02 02', 'comp-cloudnova', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 60 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 60 DAY)),
  ('usr-client-fs-1', 'client@finsecure.be', '$2b$10$MZ5HY9.YJ1svpF55JQsHo..8BrNxcR.FyfvhJhltCqpvkIhcVfJRq', 'client', 'Sofie', 'Martens', '+32 3 555 03 01', 'comp-finsecure', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 70 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 70 DAY)),
  ('usr-bo-jan', 'jan.peeters@cloudnova.be', '$2b$10$jXg5Um0tmKjmBOThR37GYe/2WG4ztxRU00tvtrtaC6mhpQJpooqtS', 'badgeowner', 'Jan', 'Peeters', '+32 470 11 22 33', 'comp-cloudnova', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 DAY)),
  ('usr-bo-sara', 'sara.devries@cloudnova.be', '$2b$10$jXg5Um0tmKjmBOThR37GYe/2WG4ztxRU00tvtrtaC6mhpQJpooqtS', 'badgeowner', 'Sara', 'De Vries', '+32 470 22 33 44', 'comp-cloudnova', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 DAY)),
  ('usr-bo-tom', 'tom.vermeulen@cloudnova.be', '$2b$10$jXg5Um0tmKjmBOThR37GYe/2WG4ztxRU00tvtrtaC6mhpQJpooqtS', 'badgeowner', 'Tom', 'Vermeulen', '+32 470 33 44 55', 'comp-cloudnova', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 20 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 20 DAY)),
  ('usr-bo-lisa', 'lisa.janssens@finsecure.be', '$2b$10$jXg5Um0tmKjmBOThR37GYe/2WG4ztxRU00tvtrtaC6mhpQJpooqtS', 'badgeowner', 'Lisa', 'Janssens', '+32 470 44 55 66', 'comp-finsecure', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 35 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 35 DAY)),
  ('usr-bo-koen', 'koen.maes@finsecure.be', '$2b$10$jXg5Um0tmKjmBOThR37GYe/2WG4ztxRU00tvtrtaC6mhpQJpooqtS', 'badgeowner', 'Koen', 'Maes', '+32 470 55 66 77', 'comp-finsecure', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 DAY));

INSERT IGNORE INTO badges (id, user_id, company_id, badge_code, badge_type, status, valid_from, valid_until, notes, created_by, created_at, updated_at) VALUES
  ('bdg-jan', 'usr-bo-jan', 'comp-cloudnova', 'BDG-2026-0001', 'permanent', 'active', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 DAY), NULL, 'Senior system engineer (geen toegang tot Edge Pod C1)', 'usr-client-cn-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 DAY)),
  ('bdg-sara', 'usr-bo-sara', 'comp-cloudnova', 'BDG-2026-0002', 'temporary', 'active', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 DAY), DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 14 DAY), 'Externe netwerk-interventie Edge Pod C1', 'usr-client-cn-2', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 DAY)),
  ('bdg-tom', 'usr-bo-tom', 'comp-cloudnova', 'BDG-2026-0003', 'temporary', 'active', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 14 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 DAY), 'Tijdelijke audit-badge (verlopen)', 'usr-client-cn-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 20 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 20 DAY)),
  ('bdg-lisa', 'usr-bo-lisa', 'comp-finsecure', 'BDG-2026-0004', 'permanent', 'active', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 35 DAY), NULL, 'Lead Security Engineer FinSecure', 'usr-client-fs-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 35 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 35 DAY)),
  ('bdg-koen', 'usr-bo-koen', 'comp-finsecure', 'BDG-2026-0005', 'permanent', 'suspended', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY), NULL, 'Tijdelijk geblokkeerd wegens verliesmelding', 'usr-noc', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY), DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 DAY));

INSERT IGNORE INTO badge_room_access (badge_id, room_id, granted_by, granted_at) VALUES
  ('bdg-jan', 'room-cn-bru-a1', 'usr-client-cn-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 DAY)),
  ('bdg-jan', 'room-cn-bru-b1', 'usr-client-cn-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 DAY)),
  ('bdg-sara', 'room-cn-ant-c1', 'usr-client-cn-2', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 DAY)),
  ('bdg-tom', 'room-cn-bru-a1', 'usr-client-cn-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 20 DAY)),
  ('bdg-lisa', 'room-fs-bru-b2', 'usr-client-fs-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 35 DAY)),
  ('bdg-lisa', 'room-fs-ant-c2', 'usr-client-fs-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 35 DAY)),
  ('bdg-koen', 'room-fs-ant-d1', 'usr-client-fs-1', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY));

INSERT IGNORE INTO access_logs (id, badge_code, badge_id, badge_owner_name, room_id, room_name, hall_name, datacenter_name, company_id, granted, reason, scanned_at) VALUES
  ('log-1', 'BDG-2026-0001', 'bdg-jan', 'Jan Peeters', 'room-cn-bru-a1', 'CloudNova Core Rack A1', 'Zaal A', 'DC-BRU-01', 'comp-cloudnova', 1, 'GRANTED', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 10 HOUR)),
  ('log-2', 'BDG-2026-0001', 'bdg-jan', 'Jan Peeters', 'room-cn-ant-c1', 'CloudNova Edge Pod C1', 'Zaal C', 'DC-ANT-02', 'comp-cloudnova', 0, 'NO_ROOM_ACCESS', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 7 HOUR)),
  ('log-3', 'BDG-2026-0003', 'bdg-tom', 'Tom Vermeulen', 'room-cn-bru-a1', 'CloudNova Core Rack A1', 'Zaal A', 'DC-BRU-01', 'comp-cloudnova', 0, 'BADGE_EXPIRED', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 HOUR)),
  ('log-4', 'BDG-2026-0005', 'bdg-koen', 'Koen Maes', 'room-fs-ant-d1', 'FinSecure Backup Suite D1', 'Zaal D', 'DC-ANT-02', 'comp-finsecure', 0, 'BADGE_SUSPENDED', DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 HOUR));
