# CampusPulse — CSE Student Management CRM - Task 4 - 21/12/26

A full-stack **Student Management CRM** built with **Node.js, Express, MongoDB (Mongoose), ExcelJS**, and a clean modern Single-Page Web App. It imports and manages the **921-student CSE 2025–26 dataset** across **13 divisions (`5CSE2`–`5CSE14`)**, automatically flags data integrity issues, supports full CRM workflows (status tracking, notes, counseling logs, follow-ups, bulk updates, Excel import/export), and includes a **built-in live-database Chatbot Assistant**.

## Key Features

- **Automatic Excel Dataset Import (`C:\Users\darshan\Downloads\cse`)**
  - Imports all 13 `.xlsx` division sheets (`5CSE2_202526.xlsx` – `5CSE14_202526.xlsx`) including unlabelled column `F` email addresses.
  - Idempotent upsert by `enrollmentNo` — safe to re-sync anytime without duplicating records or wiping CRM notes/statuses.
  - Upload additional `.xlsx` files through a validation page with header mapping, row-level issues, duplicate detection, and insert/update counts before commit.
  - AI can suggest column mappings from header text only; student row values are not sent to Gemini. Admins review and confirm every suggestion before importing.
- **Overview Dashboard & Data Quality Audit**
  - Live KPI cards, stacked Division Capacity & Lab Batch SVG bar chart, Admission Cohort donut chart, Common Name Tokens, and Recent CRM Activity.
  - Automatically catches real dataset anomalies:
    - A 10-digit value that resembles a phone number in an Enrollment No.
    - A 12-digit extended-batch ID.
    - Missing division sequence gap (`5CSE1`).
- **Student Directory & CRM Profile Drawer**
  - Search, multi-filter (Division, Batch, Cohort, Status, Flagged-only), sorting, pagination, bulk status/tag updates, manual add/edit/delete, and filtered `.xlsx` export.
  - Per-student CRM drawer with attendance %, CGPA, counselor assignment, tags, summary notes, follow-up due dates, and full interaction timeline (`Note`, `Call`, `Email`, `Meeting`, `Counseling`, `Follow-up`).
- **Integrated Dataset Chatbot (`CampusPulse Assistant`)**
  - Available both as a **floating slide-over drawer** on every page and a **full-page AI Assistant view**.
  - Works **100% out of the box with no API key required** via a live MongoDB query engine (`backend/services/chatbot.service.js`).
  - Supports student lookups (by name, enrollment no, email, or roll no + division), division comparisons, lab batch counts, cohort filters, data quality audits, CRM statuses, follow-ups, common surnames, and direct `.xlsx` export links.
  - Optional: add `GEMINI_API_KEY` in `.env` for import column suggestions (header text only) and chatbot phrasing on verified DB facts.

## Authentication & Authorization (RBAC)

- Password hashing with Node `crypto.scrypt` + per-user random salt and timing-safe verification.
- Signed HS256 JWT sessions stored in an `HttpOnly`, `SameSite=Lax` cookie (`cp_auth_token`) with optional `Authorization: Bearer <token>` support.
- Three built-in roles enforced on every API route **and** inside chatbot CRM mutations:
  - **`admin`** — full access, dataset import/sync, student creation/deletion, and **Users & Access** management.
  - **`faculty`** — view, edit student CRM fields, bulk updates, log/toggle interactions, export `.xlsx`, chatbot mutations.
  - **`viewer`** — read-only browsing, read-only chatbot queries/navigation, and `.xlsx` export. (Self-registered accounts always start as `viewer`.)
- Default seeded demo accounts (change passwords in production!):
  - Admin: `admin@paruluniversity.ac.in` / `Admin@2026`
  - Faculty: `faculty@paruluniversity.ac.in` / `Faculty@2026`
  - Viewer: `viewer@paruluniversity.ac.in` / `Viewer@2026`

## Quick Start

```powershell
cd "Task 4 - CampusPulse Student Management CRM"
npm.cmd install
npm.cmd run seed      # imports all 13 .xlsx files into MongoDB (student_crm_db)
npm.cmd start         # starts server at http://localhost:5050
```

> Make sure MongoDB is running locally on `127.0.0.1:27017` (or update `MONGODB_URI` in `.env`).
