# Grenenhout 16: setting up version 2

Version 2 swaps the open, anyone-with-the-link access for a proper sign-in
that only lets the two of you in. That needs a few clicks in the Firebase
console (https://console.firebase.google.com, project **grenenhout-16**).
It takes about ten minutes. Do it on a computer if you can; the console is
fiddly on a phone.

## 1. Turn on email and password sign-in

Authentication → **Sign-in method** → **Add new provider** → **Email/Password**
→ switch on the first toggle (Email/Password). Leave "Email link" off → **Save**.

## 2. Create your two accounts

Authentication → **Users** → **Add user**. Enter your email and a password,
then do the same for Arjen. (He can change his password later with
"Forgot password?" on the sign-in screen.)

Each user now has a **User UID** in the list (a long string of letters
and numbers). You need both in step 4.

## 3. Stop anyone else creating an account

Authentication → **Settings** → **User actions** → untick
**Enable create (sign-up)** → **Save**. Now only the two accounts you
made can ever exist.

## 4. Lock the database to those two accounts

Firestore Database → **Rules**. Replace everything with the contents of
`firestore.rules` in this repo, put your two User UIDs where it says
`PETER_UID_HERE` and `ARJEN_UID_HERE`, then click **Publish**.

From this moment the old version of the app stops working, so do step 5
straight after.

## 5. Put version 2 live

Merge the `home-hub-v2` branch into `main` (or ask Claude to). GitHub Pages
picks it up within a couple of minutes.

## 6. On both phones

Open the usual address, sign in, and type your first name. The app
remembers you after that. The existing home-screen icon keeps working.

The first phone to open version 2 sets everything up once: it turns your
old lists into the new shopping format, adds a Groceries list, and fills
in starter jobs, fixed costs (all at €0, marked as estimates) and house
manual headings. Your wishlist, photos and moving archive are kept.

## Optional tidy-up

Authentication → Sign-in method → **Anonymous** can be switched off once
version 2 is live; nothing uses it any more.

## Later: phone notifications

Reminders currently show on the Today screen. Push notifications need the
Firebase **Blaze** (pay-as-you-go) plan with a card on file, plus a small
scheduled function. At your usage it should cost nothing. Ask Claude when
you want to add it.

## Privacy note

This repository is public, so it contains no amounts, names or personal
details. Everything you type into the app lives in Firestore, which the
rules above close to everyone except the two of you.
