================================================================================
  BILLFLOW — SMART INVOICING & WHATSAPP AUTOMATION GATEWAY
  Setup Guide, Production Checklist & Security Reference
================================================================================

1. OVERVIEW
--------------------------------------------------------------------------------
BillFlow is a multi-tenant WhatsApp Billing, Quotation, Product Catalog, and
AI Customer Bot platform built on NestJS (Backend + REST API + WhatsApp Gateway)
and React/Vite (Dashboard UI).

Core Modules:
  - Create Bill / Quote (/create-bill) : Tax Invoices (INV-) & Quotations (QT-)
  - Invoices & Quotes (/invoices)      : Live Sent / Delivered / Seen tracking,
                                         Payment Proof review & PAID PDF stamp
  - Customers (/customers)             : Customer directory + 1-click Create Bill
  - Products & Catalog (/products)     : Manual items + 232 Submersible Pump
                                         catalog (Only Pump / Pump Set / S.S.)
  - AI Bot & Webhooks (/bot-settings)  : Built-in / Gemini / OpenAI WhatsApp Bot,
                                         Custom Keywords, Incoming/Outgoing
                                         Webhooks & Meta Cloud API settings
  - PDF Templates (/pdf-templates)     : 4 PDF layouts, Brand Accent Color,
                                         Dynamic UPI Payment QR, Bank Details &
                                         Live Interactive Preview
  - Business Profile (/business-profile): Shop name, logo, GSTIN, terms, prefix
  - WhatsApp Connect (/sessions)       : QR-scan Baileys session or Meta Cloud


2. SYSTEM PREREQUISITES
--------------------------------------------------------------------------------
  - Node.js >= 22.19 (verify with: node -v)
  - npm >= 10
  - SQLite (built-in default, zero setup) OR PostgreSQL (recommended for heavy
    production multi-tenant workloads)
  - Optional: Redis (only if QUEUE_ENABLED=true or CACHE_ENABLED=true)


3. FIRST-TIME INSTALLATION & BUILD
--------------------------------------------------------------------------------
Run from project root ("E:\whatsapp Project"):

  1) Install backend dependencies:
     npm install

  2) Install dashboard dependencies:
     npm run dashboard:install

  3) Build backend + dashboard production bundles:
     npm run build:all
     (Runs "nest build" -> dist/ and "cd dashboard && npm run build" -> dashboard/dist/)


4. ENVIRONMENT CONFIGURATION (.env)
--------------------------------------------------------------------------------
Key variables in ".env":

  PORT=2785
  NODE_ENV=development          (Set "production" when deploying behind HTTPS)
  SERVE_DASHBOARD=true          (Serves dashboard/dist on the same port 2785)
  BASE_URL=http://localhost:2785
  CORS_ORIGINS=http://localhost:2785,http://127.0.0.1:2785

  # Database (Local SQLite default)
  DATABASE_TYPE=sqlite
  DATABASE_NAME=./data/openwa.sqlite
  MAIN_DATABASE_NAME=./data/main.sqlite
  DATABASE_SYNCHRONIZE=true     (Set "false" in production & use migrations)

  # WhatsApp Engine
  ENGINE_TYPE=baileys           (Lightweight, recommended; or "whatsapp-web.js")
  AUTO_START_SESSIONS=true

  # Production Security (REQUIRED when NODE_ENV=production)
  # API_KEY_PEPPER=<generate-64-char-random-hex>
  # DASHBOARD_SESSION_COOKIE_SECURE=true  (ONLY when using HTTPS)


5. RUNNING THE APPLICATION
--------------------------------------------------------------------------------
A. Local / Windows Quick Start:
   Double-click "start.bat" OR run:
     npm run start:prod
   Open: http://localhost:2785

B. Same Wi-Fi / Office LAN Access (Windows):
   1) Find your host IPv4 address using: ipconfig
   2) Add your LAN URL to ".env":
        BASE_URL=http://<YOUR_LAN_IP>:2785
        CORS_ORIGINS=http://localhost:2785,http://<YOUR_LAN_IP>:2785
   3) Allow port 2785 in Windows Defender Firewall (Run PowerShell as Admin):
        netsh advfirewall firewall add rule name="BillFlow 2785" dir=in action=allow protocol=TCP localport=2785
   4) Open http://<YOUR_LAN_IP>:2785 on phones/laptops on the same Wi-Fi.

C. Development Mode (hot-reload API + Vite dev server):
     npm run dev
   API on :2785, Vite UI on :2886.


6. ADMIN LOGIN & MULTI-TENANT ACCOUNTS
--------------------------------------------------------------------------------
  - On first boot, an Admin API key is generated and saved in:
      data/.api-key
  - Sign in as Admin using that API key on the Login screen (Admin / API Key).
  - Normal business users can register their own account via "Create Account"
    (Business Name, Email, Password, WhatsApp No., GSTIN). Each account gets
    isolated Customers, Products, Invoices, Business Profile, AI Bot & PDFs
    scoped by "ownerApiKeyId".


7. WHATSAPP AUTOMATION & WEBHOOKS
--------------------------------------------------------------------------------
  - Built-in Bot Keywords:
      BILL / INVOICE / DUE  -> Latest unpaid invoice PDF + pending balance
      HELP / CATALOG / PRICE -> Shop product & rate list
      YES / CONFIRM / OK    -> Converts latest open Quotation to Tax Invoice
      Image Attachment      -> Attaches payment screenshot to open invoice
  - Incoming Order Webhook:
      POST /api/invoice/webhook/order
      Header: X-BillFlow-Secret: <your-incomingWebhookSecret>
  - Outgoing Webhooks:
      Signed with HMAC-SHA256 header: X-BillFlow-Signature: sha256=<hex>
      Protected against SSRF via withSafeFetch.


8. PRODUCTION SECURITY CHECKLIST
--------------------------------------------------------------------------------
  [ ] Set NODE_ENV=production and deploy behind an HTTPS reverse proxy (Nginx /
      Caddy / Cloudflare) so login cookies & API tokens are encrypted in transit.
  [ ] Set a strong random API_KEY_PEPPER in ".env" (minimum 32 chars).
  [ ] Set DATABASE_SYNCHRONIZE=false and run TypeORM migrations:
        npm run migration:run:prod
  [ ] Keep "data/.api-key" and ".env" private (never commit to Git).
  [ ] Rotate incomingWebhookSecret & outgoingWebhookSecret before production use.
  [ ] If using Meta Cloud API (POST /api/invoice/meta/webhook/:ownerKey), verify
      Meta App Secret / X-Hub-Signature-256 at your reverse proxy or gateway.
  [ ] Back up "data/openwa.sqlite", "data/main.sqlite", and "data/invoices/"
      daily.


9. RUNNING TESTS & SECURITY CHECKS
--------------------------------------------------------------------------------
  - Backend build:
      npm run build
  - BillFlow Security, LFI, Tenant Isolation & PDF Test Suite:
      npx jest src/modules/invoice/invoice.security.spec.ts
  - Dashboard TypeScript check & production build:
      cd dashboard && npm run typecheck && cd .. && npm run dashboard:build
  - Dependency vulnerability audit:
      npm audit --omit=dev
================================================================================
