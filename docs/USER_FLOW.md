# Stockroom user flow

Stockroom follows the "Rivet" flow (landing, public pages, sign up, verification, optional two-factor, 4-step
onboarding, dashboard, sections, settings, simulated billing, security, help, lifecycle) adapted to a multi-tenant
e-commerce operations and inventory product. This file describes what is implemented and where it differs.

## Noun mapping
| Rivet | Stockroom |
|---|---|
| workspace | organization (the tenant); signup creates one and makes the user its owner |
| project | store (an organization has one or more stores; signup creates "Main store" and "Main warehouse") |
| template / Explore | the public Explore page (the eight parts of the console); no in-app template catalog |
| starter kit, deployments | dropped (no equivalent); the launch checklist follows product, stock and order instead |
| files | dropped (the product has no file store) |
| analytics (API requests, latency) | Analytics: orders per day, order and payment status, stock movements over 7/14/30/90 days. API request metrics are not recorded |
| messages / inbox | Messages: support conversations |
| add-ons / Products | dropped; plans differ by usage limits only |

## Flow
1. **Landing** `/`: static page for signed-out visitors (rewrite in `next.config.js` when the session cookie is absent); Sign up and Log in buttons; links to every public page. Signed-in visitors go to `/dashboard` (or `/onboarding`).
2. **Public pages** (static HTML in `public/landing`): `/explore`, `/pricing` (Free $0, Growth $29, Scale $79; buttons go to `/signup?plan=<key>`), `/about`, `/contact` (mailto form, nothing saved), `/docs` (quick start, configuration, authentication, API, deployment, testing). Each ends with Sign up / Log in.
3. **Sign up** `/signup`: name (optional), email, password (8+ characters, not a common password). A banner shows the plan chosen on Pricing. In one transaction it creates the user, an organization (Free plan), a store, a warehouse and the owner membership; the user is signed in at once and sent to onboarding. A paid plan chosen at signup starts on that plan with a simulated card and invoice. A verification email is sent and does not block anything.
4. **Log in** `/login`: email, password, optional organization slug (the original field, now optional; the first membership is used otherwise), Forgot password, Sign up link, Google/GitHub buttons only when configured, and the original demo persona buttons (they fill the form; nothing is prefilled). A deactivated account shows "Reactivate and log in" (login never reactivates silently). After login the user returns to the page first requested (`?next=`, same-site paths only), else the dashboard, else onboarding when unfinished.
5. **Email verification** `/verify-email?token=`: single-use link (24 h). A banner in the app lets the user resend. A verified email is required to create API keys and to turn on or receive emailed codes.
6. **Two-factor** `/verify-otp`: shown after a correct password when 2FA is on. Accepts an authenticator code, an emailed 6-digit code, or a recovery code. Never a signup step; turned on in Security. Attempts are limited to 5 per 10 minutes per user.
7. **OAuth**: Google and GitHub, only when `GOOGLE_*` / `GITHUB_*` client id and secret are set. OAuth users are marked verified and get their own organization like a signup. **Not exercised in tests** (needs real provider credentials).
8. **Password recovery** `/forgot-password`, `/reset-password?token=`: same response whether or not the email exists; 1 h single-use link; a rejected weak password does not burn the link; a new password signs the user out everywhere.
9. **Onboarding** `/onboarding` (forced until finished): 1 Profile (name, role at the company, organization name), 2 Preferences (sales channels, theme, email notification choices), 3 Initial setup (organization name, region, environment, first store name/currency/time zone, first warehouse), 4 Launch checklist (organization, verify email, first product, first stock, first order, API key). Progress is saved on the server, steps open one at a time, and "Finish onboarding" needs step 3. Staff who cannot manage the organization (non owner/admin) see steps 1 to 3 but only their own profile and preferences are saved. The checklist is read-only here and actionable on the dashboard.
10. **Dashboard** `/dashboard`: the existing operations command center, plus counts (stores, active products, open orders, unread notifications, open conversations), quick actions (New product, Receive stock, Create order, Create API key, Get help), the Get started checklist, plan usage meters and recent account activity.
11. **Sections**: Overview, Catalog, Inventory, Orders, Payments and Refunds, Fulfillment, Staff and RBAC, Audit Trail (all existing), plus Analytics, Notifications, Messages, Profile (details, sign-in methods, activity history).
12. **Account**: Settings (name, language, time zone, theme, notification choices, organization name/region/environment, organization switcher, stores, role permissions), Billing (plan, upgrade/downgrade, cancel or resume at period end, cards, invoices; **simulated**), Security (authenticator + recovery codes, emailed codes, change password, sessions with revoke, API keys), Help and Support (searchable articles, request form that opens a Messages thread).
13. **Lifecycle**: Logout revokes the server-side session and returns to `/login`. Deactivation (password) signs out everywhere, stops API keys, keeps data. Deletion (password) removes the user and every organization where they are the only member (catalog, inventory, orders, audit trail, keys). An owner who is the only owner of an organization that still has other staff must hand ownership over first (409 `OWNER_HAS_STAFF`).

