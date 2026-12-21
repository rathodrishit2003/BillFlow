import { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp, Lightbulb, CheckCircle2 } from 'lucide-react';
import './ModuleGuide.css';

export type GuideModuleId =
  | 'dashboard'
  | 'create'
  | 'invoices'
  | 'customers'
  | 'products'
  | 'webhooks'
  | 'campaigns'
  | 'pdf_templates'
  | 'profile'
  | 'sessions'
  | 'chats';

interface GuideContent {
  title: string;
  summary: string;
  steps: Array<{ title: string; detail: string }>;
  features: string[];
  tip: string;
}

const MODULE_GUIDES: Record<GuideModuleId, { en: GuideContent; hinglish: GuideContent }> = {
  dashboard: {
    en: {
      title: 'Dashboard Overview',
      summary: 'Your daily command center showing WhatsApp connection status, paid vs pending billing totals, and quick setup progress.',
      steps: [
        { title: 'Complete the 5-Step Setup', detail: 'Follow the Getting Started checklist below to connect WhatsApp and set your shop branding.' },
        { title: 'Monitor Revenue & Proofs', detail: 'Check Paid Revenue, Pending Payments, and any customer payment screenshots waiting for review.' },
        { title: 'Jump Anywhere in 1 Click', detail: 'Use the Quick Actions cards to create a Final Bill, send a Campaign, or open WhatsApp Connect.' },
      ],
      features: ['Live WhatsApp session status', 'Paid & Pending revenue summary', 'Pending payment screenshot alerts', '5-Step onboarding checklist'],
      tip: 'Once WhatsApp is Connected (green), your invoices, AI Bot replies, and campaigns work automatically.',
    },
    hinglish: {
      title: 'Dashboard Kaise Use Karein',
      summary: 'Yahan aapko ek hi jagah WhatsApp status, Paid aur Pending paise ka hisaab, aur setup checklist dikhti hai.',
      steps: [
        { title: '5-Step Setup Poora Karein', detail: 'Niche diye 5-Step checklist se apni shop profile, WhatsApp QR, aur products set karein.' },
        { title: 'Payments & Screenshots Check Karein', detail: 'Aaj kitne paise aaye (Paid) aur kitne baki hain (Pending) turant dekhein.' },
        { title: '1-Click Quick Actions', detail: 'Yahan se seedha naya Bill banane ya WhatsApp Connect kholne ja sakte hain.' },
      ],
      features: ['Live WhatsApp status', 'Paid & Pending hisaab', 'Payment screenshot alert', '5-Step setup guide'],
      tip: 'Jab WhatsApp green (Connected) ho jaye, tab bill bhejna aur AI Bot sab automatic chalne lagega.',
    },
  },
  create: {
    en: {
      title: 'Create Final Bill or Estimate / Quote',
      summary: 'Generate a Final Bill (for purchased items) or an Estimate/Quote (for price inquiries) and send the PDF directly on WhatsApp.',
      steps: [
        { title: 'Choose Final Bill or Estimate / Quote', detail: 'Select Final Bill when the customer has bought items, or Estimate / Quote to share a price estimate first.' },
        { title: 'Select or Type Customer', detail: 'Pick a saved customer or enter a new Name & WhatsApp Number (with country code like 91). Saved automatically.' },
        { title: 'Add Items, Tax & Send', detail: 'Pick items from the Quick Catalog / Pump Selector, set Discount/GST, and click Create & Send on WhatsApp.' },
      ],
      features: ['Final Bill vs Estimate/Quote toggle', 'WhatsApp number registration check before sending', 'Pump variant picker (Only Pump / Pump Set / + S.S. Impeller)', 'Auto-save new customers'],
      tip: 'When you send an Estimate / Quote, if the customer replies YES on WhatsApp, it automatically converts into a Final Bill!',
    },
    hinglish: {
      title: 'Final Bill ya Estimate / Quote Kaise Banayein',
      summary: 'Customer ke khareede hue samaan ka Final Bill ya rate batane ke liye Estimate / Quote banakar seedha WhatsApp par PDF bhejein.',
      steps: [
        { title: 'Final Bill ya Estimate Chunein', detail: 'Agar customer ne samaan khareed liya hai to "Final Bill" chunein; sirf rate/quotation dena ho to "Estimate / Quote" chunein.' },
        { title: 'Customer Select Ya Add Karein', detail: 'Saved customer chunein ya naya Name aur WhatsApp Number (91 ke saath) likhein — woh automatic save ho jayega.' },
        { title: 'Items, GST Daalein aur Send Karein', detail: 'Upar Catalog se item/pump select karein, Discount/GST lagayein aur "Create & Send on WhatsApp" dabayein.' },
      ],
      features: ['Final Bill vs Estimate toggle', 'Submit par WhatsApp number verify', 'Only Pump / Pump Set / S.S. Impeller selector', 'Naya customer auto-save'],
      tip: 'Estimate bhejne ke baad agar customer WhatsApp par YES reply kare, to woh apne aap Final Bill me convert ho jata hai!',
    },
  },
  invoices: {
    en: {
      title: 'Invoices, Bills & Payment Tracking',
      summary: 'Track every sent Final Bill and Estimate, see WhatsApp Delivered/Seen blue ticks, and verify customer UPI payment screenshots.',
      steps: [
        { title: 'Filter & Search Bills', detail: 'Use the filter pills (All, Invoices, Quotations, Paid, Pending Proof) or search by customer/bill number.' },
        { title: 'Check WhatsApp Ticks', detail: 'See live status: Sent ✓, Delivered ✓✓, and Seen 👁️ with exact read time.' },
        { title: 'Approve Payment Screenshots', detail: 'When a customer sends a payment screenshot on WhatsApp, click Review & Approve to stamp the PDF as PAID and send the receipt.' },
      ],
      features: ['Live Sent / Delivered / Seen tracking', '1-click Approve Payment & PAID PDF stamp', 'Convert Quotation to Final Bill', 'Download or Resend PDF anytime'],
      tip: 'Customers can reply BILL on your WhatsApp anytime to receive their latest pending bill PDF automatically.',
    },
    hinglish: {
      title: 'Bills, Quotations & Payment Tracking',
      summary: 'Bheje gaye sabhi Bills aur Estimates ka status dekhein — customer ne WhatsApp par bill dekha ya nahi aur payment screenshot approve karein.',
      steps: [
        { title: 'Filter & Search Karein', detail: 'Upar pills (All, Paid, Pending Proof) se turant unpaid ya screenshot wale bills dekhein.' },
        { title: 'WhatsApp Blue Tick Dekhein', detail: 'Har bill par live status dikhega: Sent ✓, Delivered ✓✓, ya Seen 👁️ (time ke saath).' },
        { title: 'Payment Screenshot Approve Karein', detail: 'Customer payment screenshot bheje to "Review & Approve" dabayein — PDF par green PAID stamp lagkar receipt chali jayegi.' },
      ],
      features: ['Live Sent / Delivered / Seen status', 'Screenshot verify karke PAID stamp PDF', 'Estimate ko 1-click me Final Bill banayein', 'PDF download aur Resend option'],
      tip: 'Customer aapke WhatsApp par sirf BILL likhkar bheje to bot use turant uska latest bill PDF bhej deta hai.',
    },
  },
  customers: {
    en: {
      title: 'Customer Directory',
      summary: 'Store all your customers, patients, or dealers with City & Tags so you can bill them in 1 click or target them in Campaigns.',
      steps: [
        { title: 'Add Customer Details', detail: 'Enter Name, WhatsApp Number (with country code like 91), City, and Tags (e.g. Patient, VIP, Dealer).' },
        { title: 'Launch a Bill in 1 Click', detail: 'Click "Create Bill" next to any customer to jump straight to Create Bill with their details pre-filled.' },
        { title: 'Organize by City for Ads', detail: 'Adding City lets you filter hundreds of customers in Campaigns & Ads (e.g. all Ahmedabad patients).' },
      ],
      features: ['1-click Create Bill per customer', 'City & Tags for Campaign targeting', 'Optional GSTIN & billing address', 'Auto-added when creating new bills'],
      tip: 'Always save WhatsApp numbers with country code (e.g., 919876543210 for India) so delivery & bot matching work smoothly.',
    },
    hinglish: {
      title: 'Customers Directory Kaise Use Karein',
      summary: 'Apne sabhi customers, patients ya dealers ka record City aur Tags ke saath save karein taaki 1 click me bill ya campaign bhej sakein.',
      steps: [
        { title: 'Customer Add Karein', detail: 'Right form me Name, WhatsApp Number (91 ke saath), City (jaise Ahmedabad), aur Tags (jaise Patient, VIP) daalein.' },
        { title: '1 Click Me Bill Banayein', detail: 'Kisi bhi customer ke saamne "Create Bill" dabakar turant uska bill bana sakte hain.' },
        { title: 'Campaigns Ke Liye City Use Karein', detail: 'City save karne se Campaigns & Ads me aap ek particular city ke sabhi logon ko ek saath message bhej sakte hain.' },
      ],
      features: ['1-click Create Bill button', 'City & Tags filter support', 'GSTIN & Address storage', 'Bill banate waqt auto-save'],
      tip: 'Phone number hamesha country code ke saath (jaise 919876543210) save karein.',
    },
  },
  products: {
    en: {
      title: 'Products & Price Catalog',
      summary: 'Maintain your product prices, pump specs, and rates — used both inside Create Bill and by your WhatsApp AI Bot when customers ask for prices.',
      steps: [
        { title: 'Add Products or Import Catalog', detail: 'Add items on the right form, or click "Import 232 Submersible Pumps" to load the full pump price list in 1 click.' },
        { title: 'Search & Filter', detail: 'Search by model, HP, stage, or SKU, and filter by category.' },
        { title: 'Use in Bills & AI Bot', detail: 'All saved products appear in Create Bill dropdowns and in WhatsApp HELP / price replies.' },
      ],
      features: ['1-click 232 Submersible Pumps import', 'Only Pump, Pump Set & S.S. Impeller rates', 'Instant search & category filter', 'Powers WhatsApp AI Bot price answers'],
      tip: 'Keep your product names and rates updated here — your WhatsApp AI Bot automatically quotes these exact rates to customers!',
    },
    hinglish: {
      title: 'Products & Rate List Kaise Manage Karein',
      summary: 'Apne sabhi products aur unke rates yahan rakhein — yahi rates Bill banate waqt aur WhatsApp AI Bot ke replies me use hote hain.',
      steps: [
        { title: 'Product Add Ya Import Karein', detail: 'Right form se naya product add karein, ya 1 click me "Import 232 Submersible Pumps" catalog load karein.' },
        { title: 'Search & Category Filter', detail: 'Model name, HP, ya category se kisi bhi product ka rate turant dhoondhein.' },
        { title: 'Bill & AI Bot Me Automatic Use', detail: 'Yahan save kiye gaye rates Create Bill aur WhatsApp HELP / rate inquiry me apne aap dikhte hain.' },
      ],
      features: ['232 Pump Catalog 1-click import', 'Only Pump / Pump Set / S.S. Impeller rates', 'Fast search & category filter', 'AI Bot automatic price list'],
      tip: 'Agar customer WhatsApp par kisi model ka rate puchega, to AI Bot yahi catalog dekhkar sahi rate batayega.',
    },
  },
  webhooks: {
    en: {
      title: 'AI Bot, Custom Keywords & Webhooks',
      summary: 'Automate WhatsApp customer replies 24/7 — respond to BILL/HELP, add your own custom shop keywords, or connect Gemini/OpenAI.',
      steps: [
        { title: 'Enable Auto-Reply Bot', detail: 'Turn on the WhatsApp Bot so customers get automatic replies for BILL, HELP, YES (quote confirm), and payment screenshots.' },
        { title: 'Add Custom Shop Keywords', detail: 'Create your own trigger words (e.g. ADDRESS, TIMING, OFFER, WARRANTY) with instant custom replies.' },
        { title: 'Test in Bot Simulator', detail: 'Use the built-in Bot Test box right on this page to test how your bot replies before customers message you.' },
      ],
      features: ['Built-in + Gemini / OpenAI AI Bot', 'Custom Keywords manager (exact / contains)', 'Meta Cloud API & QR-Session support', 'Incoming & Outgoing Webhooks + Activity Logs'],
      tip: 'Add keywords like TIMING, LOCATION, or CATALOG so customers get instant answers even when you are busy.',
    },
    hinglish: {
      title: 'AI Bot, Custom Keywords & Webhooks Guide',
      summary: 'Apna 24/7 WhatsApp Assistant set karein — customer ke BILL, HELP, ya aapke banaye custom words par automatic reply jayega.',
      steps: [
        { title: 'Auto-Reply Bot ON Karein', detail: 'Bot ON hone par BILL (latest bill), HELP (rate list), YES (quote confirm), aur payment screenshot apne aap handle hote hain.' },
        { title: 'Apne Custom Keywords Banayein', detail: 'Jaise TIMING, ADDRESS, OFFER, ya WARRANTY keyword add karke apna fixed reply set karein.' },
        { title: 'Bot Tester Se Check Karein', detail: 'Niche diye Test box me message likhkar turant check karein ki aapka bot kya reply dega.' },
      ],
      features: ['Built-in + Gemini / OpenAI support', 'Custom Keywords (exact / contains)', 'Meta Cloud API + QR-Session', 'Incoming / Outgoing Webhooks'],
      tip: 'Shop ka address, timing, ya UPI details Custom Keyword me daal dein taaki aapko baar-baar type na karna pade.',
    },
  },
  campaigns: {
    en: {
      title: 'WhatsApp Campaigns & Personalized Ads',
      summary: 'Send personalized visit alerts, festival offers, or flyers with images/PDFs to hundreds of customers filtered by City — with anti-ban safety delays.',
      steps: [
        { title: 'Select Audience by City or CSV', detail: 'Filter saved customers by City (e.g. Ahmedabad), click Select All, or paste bulk numbers (Name, Phone, City).' },
        { title: 'Write Personalized Message & Attach Flyer', detail: 'Use {{name}}, {{city}}, and {{business}} chips so every person gets a personal message, and optionally upload an image or PDF.' },
        { title: 'Launch with Safe Delay', detail: 'Keep the 5–10s anti-ban delay and click Launch Campaign. Track live Sent/Failed progress and Pause/Stop anytime.' },
      ],
      features: ['City & Tag audience filtering', 'Bulk CSV / line-by-line paste (300+ contacts)', 'Personalized {{name}} / {{city}} variables + Flyer upload', 'Anti-ban random delay + Pause / Resume / Delivery Report'],
      tip: 'Example for Doctors: Filter City = "Ahmedabad", write "Namaste {{name}} ji, visiting {{city}} on Sunday...", attach clinic flyer, and send safely!',
    },
    hinglish: {
      title: 'Campaigns & Personalized Ads Kaise Bhejein',
      summary: 'Ek saath 300+ customers ya patients ko unke naam aur city ke saath personal WhatsApp message aur flyer image bhejein — bina number ban hue.',
      steps: [
        { title: 'City Filter Ya Bulk Numbers Chunein', detail: 'Upar City (jaise Ahmedabad) select karke "Select All" dabayein, ya niche box me Name, Phone, City paste karein.' },
        { title: 'Personal Message & Flyer Lagayein', detail: '+ Name aur + City button dabakar message likhein (har user ko uska naam jayega) aur chahein to banner image/PDF attach karein.' },
        { title: 'Safe Delay Ke Saath Launch Karein', detail: '5–10 second ka anti-ban delay rakhkar "Launch Campaign" dabayein. Niche live progress aur Pause/Stop button milega.' },
      ],
      features: ['City & Tag filter', '300+ contacts CSV paste', '{{name}} & {{city}} personal message + Image/PDF', 'Anti-ban random delay & Delivery Report'],
      tip: 'Doctor ya business visit ke liye: City = Ahmedabad filter karein, clinic banner lagayein, aur Launch kar dein!',
    },
  },
  pdf_templates: {
    en: {
      title: 'PDF Templates & Brand Studio',
      summary: 'Choose how your Invoice & Quotation PDFs look — pick a template, match your brand color, and add a scan-and-pay UPI QR code.',
      steps: [
        { title: 'Pick a PDF Template', detail: 'Choose from Classic GST, Modern Minimal, Compact Mobile Receipt, or Technical Spec & Quote.' },
        { title: 'Select Brand Color & UPI QR', detail: 'Pick one of the 6 preset colors (or custom hex), enter your UPI ID for auto QR codes, and add Bank Details.' },
        { title: 'Preview & Save', detail: 'Check the Live Preview on the right (or click Open Real Sample PDF) and click Save PDF Design.' },
      ],
      features: ['4 professional PDF layouts', '6 preset brand colors + custom picker', 'Dynamic amount-filled UPI Payment QR code', 'Live interactive preview & sample PDF download'],
      tip: 'Use "Compact Mobile Receipt" if most of your customers open bills on their phone inside WhatsApp.',
    },
    hinglish: {
      title: 'PDF Templates & UPI QR Kaise Set Karein',
      summary: 'Apne bill PDF ka design, brand color, Bank Details, aur scan-to-pay UPI QR code yahan se customize karein.',
      steps: [
        { title: 'Template Design Chunein', detail: 'Classic GST, Modern Minimal, Compact Mobile Receipt, ya Technical Quote me se apna pasandida layout select karein.' },
        { title: 'Brand Color & UPI ID Daalein', detail: 'Shop ke logo se match karta color chunein aur apna UPI ID daalein taaki har unpaid bill par QR code print ho.' },
        { title: 'Live Preview Dekhkar Save Karein', detail: 'Right side me live preview dekhein (ya "Open Real Sample PDF" dabayein) aur "Save PDF Design" click karein.' },
      ],
      features: ['4 alag PDF layouts', '6 brand colors + custom picker', 'Auto UPI Payment QR code', 'Live Preview + Sample PDF download'],
      tip: 'Agar customers mobile WhatsApp par bill dekhte hain to "Compact Mobile Receipt" sabse clear dikhta hai.',
    },
  },
  profile: {
    en: {
      title: 'Business Profile & Branding',
      summary: 'Set your shop name, logo, GSTIN, currency, invoice numbering prefix, and default terms printed on every bill.',
      steps: [
        { title: 'Upload Logo & Shop Info', detail: 'Add your Business Name, Address, Phone, Email, and GSTIN.' },
        { title: 'Set Currency & Prefix', detail: 'Confirm currency symbol (e.g. ₹ or Rs.) and invoice prefix (e.g. INV- or BILL-).' },
        { title: 'Save Profile', detail: 'Click Save Business Profile — all future PDFs and bot replies will use these details.' },
      ],
      features: ['Shop logo upload', 'GSTIN & contact info', 'Custom invoice number prefix', 'Default payment terms & notes'],
      tip: 'Updating your Business Name here also updates the sender name in your WhatsApp AI Bot and Campaigns.',
    },
    hinglish: {
      title: 'Business Profile Kaise Set Karein',
      summary: 'Yahan apni shop ka naam, logo, phone, GSTIN, currency aur invoice prefix set karein — yahi sabhi PDF bills par print hota hai.',
      steps: [
        { title: 'Shop Name & Logo Upload Karein', detail: 'Apna Business Name, Address, Phone aur GSTIN bharein aur logo upload karein.' },
        { title: 'Currency & Prefix Set Karein', detail: 'Currency (₹ / Rs.) aur bill prefix (INV- / BILL-) check karein.' },
        { title: 'Save Profile Dabayein', detail: 'Save karte hi har naye PDF aur WhatsApp message me aapki updated shop details aayengi.' },
      ],
      features: ['Logo upload', 'GSTIN & address', 'Custom bill prefix', 'Default terms & conditions'],
      tip: 'Ek baar Business Profile save karne ke baad aapko baar-baar shop details likhne ki zarurat nahi padegi.',
    },
  },
  sessions: {
    en: {
      title: 'WhatsApp Connect (Private to Your Account)',
      summary: 'Link your own WhatsApp number by scanning a QR code — your session and chats stay 100% private to your account.',
      steps: [
        { title: 'Start Your Session', detail: 'Click Start (or Create Session if empty) to generate a fresh WhatsApp QR code.' },
        { title: 'Scan from Phone WhatsApp', detail: 'Open WhatsApp on your phone → Linked Devices → Link a Device → scan the QR code on screen.' },
        { title: 'Wait for Connected (Green)', detail: 'Once status turns READY / Connected, you can send bills, run campaigns, and use the AI Bot.' },
      ],
      features: ['100% private per-account WhatsApp session', 'Live QR code scan', 'Auto-reconnect on restart', 'Works alongside Meta Cloud API'],
      tip: 'Only your own account can view or use your connected WhatsApp — not even other users or Super Admin.',
    },
    hinglish: {
      title: 'WhatsApp Connect Kaise Karein',
      summary: 'Apne phone ka WhatsApp QR code scan karke yahan connect karein — aapka WhatsApp sirf aapke account tak private rehta hai.',
      steps: [
        { title: 'Session Start Karein', detail: 'Apne session par "Start" button dabayein — screen par QR code aa jayega.' },
        { title: 'Phone WhatsApp Se Scan Karein', detail: 'Phone me WhatsApp kholein → Linked Devices → Link a Device → screen ka QR code scan karein.' },
        { title: 'Connected (Green) Hone Dein', detail: 'Status READY / Connected dikhte hi aap Bills, AI Bot, aur Campaigns turant chala sakte hain.' },
      ],
      features: ['Sirf aapke account ke liye private WhatsApp', 'Fast QR code scan', 'Auto-reconnect support', '24/7 bot & billing ready'],
      tip: 'Aapka WhatsApp aur chats poori tarah private hain — koi aur user ya Super Admin ise nahi dekh sakta.',
    },
  },
  chats: {
    en: {
      title: 'Customer Chats',
      summary: 'View and reply to your WhatsApp customer conversations directly from the dashboard.',
      steps: [
        { title: 'Select Connected Session', detail: 'Choose your connected WhatsApp session at the top.' },
        { title: 'Pick a Customer Chat', detail: 'Search or click any conversation on the left to read incoming messages and payment proofs.' },
        { title: 'Reply Directly', detail: 'Type your message or attach files right from your browser.' },
      ],
      features: ['Live incoming & outgoing messages', 'Media & document viewing', 'Chat search', 'Private to your connected session'],
      tip: 'Need to send an official bill instead? Use Create Bill / Quote so PDF, GST, and tracking are saved automatically.',
    },
    hinglish: {
      title: 'Customer Chats Kaise Use Karein',
      summary: 'Apne WhatsApp par aane wale customer messages yahin dashboard se dekhein aur reply karein.',
      steps: [
        { title: 'Connected Session Chunein', detail: 'Upar apna connected WhatsApp session select karein.' },
        { title: 'Customer Chat Kholen', detail: 'Left list me kisi bhi customer par click karke uske messages ya photos dekhein.' },
        { title: 'Direct Reply Bhejein', detail: 'Niche message likhkar turant WhatsApp reply bhej sakte hain.' },
      ],
      features: ['Live WhatsApp inbox', 'Photo & document preview', 'Fast chat search', 'Sirf aapke account ke liye private'],
      tip: 'Official bill bhejne ke liye "Create Bill / Quote" use karein taaki PDF aur payment record bhi save rahe.',
    },
  },
};

