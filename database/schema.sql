-- =====================================================================
-- CampusPool — Carpool / Ride Share Board Relational Schema (MySQL 8+)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS campuspool
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE campuspool;

-- 1. Users (restricted to @college.edu via application & CHECK constraint)
CREATE TABLE users (
  id                VARCHAR(40) PRIMARY KEY,
  name              VARCHAR(120) NOT NULL,
  email             VARCHAR(160) NOT NULL UNIQUE,
  password_hash     VARCHAR(255) NOT NULL,
  phone             VARCHAR(25) NOT NULL,
  department_year   VARCHAR(80),
  gender            ENUM('female', 'male', 'other', 'prefer_not') DEFAULT 'prefer_not',
  neighborhood_id   VARCHAR(50),
  photo_url         VARCHAR(500),
  college_id_number VARCHAR(60),
  college_id_status ENUM('none', 'pending', 'verified', 'rejected') DEFAULT 'none',
  emergency_name    VARCHAR(120),
  emergency_phone   VARCHAR(25),
  role              ENUM('student', 'admin') DEFAULT 'student',
  verified          BOOLEAN DEFAULT FALSE,
  rating            DECIMAL(3, 2) DEFAULT 0.00,
  review_count      INT DEFAULT 0,
  bio               TEXT,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_college_email CHECK (email LIKE '%@college.edu')
);

-- 2. Rides (offers & requests)
CREATE TABLE rides (
  id                    VARCHAR(40) PRIMARY KEY,
  user_id               VARCHAR(40) NOT NULL,
  type                  ENUM('offer', 'request') NOT NULL,
  origin_neighborhood   VARCHAR(80) NOT NULL,
  pickup_landmark       VARCHAR(160),
  origin_lat            DECIMAL(9, 6) NOT NULL,
  origin_lng            DECIMAL(9, 6) NOT NULL,
  destination           VARCHAR(120) NOT NULL,
  schedule_type         ENUM('recurring', 'onetime') DEFAULT 'recurring',
  ride_date             DATE,
  depart_time           TIME NOT NULL,
  time_window_min       INT DEFAULT 15,
  days_of_week          VARCHAR(60), -- e.g. 'Mon,Tue,Wed,Thu,Fri'
  vehicle_type          ENUM('car', 'bike') DEFAULT 'car',
  seats                 INT NOT NULL DEFAULT 1,
  cost_per_seat         DECIMAL(8, 2) DEFAULT 0.00,
  safety_pref           ENUM('any', 'women_only', 'same_gender') DEFAULT 'any',
  notes                 TEXT,
  status                ENUM('active', 'completed', 'cancelled') DEFAULT 'active',
  created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_rides_dest_status (destination, status),
  INDEX idx_rides_coords (origin_lat, origin_lng)
);

-- 3. Requests / Matches
CREATE TABLE ride_requests (
  id              VARCHAR(40) PRIMARY KEY,
  ride_id         VARCHAR(40) NOT NULL,
  requester_id    VARCHAR(40) NOT NULL,
  host_id         VARCHAR(40) NOT NULL,
  status          ENUM('pending', 'accepted', 'rejected', 'cancelled') DEFAULT 'pending',
  note            TEXT,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE,
  FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_ride_requester (ride_id, requester_id)
);

-- 4. Messages (unlocked after request status = 'accepted')
CREATE TABLE messages (
  id              VARCHAR(40) PRIMARY KEY,
  ride_id         VARCHAR(40) NOT NULL,
  sender_id       VARCHAR(40) NOT NULL,
  receiver_id     VARCHAR(40) NOT NULL,
  message_text    TEXT NOT NULL,
  sent_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_messages_ride (ride_id, sent_at)
);

-- 5. Reviews & Ratings
CREATE TABLE reviews (
  id              VARCHAR(40) PRIMARY KEY,
  ride_id         VARCHAR(40) NOT NULL,
  reviewer_id     VARCHAR(40) NOT NULL,
  reviewee_id     VARCHAR(40) NOT NULL,
  rating          TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment         TEXT,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewee_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_review (ride_id, reviewer_id, reviewee_id)
);

-- 6. Notifications (auto-match alerts, booking updates, chat alerts)
CREATE TABLE notifications (
  id              VARCHAR(40) PRIMARY KEY,
  user_id         VARCHAR(40) NOT NULL,
  type            VARCHAR(30) DEFAULT 'info',
  message         TEXT NOT NULL,
  is_read         BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 7. Safety Reports & Moderation
CREATE TABLE reports (
  id                VARCHAR(40) PRIMARY KEY,
  reporter_id       VARCHAR(40) NOT NULL,
  reported_user_id  VARCHAR(40) NOT NULL,
  ride_id           VARCHAR(40),
  reason            VARCHAR(120) NOT NULL,
  details           TEXT,
  status            ENUM('open', 'resolved', 'dismissed') DEFAULT 'open',
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (ride_id) REFERENCES rides(id) ON DELETE SET NULL
);

-- 8. User Blocks
CREATE TABLE user_blocks (
  blocker_id      VARCHAR(40) NOT NULL,
  blocked_id      VARCHAR(40) NOT NULL,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (blocker_id, blocked_id),
  FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
);

-- =====================================================================
-- Example Haversine Matching Query (find driver offers within 5 km
-- and ±30 min of a student at Indiranagar heading to North Gate)
-- =====================================================================
-- SET @lat = 12.9719, @lng = 77.6412, @dest = 'North Gate (Engg Block)', @time = '08:30:00';
SELECT
  r.id,
  u.name AS driver_name,
  u.verified,
  u.rating,
  r.origin_neighborhood,
  r.depart_time,
  r.seats,
  r.cost_per_seat,
  ROUND(
    6371 * ACOS(
      LEAST(1.0,
        COS(RADIANS(12.9719)) * COS(RADIANS(r.origin_lat)) *
        COS(RADIANS(r.origin_lng) - RADIANS(77.6412)) +
        SIN(RADIANS(12.9719)) * SIN(RADIANS(r.origin_lat))
      )
    ), 2
  ) AS distance_km,
  ABS(TIMESTAMPDIFF(MINUTE, r.depart_time, '08:30:00')) AS time_gap_min
FROM rides r
JOIN users u ON u.id = r.user_id
WHERE r.status = 'active'
  AND r.type = 'offer'
  AND r.seats > 0
  AND r.destination = 'North Gate (Engg Block)'
  AND ABS(TIMESTAMPDIFF(MINUTE, r.depart_time, '08:30:00')) <= GREATEST(r.time_window_min, 15) + 15
HAVING distance_km <= 5.0
ORDER BY distance_km ASC, time_gap_min ASC, u.rating DESC;
