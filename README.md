# Kitchen Assistent

A responsive Next.js application with built-in API route handlers and the
MongoDB models used by the original kitchen application. No NestJS service or
mobile application is required.

## Getting started

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `MONGODB_URI` to the same
   database URI **and database name** used by the original application. The
   example uses its default local database.
3. Set `JWT_SECRET` to the existing application's secret to keep its tokens
   compatible. Use a strong secret in production.
4. Run `npm run dev` and open `http://localhost:3000`.

The application reads and writes the configured database directly. It does not
copy data, seed accounts, run backfills, or create database indexes at startup.
Back up the database before using the replacement for writes. Existing indexes
should be retained.

Authentication, recipes, users, chat, notifications, and contact endpoints are
served under `/api` by Next.js. The browser uses same-origin API requests.

## Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS` to send password
reset and contact messages. Optionally set `SMTP_SECURE`, `CONTACT_FROM_EMAIL`
and `CONTACT_TO_EMAIL`. Set `PASSWORD_RESET_URL` to the public reset-password
page in production. In development, password reset can expose a reset link when
`ENABLE_DEV_PASSWORD_RESET_LINK` is enabled. Never enable that behavior in
production or commit `.env.local`.

## Commands

- `npm run dev` starts the development server.
- `npm run build` builds the application.
- `npm start` starts the production server after building.
- `npm test` runs the existing Jest tests.
