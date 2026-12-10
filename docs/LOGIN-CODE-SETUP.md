# Login code set-up

Everyone gets an emailed 6-digit code: every login, every new phone, every new account. No switch.

1. Resend → make sure email sending works (Supabase → Auth → SMTP: host smtp.resend.com, port 465 or 587, user `resend`, password = the `re_…` key).
2. Supabase → Auth → Email Templates: "Magic Link" and "Confirm signup" must both show `{{ .Token }}`.
3. Supabase → Auth → Sign In / Providers → Email: "Confirm email" ON, minimum password length 10.
4. Run migrations 0015 and 0016 in the SQL editor.
5. Log in once with the code. From then on the database itself refuses data to any session that has not used a code in the last 30 days (a device logged in without a code is signed out within about 5 minutes).
6. When all accounts exist, turn "Allow new users to sign up" OFF.
