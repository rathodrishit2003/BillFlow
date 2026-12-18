# OpenWA Local Setup Guide

Aapka OpenWA project `whatsapp Project` folder me successfully setup aur build ho chuka hai.

---

## 🚀 How to Run (Start Kaise Karein)

Aap do tareeqon se ise start kar sakte hain:

### Option 1: Double Click (Simplest)
Folder me maujood **`start.bat`** file par double-click karein.

### Option 2: Terminal / PowerShell
Is folder me terminal open karein aur run karein:
```powershell
node dist/main.js
```
ya dev mode ke liye:
```powershell
npm run start:dev
```

---

## 🌐 Access URLs

Server start hone ke baad browser me open karein:
* **Web Dashboard UI:** [http://localhost:2785](http://localhost:2785)
* **API Documentation (Swagger):** [http://localhost:2785/api/docs](http://localhost:2785/api/docs)
* **Health Check Endpoint:** [http://localhost:2785/health](http://localhost:2785/health)

---

## 📱 WhatsApp Connect Karne Ka Tareeqa (Sessions)

1. Browser me **http://localhost:2785** open karein.
2. Dashboard me **Sessions** tab par jayein.
3. Ek naya session create karein (e.g. `session-1`).
4. **Start** button par click karein.
5. Screen par **QR Code** appear hoga.
6. Apne phone me WhatsApp open karein -> **Linked Devices** -> **Link a Device** -> QR Code scan karein.
7. Device successfully connect ho jayega!

---

## 👤 Email Login Aur User Data Separation

1. Pehle administrator apni existing API key se sign in karein. Login screen par **Administrator setup / API-key sign in** kholkar **Set up email login** se apna email/password login bana sakte hain.
2. Admin dashboard me **Accounts** page kholein, user ka naam aur email dein, aur uske liye ek ya zyada unassigned WhatsApp sessions select karein.
3. Account banne par temporary password sirf ek baar dikhaya jayega. Use user ke saath privately share karein; user ko pehle sign-in par apna naya password set karna hoga.
4. User login page par email/password se sign in karega. Us account ko sirf assigned sessions aur uske tenant ka invoice data milega.

Existing API-key sign-in administrator fallback ke roop me available rahega. API keys ko private rakhein aur production dashboard ko HTTPS par serve karein.

---

## ⚙️ Configuration (.env)

Aapki configurations `.env` file me hain:
* **`PORT=2785`**: Port jahan service run hoti hai.
* **`ENGINE_TYPE=baileys`**: Default lightweight engine (baileys) configured hai jo bina browser ke fast chalta hai. Agar aapko Chromium/Puppeteer based engine chahiye to ise `whatsapp-web.js` kar sakte hain.
* **`DATABASE_TYPE=sqlite`**: Data local `./data/` folder me store hota hai (koi external PostgreSQL zaroori nahi hai).
* **`STORAGE_TYPE=local`**: Media attachments `./data/media` me store hoti hain.
