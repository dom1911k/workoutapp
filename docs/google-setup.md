# Connecting Rack to your Google Drive

Once, about 15 minutes, on a computer. Use the **Google account whose Drive you want** for every
step: only the account that creates this access can use it. It costs nothing; ignore
any offer of a free trial.

Google changes these pages now and then. If a button has another name, look for the closest one, or
send a screenshot (nothing on these pages is secret except the "client secret", which Rack doesn't
need: never send that).

## 1. Switch the website on (GitHub)

1. Open https://github.com/dom1911k/workoutapp/settings/pages
2. Under **Build and deployment → Source**, choose **GitHub Actions**, even if it already seems to be
   chosen. Then **reload the page**: it has to still say GitHub Actions.
3. Open https://github.com/dom1911k/workoutapp/actions/workflows/website.yml → **Run workflow** →
   **Run workflow**. After 2 minutes https://dom1911k.github.io/workoutapp/ shows "Rack" and "Almost
   there". If the run ends with a red cross ("Ensure GitHub Pages has been enabled"), the choice in
   step 2 wasn't kept. Then choose **Deploy from a branch** there, pick `claude/quirky-sagan-2911kf`, **Save**,
   switch the source to **GitHub Actions**, and run it again.
4. **Open that address on the work laptop now.** If it's blocked there, stop: the rest wouldn't help.

## 2. Create the access (Google)

1. Open https://console.cloud.google.com/auth/overview/personal. This is Google's "Personal mode",
   for apps only you use: no review, no warning screens.
2. If it asks for a project, let it create a new one. The suggested name is fine.
3. **Application type:** Web application.
4. **Authorized JavaScript origins:** add `https://dom1911k.github.io` (no slash at the end, nothing
   after it). If the page only asks for "redirect URIs", leave those empty and add the origin
   afterwards: https://console.cloud.google.com/auth/clients → click the client → **Authorized
   JavaScript origins**.
5. Leave the box about AI agents empty, agree to the terms, **Continue**.
6. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`. Ignore the client secret.

## 3. Add the phone app

1. Open https://console.cloud.google.com/auth/clients (the same project is chosen at the top) →
   **Create client**.
2. **Application type:** Android.
3. **Package name:** `io.github.dom1911k.rack`
4. **SHA-1 certificate fingerprint:**
   `9F:DD:F3:49:ED:57:36:0A:0C:0E:64:44:4A:8B:30:84:90:05:A6:A1`
   (this is how Google recognises the real Rack; it's public, not a password)
5. **Create.** You don't need anything from this one.

## 4. Switch on Google Drive for the project

Open https://console.cloud.google.com/apis/enableflow;apiid=drive.googleapis.com, choose the same
project, and click through to **Enable**.

## 5. Connect

1. Give Claude the **Client ID** from step 2. It goes into `src/lib/googleAccess.ts` (it isn't a
   secret, every visitor of the website can see it), and the website is published again.
2. **Phone:** Settings → Laptop → **Connect Google Drive**. Choose the account and allow it.
3. **Laptop:** open https://dom1911k.github.io/workoutapp/ → **Sign in with Google**.

New settings at Google can take from 5 minutes to a few hours to work.

## If something doesn't work

| It says | Do this |
|---|---|
| `origin_mismatch` | The address in step 2.4 isn't exactly `https://dom1911k.github.io`, or it's too new: wait. |
| "The Google Drive API isn't switched on" | Step 4, in the same project. |
| "Google doesn't know this app" on the phone | Step 3: compare the package name and the fingerprint. |
| "There's nothing from your phone in this Drive yet" | Connect the phone first, with the same account. |
| Google says you have no access | You're signed in with another account than the one from step 2. |

## Taking it back

Delete the project at https://console.cloud.google.com/iam-admin/settings, and the Rack folder in your
Drive. On the laptop first: Settings → Sync → **Remove my data from this laptop**.
