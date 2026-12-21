# Goal Tracker

A small personal goal tracker: up to 3 active goals, logged in under 30 seconds a day. It is one HTML page with no accounts, server or tracking. Your data stays in the browser on your device and is never part of this repository.

## Put it on GitHub Pages

1. On GitHub, create a new **public** repository called `goal-tracker` (free accounts need a public repository for Pages).
2. Choose **uploading an existing file**, drag in everything from this folder, and commit. `index.html` must be at the top level.
3. Go to **Settings > Pages**. Under **Source** choose **Deploy from a branch**, pick **main** and **/ (root)**, then **Save**.
4. After a minute or two the app is at `https://YOUR-USERNAME.github.io/goal-tracker/`.

**Keep personal data out of the repository.**
- Never upload a backup file. `.gitignore` blocks them for git, but not for uploads through the website.
- Commits made with git show your email address publicly. Turn on **Keep my email addresses private** in GitHub's email settings, and use the `noreply` address it gives you.

To update the app, upload the changed files. Your phone shows the new version the second time you open it.

## Add it to your phone's home screen

Do this **before** adding goals. On an iPhone the home-screen app and Safari keep separate data.

- **iPhone:** open the address in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the address in Chrome, tap the menu, then **Add to Home screen** or **Install app**.

Open it once from the new icon while online. After that it works offline.

## Back up

Your data exists only on this device. Clearing browser data or removing the app can delete it.

- **Back up:** Settings > **Export to JSON**, then save the file somewhere safe, such as iCloud Drive or Google Drive. On an iPhone, choose **Save to Files**. The app reminds you when the last export was over 14 days ago.
- **Restore or change phone:** Settings > **Import from JSON**, choose the file, check the summary, then **Replace my data**. Importing replaces everything; it does not merge. A file that fails its checks changes nothing.

## How it behaves

- On a Total or Level goal, the bar is your progress and the notch is where you should be today. Colour always means status, and the status is also in words.
- To archive or delete a goal, open it from Settings.
- One entry per goal per day. Saving again replaces that day's figure, so for a total enter the whole day's amount.
- Entries must fall between a goal's start and end dates. Extend the end date to keep logging.
- A habit's first and last weeks still need the full number of days, so habits are best started on a Monday. After the end date, the status shown is for the final week.
- A goal's type can't be changed after it is added.
- The trial counter ignores backfilled days. Deleting a goal does not remove days already counted.

## Tests

Needs [Node.js](https://nodejs.org) 22 or later. The app itself needs nothing installed.

```
node --test tests/core.test.js     # calculations, dates, validation, storage
node --test tests/app.test.js      # the real app in a browser, including offline
```

The browser tests are skipped unless Playwright is installed: `npm install --no-save playwright && npx playwright install chromium`.

## Files

`index.html` is the app; its first script block is the logic and storage module, the second is the screens. `sw.js` handles offline use, `manifest.webmanifest` and the icons make it installable. To add sync later, replace the object returned by `createStorage`.