export function ModuleGuide({ moduleId }: { moduleId: GuideModuleId }) {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<'hinglish' | 'en'>(() => {
    try {
      const saved = localStorage.getItem('billflow_guide_lang');
      return saved === 'en' ? 'en' : 'hinglish';
    } catch {
      return 'hinglish';
    }
  });

  const content = MODULE_GUIDES[moduleId][lang];

  const switchLang = (next: 'hinglish' | 'en') => {
    setLang(next);
    try {
      localStorage.setItem('billflow_guide_lang', next);
    } catch {
      // ignore storage failure
    }
  };

  return (
    <div className="module-guide-wrap">
      <div className="module-guide-bar">
        <button
          type="button"
          className={`module-guide-trigger ${open ? 'open' : ''}`}
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
        >
          <HelpCircle size={16} />
          <span>{lang === 'hinglish' ? 'Kaise Use Karein? (Guide)' : 'How to Use This Page?'}</span>
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        {open && (
          <div className="module-guide-lang" role="group" aria-label="Guide Language">
            <button
              type="button"
              className={lang === 'hinglish' ? 'active' : ''}
              onClick={() => switchLang('hinglish')}
            >
              Hinglish
            </button>
            <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => switchLang('en')}>
              English
            </button>
          </div>
        )}
      </div>

      {open && (
        <div className="module-guide-panel">
          <div className="module-guide-head">
            <h4>{content.title}</h4>
            <p>{content.summary}</p>
          </div>

          <div className="module-guide-steps">
            {content.steps.map((step, i) => (
              <div key={step.title} className="module-guide-step">
                <span className="guide-step-num">{i + 1}</span>
                <div>
                  <strong>{step.title}</strong>
                  <p>{step.detail}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="module-guide-bottom">
            <div className="module-guide-features">
              {content.features.map(f => (
                <span key={f} className="guide-feature-chip">
                  <CheckCircle2 size={12} /> {f}
                </span>
              ))}
            </div>
            <div className="module-guide-tip">
              <Lightbulb size={15} />
              <span>{content.tip}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
