# Phase 5: Security Scanner

Link (phone-e): https://yeemjahan-maker.github.io/snka-pass/scan.html

## Setup (ekbar)
1. Admin panel -> **Security & Users** -> security account banan (Entry gate-er jonno ENTRY_SECURITY, Exit gate-er jonno EXIT_SECURITY).
2. Security-r phone-e Chrome-e scan.html kholen. Username, password ar **Device name** (jemon "Gate 1 Entry") diye login.
3. Prothom bar "Device sent for admin approval" dekhabe. Admin panel -> **Devices** -> oi device **Approve (ACTIVE)** korun.
4. Abar login. Camera permission **Allow**.
5. Chrome menu -> **Add to Home screen** korle app-er moto khulbe.

## Scan
- QR camera-r samne dhorun. Server-er uttor: **GREEN** = Approved, **YELLOW** = Already inside / Not inside / network shondeho, **RED** = Blocked / Invalid.
- "Checking..." cholar somoy notun scan bondho. Same QR 4 second-e duibar porle ignore.
- Network-e shomossa hole **NOT SURE** + Retry: ekoi request ID pathay, tai double entry hoy na.
- **Manual**: naam / pass ID / mobile / registration ID diye khuje Entry/Exit.
- **History**: ei device-er shesh 25 ta scan. **Switch camera**, **Torch** (jodi phone-e thake).
- Entry account-e shudhu ENTRY, Exit account-e shudhu EXIT. Admin login korle duitai.
- Admin force Entry/Exit: Passes -> pass Open (Override).

## Note
- QR decode: Chrome Android-er built-in decoder; na thakle jsQR (internet theke) load hoy. Tai prothom bar internet lagbe.
- Camera-r jonno HTTPS lage (GitHub Pages ok).
