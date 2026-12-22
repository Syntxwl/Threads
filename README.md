<div align="center">

<img src="public/brand/icon-512.png" alt="Threads Clone Logo" width="120" height="120" />

# Threads Clone

**Независимый экспериментальный веб-проект социальной сети · Independent, solo-developed Threads-inspired social platform experiment**

<p>
  <img src="https://img.shields.io/badge/Status-Experimental-181818?style=flat-square" alt="Status: Experimental" />
  <img src="https://img.shields.io/badge/Author-Syntx-0A0A0A?style=flat-square" alt="Author: Syntx" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Framer_Motion-15-0055FF?style=flat-square&logo=framer&logoColor=white" alt="Framer Motion" />
</p>

<p>
  <a href="#-русская-версия">🇷🇺 Русский</a> &nbsp;·&nbsp;
  <a href="#-english-version">🇬🇧 English</a> &nbsp;·&nbsp;
  <a href="#-technology-stack">Tech Stack</a> &nbsp;·&nbsp;
  <a href="#-brand-assets">Brand Assets</a> &nbsp;·&nbsp;
  <a href="#-project-structure">Architecture</a> &nbsp;·&nbsp;
  <a href="#-getting-started">Getting Started</a> &nbsp;·&nbsp;
  <a href="#-disclaimer">Disclaimer</a>
</p>

</div>

---

## 🇷🇺 Русская версия

### О проекте

**Threads Clone** — независимый экспериментальный веб-проект, вдохновлённый визуальной системой, архитектурой интерфейса и пользовательским опытом веб-версии Threads.

Проект разрабатывается полностью самостоятельно, в одиночку, как инженерный и дизайнерский эксперимент по воссозданию современной высокооткликовой социальной веб-платформы без использования шаблонных заглушек и демонстрационных данных.

### Цели проекта

- Детальное воспроизведение современного интерфейса, композиции, типографики и микровзаимодействий веб-платформы.
- Проектирование чистой модульной фронтенд-архитектуры, готовой к подключению реального бэкенда и пользовательской авторизации.
- Отработка плавных анимаций, модальных окон, многоуровневых меню, переключения тем и адаптивного дизайна для Desktop и Mobile.
- Соблюдение строгого принципа **zero mock data**: интерфейс отображает честные пустые состояния до подключения реального API, без вымышленных пользователей и фиктивных публикаций.

### Особенности

- **Интерфейс и навигация:** фиксированная боковая панель с секцией лент, выпадающее меню «Ещё» с подменю внешнего вида, адаптивная мобильная шапка и нижняя панель навигации.
- **Плавные анимации:** переходы маршрутов, анимированные меню, модальные окна и splash-экран авторизации на базе Framer Motion.
- **Темы оформления:** полноценная поддержка тёмной, светлой и системной темы (`Dark` / `Light` / `Auto`) с синхронизацией `theme-color`.
- **Авторизация и восстановление доступа:** экран входа с генерацией реального QR-кода, страница восстановления пароля и клиентский REST-адаптер для Supabase Auth.
- **Локализация:** встроенная поддержка русского и английского языков (`RU` / `EN`).
- **Брендинг и PWA:** единая визуальная айдентика, полный набор иконок (PNG, SVG, favicon, Apple Touch Icon, PWA-иконки), `manifest.webmanifest` и оформленная страница 404.

### Разработчик

- **Syntx** — Independent Developer *(индивидуальная разработка, solo project)*

> **Отказ от ответственности:** Threads Clone является независимым некоммерческим экспериментальным проектом. Проект **не аффилирован**, не спонсируется и не одобрен компаниями **Meta Platforms, Inc.**, **Instagram** или **Threads**. Все упоминания используются исключительно в контексте вдохновения и образовательно-инженерной практики.

---

## 🇬🇧 English Version

### About the Project

**Threads Clone** is an independent, experimental web application inspired by the visual language, layout architecture, and interactive user experience of Threads on the web.

This project is designed and built completely solo as an engineering and UI craftsmanship experiment focused on recreating a modern, responsive social web platform with real architectural foundations and zero mock data.

### Project Goals

- Reconstruct a refined social web interface with accurate proportions, typography, spacing, and interactive micro-transitions.
- Establish a clean, modular frontend architecture ready to connect to a live backend and real authentication services.
- Implement smooth motion choreography, multi-step menus, theming, localization, and responsive Desktop/Mobile layouts.
- Maintain a strict **zero mock data** policy: every feed, profile, and recommendation surface uses clean empty states until connected to a live backend—never fake posts or fabricated accounts.

### Features

- **Layout & Navigation:** persistent desktop sidebar with custom feed lists, multi-level "More" popover with appearance switcher, plus dedicated mobile header and bottom tab bar.
- **Fluid Motion:** animated route transitions, interactive overlays, dialogs, and auth splash transitions powered by Framer Motion.
- **Theming:** full `Dark`, `Light`, and `System` appearance support with adaptive surfaces and synchronized browser `theme-color`.
- **Authentication Flow:** login experience with real scannable QR code generation, password recovery view, and an optional client-side Supabase Auth REST adapter.
- **Localization:** built-in bilingual interface supporting English and Russian (`EN` / `RU`).
- **Brand Identity & PWA Readiness:** unified brand logo system across desktop, mobile, auth screens, splash overlay, and 404 page, accompanied by complete favicon, Apple Touch, SVG, and PWA icon assets plus `manifest.webmanifest`.

