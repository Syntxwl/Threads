# Threads — Supabase Backend Infrastructure & Deployment Guide

> **Статус выполнения:** Все SQL-миграции (`001`–`017`), типы TypeScript (`src/types/database.ts`), клиент (`src/services/supabaseClient.ts`), полный сервисный слой (`authAdapter`, `profileService`, `feedAdapter`, `storageService`, `messagingService`, `notificationsService`, `searchService`), интеграция UI и конфигурация хостинга (`vercel.json`) **подготовлены в репозитории**, но **НЕ проверены против живого проекта Supabase из этого окружения** (отсутствуют `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY`).

---

## 1. Архитектурный аудит текущего приложения (по исходному коду)

| Экран / модуль | Состояние в UI / Zustand | Текущий backend-вызов | Таблица(ы) БД | Доступ (RLS) | Сохранение сейчас |
|---|---|---|---|---|---|
| Вход / выход / сброс пароля | `authAdapter.ts`, `useAppStore.ts` | `POST /auth/v1/token`, `/recover`, `/logout` | `auth.users`, `profiles`, `user_settings` | Владелец читает/меняет только свой `user_settings` и свой `profiles` | Токен в `localStorage` (`threads_clone_auth_access_token`) |
| Лента и pull-to-refresh / Home | `HomePage.tsx`, `MobileBottomNav.tsx` | `GET /rest/v1/posts?deleted_at=is.null&order=created_at.desc` | `posts`, `post_media`, `polls`, `poll_options` | Публичные посты + посты разрешённых авторов (без блокировок) | Состояние в памяти Zustand (`feedAdapter.ts`) |
| Создание публикации / New Thread | `ComposerModal.tsx` | Готов метод `feedAdapter.createPost(...)` | `posts`, `post_media`, `polls`, `poll_options`, `hashtags`, `post_mentions` | `INSERT` только при `author_id = auth.uid()` | Локально; готово к подключению |
| Черновики | `DraftsModal` / `DraftPost` | Не подключено (схема готова) | `drafts` | Строго `user_id = auth.uid()` | Локальное состояние |
| Реакции (лайки, репосты, закладки, шаринг) | `useAppStore.ts` | Готовы `toggleLikeRemote`, `toggleRepostRemote`, `toggleBookmarkRemote` | `post_likes`, `post_reposts`, `post_bookmarks`, `saved_collections`, `saved_collection_items`, `post_shares` | Лайки учитывают `private_likes`; закладки и коллекции строго приватны | Локальное состояние; готово к подключению |
| Профиль и настройки | `ProfilePage`, `SettingsState` | Не подключено (схема 1:1 готова) | `profiles`, `public_profiles` (VIEW), `user_settings` | `user_settings` строго owner-only | Локальное состояние |
| Социальный граф и модерация | `follows`, блокировки, ограничения | Не подключено (схема готова) | `follows`, `blocked_users`, `restricted_users`, `hidden_profiles` | Блокировки/скрытия приватны; заявки `pending` для закрытых профилей | Локальное состояние |
| Сообщения (Direct) | `MessagesPage.tsx` | Не подключено (схема + Realtime + RPC готовы) | `conversations`, `conversation_members`, `messages`, `message_attachments`, `message_reactions` | Строго участники беседы (`is_conversation_member`) | Локальное состояние |
| Активность и жалобы | `ActivityPage`, `ReportProblemModal` | Не подключено (схема + Realtime готовы) | `notifications`, `reports` | Получатель видит только свои уведомления; автор видит только свои жалобы | Локальное состояние |
| Поиск и тренды | `SearchPage`, `trending_topics` | Готовы RPC `search_profiles`, `search_posts` | `hashtags`, `post_hashtags`, `post_mentions`, `recent_searches`, `trending_topics` | Учитывает блокировки и приватность; `recent_searches` owner-only | Локальное состояние |
| Медиафайлы | Аватары, фото/видео постов, вложения Direct | Не подключено (бакеты готовы) | `storage.buckets` (`avatars`, `post-media`, `message-media`) | По префиксу `auth.uid()` / `is_conversation_member` | Не подключено |

---

## 2. Схема связей (упрощённая ER-диаграмма)

