# CampusPool — Project Report & Technical Documentation

**Project Topic:** Carpool / Ride Share Board — Match students traveling from the same neighborhood at similar hours.

---

## 1. Problem Statement & Objectives

### Problem Statement
University students commuting from the same residential neighborhoods frequently travel alone by personal car, bike, or expensive solo ride-hailing apps at nearly identical morning and evening hours. This leads to high commuting costs, campus parking congestion, avoidable carbon emissions, and safety concerns for students (especially women and first-year commuters) looking for trustworthy peers.

### Objectives
1. Provide a **verified, campus-exclusive** ride-sharing platform restricted to `@college.edu` accounts.
2. Enable students to post both **Driver offers** (seats available) and **Rider requests** (seats needed) with flexible schedules.
3. Implement an intelligent **Matching Engine** combining **Haversine geospatial distance**, **departure time-window overlap**, **day-of-week compatibility**, and **safety preferences**.
4. Protect student privacy via **contact masking** and **booking-gated in-app chat** unlocked only after mutual acceptance.
5. Promote safety through **women-only / same-gender filters**, **emergency trip sharing**, **ratings & reviews**, **user reporting/blocking**, and an **admin moderation dashboard**.
6. Quantify environmental impact with a live **Carbon Savings (CO₂) & Fuel Cost Counter**.

---

## 2. Requirement Analysis

### Functional Requirements
| ID | Category | Requirement |
| --- | --- | --- |
| FR-01 | Authentication | Students register and log in using `@college.edu` email; Email OTP or College ID Card verification grants a verified badge. |
| FR-02 | Profile | Users manage name, profile photo, department/year, gender (optional), phone, home neighborhood, notification preferences, and emergency contact. |
| FR-03 | Ride Posting | Users post recurring (weekly days) or one-time rides as Driver or Rider with time window (`±10–45 min`), vehicle, seats, cost, and safety preference. |
| FR-04 | Search & Filter | Browse active rides filtered by role, neighborhood, campus gate, vehicle, verified status, women-only, free rides, and recurring schedule. |
| FR-05 | Matching Engine | Score opposite-role rides 0–100 using Haversine km distance, time gap, day overlap, and trust signals. |
| FR-06 | Booking Flow | Students request to join/offer a ride; hosts accept or decline; seat counts auto-decrement on acceptance. |
| FR-07 | Privacy & Chat | Phone numbers remain masked until acceptance; in-app chat unlocks for accepted pairs. |
| FR-08 | Notifications | Bell dropdown tracks booking requests, acceptances/declines, new messages, and auto-match alerts. |
| FR-09 | Reviews & History | Completed rides move to History where partners leave 1–5 star ratings and comments that recalculate average user rating. |
| FR-10 | Safety & Admin | Users can report/block peers and share trip details with emergency contacts; Admins resolve reports, toggle verification, and remove rides. |

### Non-Functional Requirements
- **Usability & Responsiveness:** Mobile-first responsive UI with bottom navigation bar on phones and clean card layouts on desktop.
- **Privacy & Security:** No exposure of personal phone numbers before booking acceptance; strict campus domain check; blocking immediately hides peers from listings and matches.
- **Performance:** Client-side Haversine scoring executes in `< 5 ms` for hundreds of rides; SQL indexes defined on `(destination, status)` and `(origin_lat, origin_lng)`.
- **Reliability:** Zero-dependency front-end prototype works offline with `localStorage` persistence; relational MySQL schema included for production backend migration.
- **Maintainability:** Clean modular separation (`data.js`, `matching.js`, `store.js`, `map.js`, `app.js`).

---

## 3. System Diagrams

### 3.1 Entity-Relationship (ER) Diagram
```mermaid
erDiagram
    USERS ||--o{ RIDES : posts
    USERS ||--o{ RIDE_REQUESTS : sends_or_receives
    RIDES ||--o{ RIDE_REQUESTS : has
    RIDES ||--o{ MESSAGES : thread
    USERS ||--o{ MESSAGES : sends_or_receives
    RIDES ||--o{ REVIEWS : evaluated_on
    USERS ||--o{ REVIEWS : writes_or_receives
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ REPORTS : files_or_flagged
    USERS ||--o{ USER_BLOCKS : blocks

    USERS {
        string id PK
        string name
        string email UK
        string phone
        string gender
        boolean verified
        float rating
        string role
    }
    RIDES {
        string id PK
        string user_id FK
        enum type
        string origin_neighborhood
        float origin_lat
        float origin_lng
        string destination
        time depart_time
        int time_window_min
        string days_of_week
        int seats
        float cost_per_seat
        enum safety_pref
        enum status
    }
    RIDE_REQUESTS {
        string id PK
        string ride_id FK
        string requester_id FK
        string host_id FK
        enum status
    }
    MESSAGES {
        string id PK
        string ride_id FK
        string sender_id FK
        string receiver_id FK
        text message_text
        timestamp sent_at
    }
    REVIEWS {
        string id PK
        string ride_id FK
        string reviewer_id FK
        string reviewee_id FK
        int rating
        text comment
    }
```

