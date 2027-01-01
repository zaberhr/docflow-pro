# Smart PDF Editor & Smart Text Converter

## Status
Phase 1: registration, login, logout, password reset, profile, database schema and RLS.
Not built yet: admin/user panels, PDF editor, OCR, export, smart tools, dark mode toggle (the theme follows the device).
The build passes. Auth flows and SQL policies have **not** been tested against a live Supabase project.

## Setup
1. Create a Supabase project.
2. Run `supabase/migrations/0001_foundation.sql` in the SQL Editor (or `supabase db push`).
3. Authentication settings: keep email confirmation on, set the minimum password length to 8, set Site URL to your app URL, and add `http://localhost:5173/**` to Redirect URLs.
4. `cp .env.example .env` and fill in the project URL and anon (public) key. Never use the service role key.
5. `npm install && npm run dev`
6. Register, verify your email, then make yourself admin in the SQL Editor:
   `update public.profiles set role = 'admin' where email = 'you@example.com';`

## Security checks to run with two accounts
- A user cannot change their own `role` or `account_status`.
- A user sees no documents or files without a permission row.
- Revoking a permission or deactivating an account blocks new reads.

## GitHub
`git remote add origin <repo-url> && git push -u origin main`

## Deploying
Run `npm run build`, serve `dist/`, and rewrite all paths to `index.html`.

## Known limits of the full brief
- Anyone allowed to view a PDF in the browser can also save a copy of it.
- True in-place text editing often fails with subset fonts, so many edits will need the overlay method.
- An overlay hides old text but does not remove it from the file. It is not redaction.
- Exact fonts and complex backgrounds cannot always be reproduced.
