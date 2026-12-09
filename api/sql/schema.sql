-- Datacenter Access Badge Management — MySQL Schema

CREATE TABLE IF NOT EXISTS companies (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(150) NOT NULL UNIQUE,
  vat_number VARCHAR(64) NOT NULL DEFAULT '',
  contact_email VARCHAR(190) NOT NULL,
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS datacenters (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  location VARCHAR(190) NOT NULL,
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS halls (
  id VARCHAR(64) PRIMARY KEY,
  datacenter_id VARCHAR(64) NOT NULL,
  name VARCHAR(150) NOT NULL,
  floor VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_halls_datacenter FOREIGN KEY (datacenter_id) REFERENCES datacenters(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_hall_dc_name (datacenter_id, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS server_rooms (
  id VARCHAR(64) PRIMARY KEY,
  hall_id VARCHAR(64) NOT NULL,
  company_id VARCHAR(64) NOT NULL,
  name VARCHAR(150) NOT NULL,
  rack_count INT NOT NULL DEFAULT 10,
  security_level ENUM('standard', 'high', 'critical') NOT NULL DEFAULT 'standard',
  created_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_rooms_hall FOREIGN KEY (hall_id) REFERENCES halls(id) ON DELETE RESTRICT,
  CONSTRAINT fk_rooms_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('superadmin', 'noc_admin', 'security', 'client', 'badgeowner') NOT NULL,
  first_name VARCHAR(120) NOT NULL,
  last_name VARCHAR(120) NOT NULL,
  phone VARCHAR(64) NOT NULL DEFAULT '',
  company_id VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_users_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS badges (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL UNIQUE,
  company_id VARCHAR(64) NOT NULL,
  badge_code VARCHAR(64) NOT NULL UNIQUE,
  badge_type ENUM('permanent', 'temporary') NOT NULL DEFAULT 'permanent',
  status ENUM('active', 'suspended', 'revoked') NOT NULL DEFAULT 'active',
  valid_from DATETIME(3) NOT NULL,
  valid_until DATETIME(3) NULL,
  notes TEXT NOT NULL,
  created_by VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  CONSTRAINT fk_badges_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_badges_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS badge_room_access (
  badge_id VARCHAR(64) NOT NULL,
  room_id VARCHAR(64) NOT NULL,
  granted_by VARCHAR(64) NULL,
  granted_at DATETIME(3) NOT NULL,
  PRIMARY KEY (badge_id, room_id),
  CONSTRAINT fk_bra_badge FOREIGN KEY (badge_id) REFERENCES badges(id) ON DELETE CASCADE,
  CONSTRAINT fk_bra_room FOREIGN KEY (room_id) REFERENCES server_rooms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS access_logs (
  id VARCHAR(64) PRIMARY KEY,
  badge_code VARCHAR(64) NOT NULL,
  badge_id VARCHAR(64) NULL,
  badge_owner_name VARCHAR(200) NOT NULL,
  room_id VARCHAR(64) NOT NULL,
  room_name VARCHAR(150) NOT NULL,
  hall_name VARCHAR(150) NOT NULL,
  datacenter_name VARCHAR(150) NOT NULL,
  company_id VARCHAR(64) NULL,
  granted TINYINT(1) NOT NULL,
  reason VARCHAR(64) NOT NULL,
  scanned_at DATETIME(3) NOT NULL,
  INDEX idx_logs_scanned_at (scanned_at),
  INDEX idx_logs_company (company_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