```text
auth.users ──1:1── profiles ──1:1── user_settings
                      │
      ┌───────────────┼───────────────┬──────────────────┬───────────────────┐
      ▼               ▼               ▼                  ▼                   ▼
    posts          follows     blocked_users       conversations       notifications
  (self FK:     (pending /      restricted_users    conversation_members   reports
   parent/root)  accepted)      hidden_profiles          │             recent_searches
      │                                              messages
  ┌───┼───────┬──────────┬──────────┐                    ├── message_attachments
  ▼   ▼       ▼          ▼          ▼                    └── message_reactions
media polls  likes    reposts   bookmarks
      │     shares   hashtags   collections
    options          mentions
      │
    votes
```

Всего: **34 таблицы** в схеме `public`, представление `public_profiles` (`security_invoker = true`), **3 бакета Storage**.

---

## 3. Структура SQL-миграций

Все файлы полностью **неразрушающие и идемпотентные** (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, проверка `pg_policies` / `pg_trigger` / `pg_publication_tables` перед созданием). Отсутствуют `DROP TABLE`, `DROP SCHEMA`, `TRUNCATE` и массовое удаление данных.

1. `001_core_schema.sql` — расширения `pgcrypto`, `pg_trgm`, `unaccent`, функции `set_updated_at()`, `normalize_username()`.
2. `002_profiles.sql` — `profiles`, `user_settings`, `sync_profile_privacy()`, view `public_profiles`.
3. `003_posts_and_media.sql` — `posts`, `post_media`, `drafts`, `polls`, `poll_options`, `poll_votes`, `validate_poll_vote()`.
4. `004_threads_and_replies.sql` — `set_post_thread_metadata()`, `custom_lists`, `custom_list_members`, `trending_topics`.
5. `005_reactions_and_bookmarks.sql` — `post_likes`, `post_reposts`, `post_bookmarks`, `saved_collections`, `saved_collection_items`, `post_shares`.
6. `006_followers.sql` — `follows`, `blocked_users`, `restricted_users`, `hidden_profiles`, хелперы `is_blocked_between()`, `is_following()`, `can_view_profile()`.
7. `007_messaging.sql` — `conversations`, `conversation_members`, `messages`, `message_attachments`, `message_reactions`, `is_conversation_member()`, RPC `get_or_create_direct_conversation()`.
8. `008_notifications.sql` — `notifications`, `reports`.
9. `009_search.sql` — `hashtags`, `post_hashtags`, `post_mentions`, `recent_searches`, generated `search_vector`, RPC `search_profiles()` и `search_posts()`.
10. `010_storage.sql` — бакеты `avatars` (public, 5 МБ), `post-media` (public, 25 МБ), `message-media` (private, 20 МБ) и политики `storage.objects` с проверкой UUID-префиксов.
11. `011_rls_policies.sql` — включение RLS на всех 32 таблицах и строгие политики доступа.
12. `012_functions_and_triggers.sql` — `handle_new_user()`, триггеры счётчиков, превью/непрочитанных сообщений, уведомлений, парсер `#хэштегов` и `@упоминаний`, защита счётчиков и `is_verified` от подмены, RPC `mark_conversation_read()`, `get_user_insights()`, `refresh_trending_topics()` (последний закрыт от клиентских ролей).
13. `013_indexes_and_performance.sql` — B-tree, partial (`deleted_at IS NULL`, `is_read = false`) и GIN/trigram индексы для русского и английского поиска.
14. `014_realtime.sql` — безопасное добавление `messages`, `conversation_members`, `conversations`, `notifications` в `supabase_realtime`.
15. `015_product_fixes.sql` — идемпотентный патч RLS/RPC: политики `post_media_owner_update`, `post_media_update_own`, `message_attachments_delete_sender`, RPC `check_username_available(candidate text)` и корректировка счётчиков хэштегов при редактировании постов.
16. `016_audit_fixes.sql` — аудит-исправления: добавлен `'video/quicktime'` в бакет `message-media`, исправлен `normalize_username()` после обрезки до 30 символов, уведомление при принятии заявки на закрытый профиль (`trg_notify_on_follow_accepted`), декремент счётчиков хэштегов при soft-delete и синхронизация RLS `post_media`/`polls`/`poll_options` с `visibility`/`expires_at`.
17. `017_auth_profile_safety.sql` — устойчивость связки `auth.users` ↔ `public.profiles`: гарантированный уникальный fallback в `handle_new_user()`, owner-only RPC `ensure_own_profile()` для восстановления отсутствующего профиля и идемпотентный backfill `profiles`/`user_settings`.
18. `repair_posts_permissions.sql` — исправляет `permission denied for table posts`: явные least-privilege `GRANT` на схему `public`, все таблицы, view `public_profiles` и клиентские RPC (без прав записи для `anon` и без клиентского `INSERT` в `notifications`).
19. `repair_posts_rls.sql` — идемпотентная проверка/выравнивание строгих RLS-политик `posts` и `post_media` (`auth.uid() = author_id`, без `USING (true)`).
20. `repair_notifications_rls.sql` — owner-only RLS и права на `notifications` (`recipient_id = auth.uid()`), плюс идемпотентная регистрация в `supabase_realtime`.
21. `admin_roles.sql` — таблица `public.user_roles`, server-side проверка `public.is_super_admin(uuid)` (требует подтверждённый `santiz.wel@gmail.com` и роль `super_admin`), `public.get_my_role_info()`, защита от эскалации ролей.
22. `admin_audit_logs.sql` — append-only таблица `public.admin_audit_logs` и закрытая от клиентских ролей функция `public.log_admin_action(...)`.
23. `unique_usernames.sql` — уникальный индекс `lower(username)`, проверка формата и обновлённый RPC `public.check_username_available(text)`.
24. `profile_onboarding.sql` — поля `onboarding_completed` / `onboarding_completed_at` в `profiles`, backfill существующих профилей, owner-only RPC `public.complete_profile_onboarding(...)`.
25. `profile_creation_trigger.sql` — обновление `handle_new_user()`, чтобы новые аккаунты получали `onboarding_completed = false` и гарантированно уникальный username.
26. `profile_security_policies.sql` — усиленный триггер `prevent_profile_tampering()` (неизменяемый `id`, защита счётчиков и `is_verified` только для `is_super_admin()`).
27. `admin_rls_policies.sql` — RLS и least-privilege `GRANT` на `user_roles` и `admin_audit_logs`, политики модерации `reports`, плюс серверные RPC `admin_get_dashboard_stats`, `admin_list_users`, `admin_set_user_ban`, `admin_set_user_verified`, `admin_delete_post`, `admin_list_reports`, `admin_update_report_status`, `admin_get_audit_logs`, `admin_get_system_health`.
28. `fix_admin_action_logging.sql` — исправляет `function public.log_admin_action(text, unknown, uuid, jsonb) does not exist`: гарантирует наличие `public.log_admin_action(text, text, uuid, jsonb)` с проверкой `is_super_admin(auth.uid())`, явными приведениями `::text`, защитой от несуществующих записей и защитой от дублирующихся записей в `admin_audit_logs` при повторных кликах.
29. `account_management_and_admin_security.sql` — защита `SUPER_ADMIN` (`santiz.wel@gmail.com`) на уровне БД (`is_protected_super_admin`, триггер `trg_user_roles_protect_super_admin`), триггер неизменяемости `admin_audit_logs`, управление ролями (`admin_set_user_role`), подробная карточка пользователя (`admin_get_user_details`), фильтрация журнала (`admin_get_audit_logs_filtered`) и server-only функции (`get_user_storage_paths`, `record_account_deletion_audit`, отозваны у `PUBLIC`, `anon`, `authenticated`).