## Rules
| Rule | Where it is enforced |
|---|---|
| Logged-out user on a protected page goes to login, then back | `src/middleware.ts` (cookie test, `?next=`) and `src/app/dashboard/layout.tsx` / `(onboarding)/layout.tsx` (real session check) |
| Unfinished onboarding redirects every page to `/onboarding` | `src/app/dashboard/layout.tsx` |
| Logged-in user on login/signup/recovery goes on | `src/app/(auth)/layout.tsx` (dashboard, or onboarding when unfinished) |
| Unknown addresses go to dashboard (in) or login (out) | `src/app/[...rest]/page.tsx`; unknown `/api/*` stays a 404 |
| API keys and emailed codes need a verified email | `requireVerifiedEmail` in `server/identity/identity-service.ts` (key creation, enabling and sending codes); key requests also re-check at use |
| Destructive actions need the password | deactivate, delete, turn off 2FA, regenerate recovery codes, turn off emailed codes, change password (`confirmIdentity` in the identity service) |

## Data model (migration `0001_account_flow`, additive)
New columns on `users` (verification, onboarding step, status, profile and preferences, TOTP, emailed codes), `organizations` (plan, region, environment) and `sessions` (user agent, ip, last seen, revoked). New tables `auth_tokens`, `recovery_codes`, `api_keys`, `oauth_identities`, `subscriptions`, `payment_cards`, `invoices`, `notifications`, `support_threads`, `support_messages`, `activity_events`, `dev_emails`. The migration backfills existing users as email-verified and onboarded and puts existing organizations on the top simulated plan (Scale) with a subscription row, so existing tenants keep unlimited products and orders. `scripts/seed.ts` does the same for the demo tenants and users.

Session cookies issued before this change carry no server-side session id and stop working: everyone logs in once after upgrading.

## Security notes
- Passwords: bcrypt cost 12. Verification, reset and code tokens, recovery codes and API keys are stored only as peppered SHA-256 hashes (pepper = `JWT_SECRET`); the authenticator secret is AES-256-GCM encrypted. Authenticator codes are RFC 6238 (own implementation, checked against the RFC vectors) and a time step cannot be replayed within a process.
- Sessions are server-side rows referenced by the signed cookie (HttpOnly, SameSite=Lax, Secure in production), so they can be listed and revoked. Deactivation, password reset and password change revoke them. The role is re-read from the membership on every request.
- CSRF: SameSite=Lax plus an Origin check on state-changing `/api` calls (middleware); Bearer-key calls carry no cookie and are exempt.
- API keys (`sk_...`, `Authorization: Bearer`) belong to one organization and act as their creator there. They work on the data endpoints (`withAuth`) and are refused on account, security and billing endpoints (`withSession`). They stop when revoked, when the owner is deactivated, loses the membership or has no verified email.
- Rate limits (login by IP and email, signup, forgot, reset, 2FA, resend, support, identity confirmation) are in process memory. That fits one instance; use a shared store (Redis) before running several instances or serverless.
- Login and forgot-password do not reveal whether an email exists. Signup does say an email is taken (needed for a usable form).
- Mail: no provider is configured, so mail is logged and kept in `dev_emails` outside production (or with `MAIL_DEV_OUTBOX=1`); read it at `/dev/mail`. Nothing is sent.
- Billing is simulated: card numbers are checked (Luhn) and discarded; only brand, last four and expiry are stored.
- Staff invitations no longer create accounts with the shared password `TempPassword123!`: an invited new user gets a random password and an emailed set-password link (an explicit `temporaryPassword` is still honoured).
- Permission failures on routes now answer 403 (they used to surface as a 500).

## Plans and limits (per organization, usage only; every feature is on every plan)
| | Free | Growth ($29) | Scale ($79) |
|---|---|---|---|
| Active products | 25 | 500 | unlimited |
| Orders per month | 50 | 1,000 | unlimited |
| Staff seats | 3 | 10 | 50 |
| API keys | 1 | 5 | 25 |
Limits are enforced when creating products, orders, staff members and keys. Downgrades are refused while products, seats or keys exceed the lower plan. Billing changes need the `canManageStaff` permission (owner or admin); other roles can read.

## Deviations from the reference
- Top-level routes (`/dashboard`, ...) instead of `/app/`, as before.
- No in-app Explore, Products (add-ons), starter kits, deployments, request log or Files section (see mapping).
- Theme is saved to the account but the console is dark only.
- Onboarding step 4 shows the checklist read-only; it is actionable on the dashboard.
- No authenticator QR image: the setup key and an `otpauth://` link are shown.
- Account activity history lives on Profile; the organization audit trail (existing) stays separate.
- No browser (Playwright) tests: the repo has none. The flow and rules are covered by `tests/integration/account-flow.test.ts` and `tests/integration/route-rules.test.ts` (route handlers and server layouts against a real database), `tests/e2e/account-journey.test.ts` (first-session journey through an API key) and `tests/unit/account-rules.test.ts` (middleware, limits, crypto, TOTP).
- `next lint` is not configured in this repo (no ESLint config), so lint was not run.
- Seeded demo users have no authenticator or emailed code set up; the demo persona buttons on the login page still work.
- The Drizzle snapshot `0001_snapshot.json` was generated by `drizzle-kit generate`; the backfill statements at the end of `0001_account_flow.sql` were added by hand.

## Running the tests
`npm test` runs unit, integration, security, concurrency and e2e tests. They need a local PostgreSQL: create a scratch database, apply the migrations, seed, then point the tests at it.

```bash
createdb stockroom_scratch
export DB=postgres://$USER@localhost:5432/stockroom_scratch
DATABASE_URL=$DB npx tsx scripts/migrate.ts
DATABASE_URL=$DB npx tsx scripts/seed.ts
DATABASE_URL=$DB DATABASE_URL_TEST=$DB npm test
```
The account-flow suites refuse to run unless the database host is local. They create their own users and organizations (`*@stockroom.test`) and remove them afterwards.