### Developer

- **Syntx** — Independent Developer *(solo project)*

> **Disclaimer:** Threads Clone is an independent, non-commercial experimental project. It is **not affiliated with**, endorsed by, or connected to **Meta Platforms, Inc.**, **Instagram**, or **Threads** in any way.

---

## 🛠 Technology Stack

All packages listed below reflect the actual dependencies configured in `package.json`:

| Layer | Technology | Role |
| --- | --- | --- |
| **UI Framework** | React 19 (`react`, `react-dom`) | Component architecture and concurrent rendering |
| **Language** | TypeScript 7 (`typescript`) | Strict static typing across UI, stores, and services |
| **Build Tool** | Vite 8 (`vite`, `@vitejs/plugin-react`) | Fast local development server and production bundling |
| **Styling** | Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/vite`) | Design tokens, dark/light themes, responsive utility layout |
| **Animations** | Framer Motion 15 (`framer-motion`) | Transitions, menus, modals, and auth splash choreography |
| **Routing** | React Router DOM v7 (`react-router-dom`) | Client-side navigation, nested layouts, and 404 handling |
| **State Management** | Zustand 5 (`zustand`) | Lightweight reactive state for auth, UI, feeds, and theme |
| **Icons** | Lucide React (`lucide-react`) | Consistent UI iconography alongside custom SVG marks |
| **Utilities** | `qrcode`, `dotenv` | Real scannable QR code generation on the login view |
| **Auth Integration** | Supabase Auth REST (`fetch` adapter) | Optional live authentication via `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` (no external SDK required) |

---

## 🎨 Brand Assets

All official brand deliverables are stored in `public/brand/` and wired into `index.html`, `public/manifest.webmanifest`, and `src/components/icons/BrandLogo.tsx`:

| File | Dimensions / Format | Usage |
| --- | --- | --- |
| `public/brand/logo.png` | `1254×1254` PNG (RGBA) | Original high-resolution master brand mark |
| `public/brand/logo-256.png` | `256×256` PNG (RGBA) | Optimized UI retina asset (`1x` / `2x` lockups) |
| `public/brand/logo.svg` | Scalable SVG | Crisp vector rendition and SVG favicon |
| `public/brand/favicon-16x16.png` | `16×16` PNG | Standard browser tab favicon |
| `public/brand/favicon-32x32.png` | `32×32` PNG | High-DPI browser tab favicon |
| `public/brand/apple-touch-icon.png` | `180×180` PNG | iOS / iPadOS Home Screen icon |
| `public/brand/icon-192.png` | `192×192` PNG | PWA install icon (`any` & `maskable`) |
| `public/brand/icon-512.png` | `512×512` PNG | PWA splash icon, Open Graph image, and README emblem |
| `public/manifest.webmanifest` | Web App Manifest | PWA metadata, icons, and standalone display config |

---

## 📁 Project Structure

```text
.
├── index.html                  # Document metadata, favicons, OG tags, manifest link
├── package.json                # Scripts and dependencies
├── public/
│   ├── manifest.webmanifest    # Progressive Web App manifest
│   └── brand/                  # Master logo, SVG, favicons, Apple Touch & PWA icons
└── src/
    ├── app/                    # App shell and React Router configuration
    ├── components/             # Shared layout, navigation, sidebars, icons, modals, splash
    ├── features/               # Domain UI modules (composer, feeds, menus, etc.)
    ├── locales/                # Bilingual RU / EN translation dictionaries
    ├── pages/                  # Route pages (Feed, Search, Activity, Profile, Auth, 404, etc.)
    ├── services/               # Backend & Supabase Auth REST adapters
    ├── store/                  # Zustand state stores (auth, theme, language, UI)
    └── types/                  # Shared TypeScript interfaces and types
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** `20+`
- **npm** `10+`

### Installation & Development

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (port 3000)
npm run dev
```

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Vite dev server on `http://localhost:3000` |
| `npm run lint` | Runs TypeScript static type-checking (`tsc --noEmit`) |
| `npm run build` | Creates a production build in `dist/` |
| `npm run preview` | Previews the production build locally |

### Optional Environment Variables

Copy `.env.example` to `.env` if you want to connect live authentication or customize the login QR link:

```env
# Optional Supabase Auth REST integration (live sign-in, recovery, sign-out)
VITE_SUPABASE_URL=""
VITE_SUPABASE_ANON_KEY=""

# Optional URL encoded into the Login page QR card (defaults to window.location.origin)
VITE_APP_DOWNLOAD_URL=""
```

---

## ⚖️ Disclaimer

**Threads Clone** is an independent personal project created by **Syntx** for educational, portfolio, and UI/UX engineering purposes. It is **not affiliated with, associated with, authorized by, endorsed by, or in any way officially connected with Meta Platforms, Inc., Instagram, or Threads**. All product names, trademarks, and registered trademarks mentioned for reference remain the property of their respective owners.