### Edge Function для безопасного удаления аккаунтов

Файл: `supabase/functions/delete-account/index.ts`

```bash
supabase functions deploy delete-account
```

Обязательные переменные окружения Edge Function (устанавливаются автоматически в Supabase Cloud, **никогда не добавляются в `VITE_*` / клиент**):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGIN` (опционально, например `https://<your-domain>`)

---

## 4. Пошаговый запуск в Supabase Dashboard

1. **Резервная копия (если в проекте уже есть данные):**
   - `Project Settings → Database → Backups` — создайте snapshot или экспорт через `pg_dump`.
2. **Применение миграций:**
   - Откройте `SQL Editor` в Supabase Dashboard.
   - По очереди вставьте и выполните файлы `supabase/migrations/001_core_schema.sql` … `017_auth_profile_safety.sql`, затем ремонтные (`repair_posts_permissions.sql`, `repair_posts_rls.sql`, `repair_notifications_rls.sql`), затем административные и onboarding-миграции строго в порядке:
     1. `admin_roles.sql`
     2. `admin_audit_logs.sql`
     3. `unique_usernames.sql`
     4. `profile_onboarding.sql`
     5. `profile_creation_trigger.sql`
     6. `profile_security_policies.sql`
     7. `admin_rls_policies.sql`
   - Если используете Supabase CLI, можно выполнить `supabase db push` после привязки проекта (`supabase link`).
