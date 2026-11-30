# Phase 3: Pass generate + Pass Design

## A. Apps Script update (3 file)
1. Apps Script editor -> **+ -> Script** -> nam `Manage` -> `Manage.gs` er puro code paste.
2. `Api.gs` ar `Tests.gs` er puro code muche notun file-er code paste (replace).
3. Save. **Deploy -> Manage deployments -> pencil -> Version: New version -> Deploy** (URL ek-i thakbe).
4. `runPhase1Tests` Run -> log-e **ALL TESTS PASSED** dekhte hobe (ekhon 40+ ta check).

## B. Website
GitHub-e file-gulo already push kora ache. 1-2 minute pore page-e **Ctrl+Shift+R** diye refresh korun. Sidebar-e **Passes** ar **Pass Design** dekhben.

## C. Prothome Pass Design
1. **Event details**: event title, institution, date text, venue likhe **Save event details**.
2. **A6 Pass** ba **Wristband label** tab select kore:
   - Size / preset / Rotate (portrait <-> landscape)
   - Background image (apnar artwork) ba logo upload. Upload kora image **shudhu ei browser-e** thake. Jekono PC theke print korte chaile image-ta GitHub repo-r `assets/` folder-e rakhun ar "File in repo" select kore `assets/bg-a6.png` likhun.
   - Prottek item-er x/y, size, rong, bold, align; item-gulo **preview-te drag** kore sorano jay
   - QR size ar white border (warning dekhabe jodi choto hoy)
3. **Save design** chapun (server-e save hoy, shob admin PC-te ek design).

## D. Pass banano
**Passes -> Create passes**:
- **Single**: ekjon guest
- **Bulk list**: ek line-e ek guest: `Naam, Mobile, Category, Registration ID`
- **CSV file**: header row dorkar. Column: `guest_name` (ba `name`), `mobile` (ba `phone`), `email`, `category`, `batch`, `registration_id`
- 1500 porjonto ekbare. Shesh e summary dekhabe (koyta hoyeche, kon row bad gelo ar keno).

## E. Print / Download
- **Passes -> Print / Download**: template, batch, category dewa jay. Boro hole kayekta PDF file-e bhag hoy (browser "multiple download allow" chaite pare, Allow dien).
- PDF **A4**: A6 pass 4 ta kore (kete nite hobe), wristband label onek gulo kore, kate-r jonno halka border soho.
- Pass-er **Open** button: ekta pass-er preview, PNG, PDF, Print, naam edit, **New QR**, Block/Reactivate.
- **Print korar niyom:** PDF print-er shomoy **"Actual size / 100%"** select korun. "Fit to page" dile QR-er size bodle jay.
- Quality: 300 DPI (print-er jonno). File boro mone hole 200 DPI.

## F. Print-er age obosshoi
1. 5-10 ta pass print korun (je kagoj/label-e asol print korben).
2. Security-r phone diye shob scan kore dekhun (alo kom, kon-akushi, bend kora obosthay).
3. Pass thik-thak scan hole tarpor bulk print.

## Shotorkota
- **New QR** chaple purono printed QR sathe sathe bondho hoye jay.
- Pass-er QR token sheet-e nei; Admin dekhle server theke on-demand banay.
- Bengali naam browser-er font diye aanka hoy. Print korar PC-te Bengali font (Nirmala UI / Noto Sans Bengali) thakte hobe.

## G. Pass delete (event-er age test pass muche 0001 theke shuru)
- **Ekta pass:** Passes -> Open -> **Delete**.
- **Ekta batch:** Passes page-er niche **Danger zone -> Delete batch**.
- **Shob muche 0001 theke shuru:** Danger zone -> "Delete ALL passes and start again from 0001" (scan history shoho), `DELETE` likhe confirm.
- Numbering 0001 theke shuru hoy **shudhu** jokhon shob pass muchha hoy **ar** scan history-o muchha hoy. Nahole counter cholte thake (purono log-er sathe ID mishe jaoyar jhunki thake na).
- **Event status = LIVE** hole delete bondho. Event-er din Pass Design -> Event status theke LIVE korben. Tokhon pass bondho korte **Block** korun.
- Delete undo hoy na. Audit log-e record thake.
