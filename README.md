<div align="center">

<img src="public/brand/icon-512.png" alt="Threads Clone" width="112" height="112" />

# Threads Clone

**An independent, full-stack Threads 1:1-style clone — React, TypeScript, Supabase and Vercel.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Open%20Website-000000?style=flat-square&logo=vercel)](https://threads-clone-alpha-six.vercel.app/login)
[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite)](https://vite.dev/)
[![Supabase](https://img.shields.io/badge/Backend-Supabase-3ECF8E?style=flat-square&logo=supabase)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Deployment-Vercel-000000?style=flat-square&logo=vercel)](https://vercel.com/)

**Live website:** https://threads-clone-alpha-six.vercel.app/login

</div>

---

## Overview

Threads Clone is an independent full-stack social web application designed as a close, 1:1-style recreation of the Threads web experience. It aims to reproduce the familiar layout, navigation, responsive behavior and social interaction patterns of Threads while implementing its own application code and backend integration.

The frontend is built with **React, TypeScript and Vite**. **Supabase** provides the backend foundation, including authentication, PostgreSQL, file storage and realtime capabilities. The public website is deployed on **Vercel**.

This is an unofficial independent project. It is not the official Threads service and is not affiliated with, sponsored by, or endorsed by Meta Platforms, Instagram or Threads.

## Application modules

The codebase contains implementation modules for:

- Account registration, sign-in, session persistence and password recovery.
- User profiles, profile editing and onboarding.
- Feed posts, threaded replies and media attachments.
- Likes, reposts, shares and saved posts.
- Search, follows and recommendations.
- Notifications and realtime updates.
- Direct messaging.
- Administrative and account-management workflows.
- Responsive desktop and mobile layouts, RU/EN localization, themes and PWA assets.

These modules are integrated with the Supabase service layer. Actual availability of each backend-dependent function depends on the deployed Supabase configuration, database migrations, Row Level Security policies, Storage policies and environment variables. The public deployment is provided for testing; feature-by-feature production verification is still required before claiming that every function works without limitations.

## Technology

| Area | Stack |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8 |
| Styling | Tailwind CSS 4 |
| Motion | Framer Motion |
| Routing | React Router |
| State | Zustand |
| Backend | Supabase Auth, PostgreSQL, Storage, Realtime |
| Hosting | Vercel |

## Run locally

Requirements: Node.js 20+ and npm 10+.

```bash
npm install
cp .env.example .env
npm run dev
```

Set the following public client variables in `.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
VITE_APP_DOWNLOAD_URL=
```

The Supabase URL and publishable/anon key are browser-facing configuration values. **Never put a Supabase service-role key or other privileged secret in a `VITE_*` variable or commit it to GitHub.**

## Supabase setup

The SQL migrations are stored in `supabase/migrations/`. Review them and apply them to the intended Supabase project in the documented order before enabling production traffic. The repository also contains verification SQL and the account-deletion Edge Function.

Do not blindly rerun migrations against a database containing live user data. Back up the database first and review each migration's effects.

## Deploy to Vercel

1. Import `Syntxwl/Threads` from GitHub in the Vercel dashboard.
2. Select **Vite** as the framework (or allow Vercel to detect it).
3. Build command: `npm run build`.
4. Output directory: `dist`.
5. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and, if needed, `VITE_APP_DOWNLOAD_URL` under Project Settings → Environment Variables.
6. Deploy the `main` branch after the Supabase schema, RLS policies and Storage configuration have been verified.

The repository includes `vercel.json` with the Vite build/output settings, SPA routing rewrite and security headers.

## Project structure

```text
src/
  app/          Application shell, providers and routing
  components/   Shared UI components
  features/     Feature-specific UI and logic
  pages/        Application routes
  services/     Supabase, auth, feed, profile, messaging and storage services
  store/        Client state
  types/        Shared and database types
supabase/
  migrations/   PostgreSQL schema, RLS, functions, indexes and realtime setup
  functions/    Supabase Edge Functions
public/
  brand/        Logos, icons and PWA assets
```

## Developer

**Syntx** — Independent Developer  
GitHub: [@Syntxwl](https://github.com/Syntxwl)

## Disclaimer

This project is an independent, unofficial implementation inspired by Threads' publicly observable interface and interaction patterns. It does not use or claim access to Meta's private source code, and it is not affiliated with, authorized by, sponsored by, or endorsed by Meta Platforms, Inc., Instagram or Threads. All trademarks belong to their respective owners.
