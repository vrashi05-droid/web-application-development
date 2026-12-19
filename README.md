# CampusPool — Student Carpool & Ride Share Board

A responsive web application that matches verified university students traveling from the same or nearby neighborhoods at similar hours to campus gates.

## Stack & Architecture
- **Frontend:** Zero-build HTML5, CSS3 (custom responsive design system), and modular vanilla JavaScript (`data.js`, `matching.js`, `store.js`, `map.js`, `app.js`).
- **Persistence (Prototype):** Client-side `localStorage` with pre-seeded demo data so the app runs offline with zero setup.
- **Database Schema (Production-ready):** Complete MySQL 8+ relational schema + Haversine SQL matching query in [`database/schema.sql`](database/schema.sql).
- **Maps:** Interactive offline-ready SVG neighborhood & campus gate coordinate map with 5 km pickup radius and route preview ([`js/map.js`](js/map.js)).
- **Academic Deliverables:** Problem statement, objectives, FR/NFR analysis, ER diagram, Use Case diagram, Flowchart/DFD, and test cases in [`docs/PROJECT_REPORT.md`](docs/PROJECT_REPORT.md).

## Quick Start (Local Setup)
1. Clone the repository:
   ```bash
   git clone https://github.com/vrashi05-droid/web-application-development.git
   cd web-application-development
   ```
2. Open [`index.html`](index.html) directly in any modern browser (Chrome, Edge, Firefox, Safari) **or** serve it locally:
   ```bash
   # Option A: VS Code "Live Server" extension on index.html
   # Option B: Python (if installed)
   python -m http.server 3000
   # Option C: Node (if installed)
   npx serve .
   ```
3. All data persists automatically in `localStorage`. Clear site storage (or call `CampusStore.resetDemoData()` in DevTools) to restore the default seed state.

## Environment Variables
The frontend prototype runs completely client-side with **no secrets required**.  
When connecting an optional production backend (Node.js/Express, MySQL, SMTP/Nodemailer, Google Maps, or Firebase push notifications), copy the template and fill in your credentials:

```bash
cp .env.example .env
```

Key placeholders in [`.env.example`](.env.example):
- `ALLOWED_EMAIL_DOMAIN` — Restricted college domain (default `college.edu`)
- `JWT_SECRET`, `OTP_EXPIRY_MINUTES` — Auth token & OTP configuration
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` — MySQL 8+ connection
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` — Email notifications
- `MAPS_PROVIDER`, `GOOGLE_MAPS_API_KEY` — Optional external map provider
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` — Optional push notifications

> **Security:** `.env` and `.env.local` are excluded in `.gitignore`. Never commit real keys, passwords, or tokens.

## Demo Accounts (Instant Switcher on Login Screen)
| Account | Email | Password | Role / Highlights |
| --- | --- | --- | --- |
| **Priya Nair** | `priya.n@college.edu` | `password` | Default signed-in student (Indiranagar, verified, active matches & chat) |
| **Arjun Menon** | `arjun.m@college.edu` | `password` | Driver offering seats (Ulsoor, verified) |
| **Sneha Kulkarni** | `sneha.k@college.edu` | `password` | Women-only driver offer (Koramangala, verified) |
| **Rohan Verma** | `rohan.v@college.edu` | `password` | Bike/scooter free ride offer (HSR Layout) |
| **Diya Patel** | `diya.p@college.edu` | `password` | Unverified student (try Email OTP or College ID verification!) |
| **Campus Admin** | `admin@college.edu` | `admin` | Unlocks **Admin** moderation tab (reports, College ID review, rides) |

## Core Features
- **College-Email Auth & Dual Verification:** Enforces `@college.edu` sign-up, **6-digit Email OTP** verification, and **College ID Card** upload/review workflow.
- **Profile & Safety Settings:** Upload/remove profile photo (automatically resized), edit name/department/year/gender/phone/home neighborhood, emergency contact info, notification preferences (Email, Push, Auto-Match), and manage blocked users (Unblock).
- **Ride Posting & Management:** Driver (offering seats) or Rider (seeking ride), pickup neighborhood & landmark, campus gate destination, recurring (weekly days) or one-time date, flexible window (`±10` to `±45 min`), car/bike, seats, cost split or free, safety preferences (`Open`, `Women-only`, `Same-gender`), edit/complete/cancel rides, multi-partner ride history & reviews.
- **Haversine Matching Engine (`js/matching.js`):** Scores opposite-role rides 0–100 using:
  - Pickup proximity via Haversine formula (**40 pts**)
  - Departure time-window overlap (**35 pts**)
  - Schedule / day overlap via Jaccard index (**15 pts**)
  - Verification, rating & safety compatibility (**10 pts**)
  - Includes clickable **Score Breakdown** bars and recurring **Auto-Match Alerts**.
- **Privacy-First Booking & Chat:** Phone numbers stay masked until acceptance. Accepting a request auto-updates seats, reveals contact details, and unlocks in-app chat.
- **Safety & Trust:** Women-only / same-gender filters, Report & Block user (with inline validation & admin moderation queue), Share Trip summary card for emergency contacts, and post-ride ratings & reviews.
- **Extras:** Interactive SVG Neighborhood Map (`js/map.js`), Fuel & Cost-Splitting Calculator, Carbon Savings Counter (`kg CO₂ saved` + fuel saved), Notifications bell dropdown, and Admin Moderation Dashboard.

## Project Structure
```text
web-application-development/
├── index.html              # Web app shell & modals
├── .env.example            # Environment variable placeholders (no secrets)
├── .gitignore              # Git ignore rules
├── css/
│   └── styles.css          # Responsive design system
├── js/
│   ├── data.js             # Neighborhood coordinates & realistic seed data
│   ├── matching.js         # Haversine formula, scoring engine, CO₂ & fuel calc
│   ├── store.js            # localStorage persistence, auth, booking & safety APIs
│   ├── map.js              # Interactive SVG coordinate map
│   └── app.js              # UI rendering, views, modals & event bindings
├── database/
│   └── schema.sql          # MySQL 8+ schema + Haversine matching SQL query
└── docs/
    └── PROJECT_REPORT.md   # Academic report with ER, Use Case, DFD & test cases
```

## Production Database Setup (Optional)
If running with a MySQL 8+ backend:
```bash
mysql -u your_db_user -p < database/schema.sql
```
See [`database/schema.sql`](database/schema.sql) for table definitions (`users`, `rides`, `ride_requests`, `messages`, `reviews`, `notifications`, `reports`, `user_blocks`) and the indexed Haversine matching query.
