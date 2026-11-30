# Phase 2: Admin Panel (GitHub Pages e deploy)

Eta ekta static website (HTML/CSS/JS). Backend ager Apps Script Web App-i.
Apnar Blogger site-e kono poriborton lagbe na.

## Step 1: config.js e URL boshan
`js/config.js` khule `PASTE_YOUR_WEB_APP_URL_HERE` er jaygay apnar Web App URL (jeta `/exec` diye shesh) boshan:

```js
const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec'
};
```

## Step 2: GitHub repo banan
1. github.com -> New repository. Nam: `snka-pass`. **Public** (free GitHub Pages-er jonno lagbe).
2. "uploading an existing file" e click kore **snka-pass folder-er bhitorer shob kichu** (index.html, css, js folder) upload korun. Folder-ta nije na, bhitorer jinis.
3. Commit changes.

## Step 3: GitHub Pages chalu korun
1. Repo -> Settings -> Pages.
2. Source: **Deploy from a branch**, Branch: **main**, Folder: **/ (root)** -> Save.
3. 1-2 minute pore link pabe: `https://APNAR-USERNAME.github.io/snka-pass/`

## Step 4: Test
1. Link-ta kholen, username `admin` + `initializeDatabase`-er log-er password diye login korun.
2. **My Account** theke password bodlan.
3. **Security & Users** theke ekta test security account banan (role: Entry Security).
4. **Categories** dekhun (7 ta default ache).

## Ja ja kaj kore
- Login / logout / session (tab bondho korle logout hoye jay)
- Overview (real count)
- Security & Users: account add, password reset, enable/disable, role (Entry / Exit / Supervisor / Admin)
- Devices: notun phone login try korle PENDING hishebe ashe. Review chepe gate + user dite hobe, status ACTIVE korle scan korte parbe. Disable button-e sathe sathe bondho.
- Categories: add, rong, ACTIVE/DISABLED
- My Account: password change

## Shotorkota
- Public GitHub repo-te **kono password ba secret nei**. Shudhu Web App URL ache, ja kono shomoy browser-e dekha jay. Asol security Apps Script-er login-e.
- Code bodlale: GitHub-e file replace korun, 1-2 minute pore cache refresh hole (Ctrl+Shift+R) notun version dekhabe.
- Apps Script-e kono code bodlale: Deploy -> Manage deployments -> pencil -> New version -> Deploy.