3. **Проверка результата (только чтение):**
   - Выполните `supabase/verify_schema.sql`.
   - Ожидаемый результат:
     - 34 таблицы в `public`, **0 строк** в запросе таблиц без RLS;
     - 3 бакета (`avatars`, `post-media`, `message-media`, у `message-media` `public = false`);
     - **0 строк** в запросе `SECURITY DEFINER` функций без `search_path`;
     - 4 таблицы в `supabase_realtime`.
4. **Настройка Supabase Auth:**
   - `Authentication → URL Configuration`: добавьте ваш домен Vercel в `Site URL` и `Redirect URLs` (`https://<your-domain>/login`, `https://<your-domain>/reset_password`).
5. **Обновление трендов (опционально):**
   - Функцию `public.refresh_trending_topics(15)` можно запускать по расписанию через `pg_cron` (в Supabase Extensions) или серверную Edge Function с `SUPABASE_SERVICE_ROLE_KEY`.

---

## 5. Безопасность и модель защиты

- RLS включён на всех 32 таблицах; приватные таблицы (`user_settings`, `drafts`, `post_bookmarks`, `saved_collections`, `blocked_users`, `conversations`, `messages`, `notifications`, `reports`, `recent_searches`) строго ограничены владельцем или участником беседы.
- Бакет `message-media` создан приватным; загрузка и чтение защищены проверкой UUID-префикса и членства в беседе.
- Все функции с повышенными правами (`SECURITY DEFINER`) жёстко фиксируют `SET search_path = public`.
- Прямое изменение счётчиков (`likes_count`, `replies_count`, `reposts_count`, `shares_count`, `followers_count`, `following_count`, `posts_count`) и флага `is_verified` со стороны клиентской роли `authenticated` заблокировано триггерами.
- `SUPABASE_SERVICE_ROLE_KEY` запрещено помещать в переменные `VITE_*`, клиентский код или `vercel.json`.

---

## 6. Переменные среды для Vercel Hosting

В `Vercel Dashboard → Project → Settings → Environment Variables` добавьте:

| Переменная | Обязательна | Описание |
|---|---|---|
| `VITE_SUPABASE_URL` | Да | URL проекта Supabase (`https://<project-ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Да | Публичный `anon` ключ Supabase (безопасен для клиента при включённом RLS) |
| `VITE_APP_DOWNLOAD_URL` | Нет | URL для QR-карточки на экране входа |

> `SUPABASE_SERVICE_ROLE_KEY` в Vercel для статического Vite SPA **НЕ нужен**. Если в будущем добавите серверные функции (`/api/*`) или Edge Functions, храните его только на сервере без префикса `VITE_`.

Файл `vercel.json` настраивает:
- `buildCommand: "npm run build"`, `outputDirectory: "dist"`;
- SPA rewrite на `/index.html` для корректной работы клиентских маршрутов;
- заголовки `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (без `X-Frame-Options`);
- долгое кэширование для `/assets/*` и `no-cache` для `/index.html` и `/sw.js`.

---

## 7. Откат / диагностика

- Поскольку миграции не удаляют существующие объекты, при ошибке на конкретном шаге просто исправьте причину и повторно запустите этот файл — остальные таблицы не пострадают.
- Для диагностики используйте исключительно read-only запросы из `supabase/verify_schema.sql`.
- Если требуется удалить созданную тестовую схему в **пустом** dev-проекте, делайте это вручную только после проверки backup и подтверждения, что данных пользователей нет.

---

## 8. Следующие шаги по подключению UI (рекомендуемый порядок)

1. Перевести `authAdapter.ts` на `supabaseClient.ts` и по возможности перейти на HttpOnly/PKCE-сессию (refresh token + безопасное обновление `accessToken`) вместо хранения голого токена в `localStorage`.
2. Подключить `ComposerModal.tsx` к `feedAdapter.createPost(...)` + загрузку медиафайлов в `post-media`.
3. Подключить реакции (`likes`, `reposts`, `bookmarks`) к методам `feedAdapter.toggle*Remote(...)`.
4. Подключить `MessagesPage.tsx` к `get_or_create_direct_conversation`, `mark_conversation_read` и подписке Realtime на `messages` / `conversation_members`.
5. Подключить `ActivityPage` к `notifications` (Realtime) и `SettingsPage` к `user_settings`.
