# Al Shawamekh live weather

Live dashboard for NCM station **Al Shawamekh (#586)**. A robot opens the public NCM
stations page every 15 min, keeps the station's readings, and publishes a website on
GitHub Pages. Free. Works on phone, PC, anywhere. Shareable link.

```
NCM page ──(headless browser, every 15 min)──> collector ──> "data" branch (history)
                                                         └──> GitHub Pages site
```

## Setup (one time, ~10 min)

1. Sign in at github.com (free account is fine).
2. New repository → name `shawamekh-weather` → **Public** → Create.
3. **Add file → Upload files** → drag in everything from this folder, including the
   `.github` folder → Commit.
   - If `.github/workflows/update.yml` didn't upload: **Add file → Create new file**,
     name it `.github/workflows/update.yml`, paste its contents.
4. **Settings → Pages → Source: GitHub Actions.**
5. **Settings → Actions → General → Workflow permissions → Read and write** → Save.
6. **Actions** tab → enable workflows → **Update station data → Run workflow**.
7. After ~3 min: `https://<your-username>.github.io/shawamekh-weather/`

Check a run's log for `OK: … rows` (working) or `FAILED` (blocked).

## If it says FAILED (NCM blocks GitHub's US servers)

Run the same job on a PC in the UAE instead:

1. Install **Git for Windows** and **Node.js 20** on the PC.
2. Repo **Settings → Actions → Runners → New self-hosted runner → Windows** → run the
   commands it shows (choose "run as service" so it starts with Windows).
3. Repo **Settings → Secrets and variables → Actions → Variables → New**:
   `RUNNER_LABEL` = `self-hosted`.

The PC must be on for updates. Site stays online when it's off (shows last reading
+ "delayed" notice).

## Put it on your desktop / browser

| Where | How |
|---|---|
| Windows taskbar | Open site in Brave → menu → install as app → right-click the taskbar icon → Pin. Right-click again → **Compact widget** = small window. |
| Brave new tab | Settings → Appearance/New tab → set homepage to the site and new tab to show homepage *(Brave menu names: needs checking on your version)*. |
| Brave sidebar | Open `…/shawamekh-weather/?widget` → add current page to sidebar. |
| Phone | Open link → Share → **Add to Home Screen**. |

## Pages

- `/` full dashboard · `/?widget` compact card (for small windows / sidebars).

## Data notes

- Source: NCM public feed. Readings every 15 min, UTC in file, shown in UAE time.
- Wind km/h, pressure hPa, sunlight W/m², rain mm.
- Calculated here (not NCM): feels like (Steadman apparent temp), dew point (Magnus),
  comfort (dew-point bands), sky estimate (sunlight ÷ Haurwitz clear-sky), sun/moon.
- Rain per reading is summed per day. *Unverified* whether NCM's value is per 15 min
  or running total — check after the first rain.
- History: raw readings 35 days, daily high/low kept forever.
- GitHub may start scheduled runs a few minutes late; it can pause schedules on repos
  with no activity for 60 days (the bot's data pushes should count — *unverified*).
  If paused: Actions → enable.
- Check NCM's terms of use (ncm.gov.ae → Terms and Conditions) before sharing widely.

## Local test

```
npm install && npx playwright install chromium
npm test                     # merge logic tests
npm run collect              # writes data/data.json
npx serve .                  # open http://localhost:3000
```
