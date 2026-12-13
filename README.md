# PanelVerse

A lightweight comics community website. Google sign-in gates the feed; reviews and upload details are stored in Supabase Postgres, and art/files are stored in Supabase Storage. Admin deletion is performed by a Supabase Edge Function with a password held only in server secrets.

## How the app engine works

- **Auth engine:** Supabase Auth sends members to Google to sign in. The website receives a session and uses it to authorize member actions.
- **Database engine:** Supabase Postgres saves reviews and upload details. Row Level Security lets signed-in members read community posts and create posts attributed to their own account.
- **File storage engine:** Supabase Storage keeps uploaded art and PDFs. Database records point to each stored file. The bucket is public-read so artwork links do not expire; uploads require sign-in and are placed in the owner's folder.
- **Admin moderation:** The admin password is stored as a Supabase Edge Function secret. The browser sends the password over HTTPS to check it, then sends it again for deletion. The privileged service key stays inside the Edge Function and is never shipped to the browser. The browser keeps the password in memory only until sign-out or page reload.

## Set up Supabase

1. Create a Supabase project at [supabase.com](https://supabase.com) and copy its **Project URL** and **anon/publishable key** from **Project Settings → API**.
2. Edit `config.js` and replace the two example values. The anon/publishable key is designed for browser use; never put the `service_role` key in this file.
3. In **SQL Editor**, run the complete `supabase/schema.sql` file. This creates the tables, security policies, and `panelverse-art` storage bucket.
4. In **Authentication → Providers → Google**, enable Google and add the Google OAuth client ID and client secret. In Google Cloud Console, configure the OAuth consent screen and create a **Web application** OAuth client. Add the Supabase callback URL shown on the Google provider page (usually `https://YOUR_PROJECT_ID.supabase.co/auth/v1/callback`) as an authorized redirect URI. Add `http://localhost:5173` and your deployed site origin to authorized JavaScript origins.
5. In **Authentication → URL Configuration**, set the local site URL to `http://localhost:5173` and add it to the redirect URL allow-list. When deployed, add the deployed HTTPS origin there too.
6. Install the Supabase CLI, log in, and link the project from this folder:

   ```sh
   supabase login
   supabase link --project-ref YOUR_PROJECT_ID
   ```

7. In **Edge Functions → Secrets**, add `ADMIN_PASSWORD` with a long, unique password. The Supabase runtime provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the function automatically. Then deploy the moderation function:

   ```sh
   supabase functions deploy admin-moderation
   ```

   Do not put `ADMIN_PASSWORD` or the service-role key in `config.js` or any browser file.

## Run locally

Install the app dependencies once, then start the local dev server:

```sh
npm install
npm run dev
```

Open the URL Vite prints (usually [http://localhost:5173](http://localhost:5173)). Google sign-in only works after the Supabase and Google setup above. For testing on a phone, use a real deployed HTTPS URL or a reachable computer IP (not `127.0.0.1`), and add that exact origin to Supabase's redirect allow-list and Google OAuth authorized JavaScript origins.

## Deploy

Build the website and deploy the generated `dist/` folder to any HTTPS static host (for example Netlify, Cloudflare Pages, or GitHub Pages):

```sh
npm run build
```

Set the deployed URL in **Supabase → Authentication → URL Configuration** and Google Cloud's authorized JavaScript origins. The `supabase/` directory is for SQL and Edge Function deployment; it does not need to be published as website files.

## Notes

- Signed-in users can create reviews and uploads; posts are available to all signed-in members across devices.
- Uploads are limited to 25 MB and the bucket currently accepts common image formats and PDF.
- Admin moderation requires a signed-in Google account plus the server-side admin password.
- If an upload record is saved but the file cleanup fails during a failed post, the site reports that explicitly; clean up the object from Supabase Storage if needed.
