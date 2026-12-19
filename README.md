# Gujarat Mahila Bachat Kendra Management System

Centralized production-oriented web application to manage women's savings groups across Gujarat, India.

## Geographic Hierarchy

`Gujarat → District → Taluka → Village → Group → Members`

## Technology Stack

- **Frontend:** React.js, Vite, Tailwind CSS, React Router, Axios, Recharts
- **Backend:** Node.js, Express.js, REST APIs, JWT Authentication, RBAC, Zod, `pdfkit`, `express-rate-limit`
- **Database:** PostgreSQL, Prisma ORM

## Local Setup Instructions

### 1. Database Setup (PostgreSQL)

1. Create a PostgreSQL database (e.g. `gmbk_db`).
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` and a strong `JWT_SECRET` (minimum 32 characters).
3. Run migrations and seed roles, permissions, and the initial Super Admin:

```bash
cd backend
npm install
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```

Default seeded Super Admin (override via `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` before seeding):
- Email: `admin@gmbk.gujarat.gov.in`
- Password: `Admin@123456` (change immediately after first login via Settings)

### 2. Run Backend & Tests

```bash
cd backend
npm run dev      # http://localhost:5000
npm test         # Vitest + Supertest suite
```

### 3. Run Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev      # http://localhost:5173
npm run build    # Production build
```

### 4. Database Backups & Docker Deployment

- **PostgreSQL Backup (Windows PowerShell):**
  ```powershell
  cd backend
  .\scripts\backup-db.ps1 -DatabaseName gmbk_db -PgUser postgres
  ```
- **Docker Compose:**
  ```bash
  POSTGRES_PASSWORD=<strong_password> JWT_SECRET=<strong_32_char_secret> docker compose up -d --build
  ```

## API Documentation

See [docs/API.md](docs/API.md) for the complete REST API reference.