### 3.2 Use Case Diagram
```mermaid
flowchart LR
    Student(("Student\n(Driver / Rider)"))
    Admin(("Campus Admin"))

    subgraph CampusPool["CampusPool Web Application"]
        UC1["Sign up (@college.edu) & OTP Verify"]
        UC2["Post / Edit / Cancel Ride"]
        UC3["Search, Filter & View Map"]
        UC4["Run Smart Match Engine"]
        UC5["Request / Accept / Decline Seat"]
        UC6["In-App Chat & Contact Reveal"]
        UC7["Share Trip / Report / Block"]
        UC8["Rate & Review Partner"]
        UC9["Calculate Fuel Split & CO2"]
        UC10["Verify Users & Resolve Reports"]
    end

    Student --> UC1
    Student --> UC2
    Student --> UC3
    Student --> UC4
    Student --> UC5
    Student --> UC6
    Student --> UC7
    Student --> UC8
    Student --> UC9
    Admin --> UC10
```

### 3.3 Matching Engine Flowchart (DFD Level 1)
```mermaid
flowchart TD
    A["Input: Source Ride (lat, lng, dest, time, window, days, role)"] --> B["Fetch Active Opposite-Role Rides\n(Exclude Self & Blocked Users)"]
    B --> C{"Same Destination?\n(if enabled)"}
    C -- No --> X["Discard Candidate"]
    C -- Yes --> D{"Gender / Women-Only\nCompatible?"}
    D -- No --> X
    D -- Yes --> E["Compute Haversine Distance (km)"]
    E --> F{"distance <= maxKm?"}
    F -- No --> X
    F -- Yes --> G{"|timeA - timeB| <= maxWindow + extraFlex?"}
    G -- No --> X
    G -- Yes --> H{"Overlapping Days / Date?"}
    H -- No --> X
    H -- Yes --> I["Compute Weighted Score (0-100):\n40 Proximity + 35 Time + 15 Days + 10 Trust"]
    I --> J["Sort Descending by Score\n& Trigger Auto-Match Alerts (>=68%)"]
```

---

## 4. Matching Algorithm Formula

1. **Haversine Distance (Great-Circle km):**
   $$d = 2R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$
   where $R = 6371\text{ km}$.

2. **Weighted Score Breakdown (Max = 100):**
   - **Location Proximity (40 pts):** Full 40 for same neighborhood; otherwise linear decay based on `distKm / maxKm`.
   - **Time Overlap (35 pts):** Full 35 for identical departure time; decays as `|timeA - timeB|` approaches `allowedGap`.
   - **Schedule Overlap (15 pts):** Jaccard similarity $|D_A \cap D_B| / |D_A \cup D_B| \times 15$.
   - **Trust & Preferences (10 pts):** Verified badge (+4), rating ≥ 4.5 (+3), same destination / same-gender bonus (+3).

---

## 5. Test Cases Matrix

| ID | Feature | Input / Action | Expected Outcome | Status |
| --- | --- | --- | --- | --- |
| TC-01 | Campus Email Restriction | Sign up with `alex@gmail.com` | Rejected with `@college.edu` error message | Pass |
| TC-02 | OTP Verification | Enter matching 6-digit OTP | Verified badge activates & banner disappears | Pass |
| TC-03 | Matching Engine | Priya (`Indiranagar`, `08:30`, Request) | Ranks Kabir (`Indiranagar`, `08:35`) & Arjun (`Ulsoor`, `08:25`) highest | Pass |
| TC-04 | Women-Only Filter | Male user tries to request Sneha’s women-only ride | Blocked from requesting; hidden from male match results | Pass |
| TC-05 | Privacy Gate | View host contact while request is `pending` | Phone number remains masked (`+91 ••••• ••XX`) | Pass |
| TC-06 | Accept & Chat Unlock | Host clicks **Accept** on pending request | Seats decrement by 1, phone reveals, in-app chat unlocks | Pass |
| TC-07 | Block User | User blocks another student | Blocked user’s rides disappear from Browse, Matches & Map | Pass |
| TC-08 | Cost-Split Calculator | 10 km, 16 km/l, ₹102/l, 3 occupants | Calculates ₹64 total fuel, ₹21/student, 3.84 kg CO₂ avoided | Pass |
| TC-09 | Post-Ride Review | Submit 5★ review in Ride History | Updates partner’s average rating and review count | Pass |
| TC-10 | Admin Dashboard | Log in as `admin@college.edu`, resolve report & approve College ID | Open safety reports KPI decreases; report marked `resolved`; student ID verified | Pass |
| TC-11 | College ID Verification | Submit Roll Number `CS23B1042` via College ID tab | Status becomes `pending` for admin review (or verified immediately in Demo mode) | Pass |
| TC-12 | Unblock User | Block a peer, then open Profile → Safety Settings → Unblock | Peer is removed from blocked list and reappears in Browse & Matches | Pass |

---

## 6. Future Scope & Production Deployment
- Connect the frontend to a **Node.js/Express** or **Django REST** API backed by **PostgreSQL + PostGIS** using the provided `database/schema.sql`.
- Replace simulated OTP with **real campus email OTP (Nodemailer / SES)** or **College SSO (OAuth 2.0)**.
- Upgrade the offline SVG map to **Leaflet + OpenStreetMap** or **Google Distance Matrix API** for live turn-by-turn road ETA and route-corridor pickup matching.
- Add **WebSockets / Socket.io** for real-time chat and **Firebase Cloud Messaging (FCM)** push notifications.
- Deploy frontend on **Vercel / Netlify**, backend on **Render / Railway**, and database on **Supabase / Neon**.
