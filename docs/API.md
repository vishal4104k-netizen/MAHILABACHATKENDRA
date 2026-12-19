# Gujarat Mahila Bachat Kendra Management System — REST API Reference

Base URL: `/api`

All protected endpoints require `Authorization: Bearer <JWT>`.

## Health
- `GET /api/health` — Service & PostgreSQL connectivity check.

## Authentication & Users
- `POST /api/auth/login` — Rate-limited login; returns `{ token, user }`.
- `GET /api/auth/me` — Authenticated user profile & permissions.
- `POST /api/auth/change-password` — Update current user's password.
- `GET /api/users` — List users (`users:manage`).
- `POST /api/users` — Create user with role & geographic scope (`users:manage`).
- `PATCH /api/users/:id` — Update user role/status/scope (`users:manage`).
- `GET /api/roles` — List available roles (`users:manage`).

## Geographic Hierarchy & Groups
- `GET /api/districts`, `POST /api/districts`, `PATCH /api/districts/:id`
- `GET /api/talukas`, `POST /api/talukas`, `PATCH /api/talukas/:id`
- `GET /api/villages`, `POST /api/villages`, `PATCH /api/villages/:id`
- `GET /api/groups`, `GET /api/groups/:id`, `POST /api/groups`, `PATCH /api/groups/:id`
- `PUT /api/groups/:id/policy` — Versioned update of group savings, penalty, and loan eligibility policy.

## Members
- `GET /api/members` — Searchable, group-filterable members list.
- `GET /api/members/:id` — Member profile with aggregated savings, penalties, loans, and repayments.
- `POST /api/members` — Register member linked to a group (`GroupMembership`).
- `PATCH /api/members/:id` — Update member profile/status.

## Monthly Savings & Penalties
- `GET /api/savings/dues` — List monthly dues (`PENDING`, `PARTIAL`, `PAID`, `OVERDUE`).
- `POST /api/savings/dues/generate` — Generate monthly dues for active group members.
- `GET /api/savings/payments` — List recorded savings payments with receipts.
- `POST /api/savings/payments` — Record full/partial savings payment (with `idempotencyKey`, unique `Receipt`, and ledger posting).
- `GET /api/penalties` — List penalties with separate charged, collected, and waived totals.
- `POST /api/penalties/assess` — Assess overdue savings penalties per group policy.
- `POST /api/penalties/:id/collect` — Collect penalty with receipt and ledger posting.
- `POST /api/penalties/:id/waive` — Waive penalty (`penalties:waive`).

## Banking, Interest, Charges & Ledger
- `GET /api/bank/accounts`, `POST /api/bank/accounts` — Manage multiple bank accounts per group.
- `GET /api/bank/transactions`, `POST /api/bank/transactions` — Record `DEPOSIT` / `WITHDRAWAL`.
- `PATCH /api/bank/transactions/:id/reconcile` — Mark bank transaction reconciled.
- `GET /api/bank/interest`, `POST /api/bank/interest` — Record actual or clearly-labelled estimated bank interest.
- `POST /api/bank/interest/:id/allocate` — Allocate actual interest to group members.
- `GET /api/bank/charges`, `POST /api/bank/charges` — Record SMS, maintenance, transfer, tax, and other bank charges.
- `GET /api/ledger/balances` — Live 7-category ledger balances.
- `GET /api/ledger/transactions` — Paginated ledger transactions.
- `POST /api/ledger/transactions/:id/reverse` — Non-destructive reversal (`ledger:reverse`).

## Loans & Repayments
- `GET /api/loans/eligibility` — Check member loan eligibility against active `GroupPolicy`.
- `GET /api/loans/applications`, `POST /api/loans/applications` — List & submit loan applications.
- `POST /api/loans/applications/:id/decide` — Approve or reject (`loans:approve`).
- `POST /api/loans/applications/:id/disburse` — Disburse loan, generate schedule (`FLAT`, `REDUCING_BALANCE`, `EMI`, `CUSTOM`), post ledger (`loans:disburse`).
- `GET /api/loans`, `GET /api/loans/:id` — List disbursed loans & view schedules/repayments.
- `POST /api/loans/overdue/mark` — Mark overdue loan installments.
- `POST /api/loans/:id/repayments` — Record loan repayment with explicit principal, interest, and penalty components (`loans:repay`).

## Dashboards, Reports & Audit
- `GET /api/dashboard` — Role-scoped real-time KPIs and monthly trend.
- `GET /api/reports/financial` — Group-wise financial report JSON.
- `GET /api/reports/financial/csv` — Download CSV report.
- `GET /api/reports/financial/pdf` — Download PDF statement.
- `GET /api/audit-logs` — Paginated audit log trail (`audit:read`).
