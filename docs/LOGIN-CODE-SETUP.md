# Login code (email verification) – set-up steps

The app asks for **email + password**, then a **6-digit code emailed to the owner**. A new phone or browser asks once; the login is then
remembered for 30 days. "Forgot password" sends the code alone, then asks for a new password (at least 10 characters, a letter and a number).
Settings has **Change password** and **Login code** (On/Off).

## Do these in order

1. **Push the app first** (so the new login screen is live). Nothing is locked yet: the code requirement is OFF until step 5.
2. **Email sender (Supabase → Authentication → Emails → SMTP Settings).** Supabase's built-in sender only allows a few emails an hour, so
   codes would not arrive reliably. Create a free account at Resend (or Brevo), verify a sender address, and paste its SMTP details there.
3. **Make the email show the code (Supabase → Authentication → Emails → Templates → "Magic Link").** The default template only has a link.
   Replace the body with something like:
   ```
   <h2>Munim login code</h2>
   <p>Your code is <b>{{ .Token }}</b></p>
   <p>It expires in an hour. Do not share it.</p>
   ```
   (Optionally set the code length / expiry under Authentication → Sign In / Providers → Email.)
4. **Run `supabase/migrations/0015_login_code.sql`** in the SQL editor. It is safe to run any time: it only adds the switch (OFF).
5. **Log in with a code once** (Settings → Log out → log in → enter the emailed code). Then **Settings → Login code → Turn on.**
   The button is disabled unless this session was opened with a code, so nobody can lock themselves out.
   From now on a password alone shows no data: any password-only session is logged out within 5 minutes.
6. **Password strength (Supabase → Authentication → Sign In / Providers → Email):** set the minimum password length to 10 (and the
   letters-and-digits requirement if offered). Change the current password in Settings → Change password.
7. **Sign-ups (same page: "Allow new users to sign up"):** switch OFF once your accounts exist, so nobody else can create a login.

## How it protects the data

- The database checks that the login session itself began with an emailed code (the session token lists how it was made, and when).
  This is enforced in the database policies, not only in the app screens, so a password typed straight into the API shows nothing.
- If the code is turned ON and a session is older than 30 days, or started with the password alone, it is logged out and asks for a code.
- The owner's email inbox is the key: anyone who can read the owner's email can also reset the password. Keep that inbox safe
  (turn on 2-step verification on the Gmail account).
