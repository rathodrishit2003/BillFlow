import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  Users,
  Package,
  Settings,
  Plus,
  Trash2,
  Send,
  Eye,
  CheckCircle,
  AlertCircle,
  AlertTriangle,
  Clock,
  Search,
  UserPlus,
  X,
  Webhook,
  Bot,
  Image as ImageIcon,
  CheckCheck,
  RefreshCw,
  ArrowRightCircle,
  Copy,
  BadgeCheck,
  Palette,
  QrCode,
  Download,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ModuleGuide } from '../components/ModuleGuide';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useToastActions } from '../hooks/useToast';
import {
  invoiceApi,
  type BusinessProfile,
  type CustomBotKeywordRule,
  type Customer,
  type Product,
  type Invoice,
  type InvoiceActivityLog,
  type PdfTemplateId,
} from '../services/invoiceApi';
import './Invoice.css';

export type InvoiceSection = 'create' | 'invoices' | 'customers' | 'products' | 'webhooks' | 'pdf_templates' | 'profile';

const PDF_TEMPLATE_OPTIONS: Array<{
  id: PdfTemplateId;
  name: string;
  badge: string;
  desc: string;
}> = [
  {
    id: 'classic_gst',
    name: 'Classic GST Tax Invoice',
    badge: 'Recommended',
    desc: 'Bordered GST table, shop frame, Bank Details & Authorized Signatory box.',
  },
  {
    id: 'modern_minimal',
    name: 'Modern Minimal SaaS',
    badge: 'Clean',
    desc: 'Top brand accent bar, soft tinted table header & crisp modern spacing.',
  },
  {
    id: 'compact_receipt',
    name: 'Compact Mobile Receipt',
    badge: 'WhatsApp Fast',
    desc: 'Centered slip style optimized for mobile WhatsApp viewing without zooming.',
  },
  {
    id: 'technical_quote',
    name: 'Technical Spec & Quote',
    badge: 'Pumps / B2B',
    desc: 'Bold dark header, spec-ready table & WhatsApp YES confirmation callout.',
  },
];

const PDF_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Slate', hex: '#334155' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Royal Blue', hex: '#2563EB' },
];

const SECTION_META: Record<InvoiceSection, { docTitle: string; title: string; subtitle: string }> = {
  create: {
    docTitle: 'Create Bill / Quote',
    title: 'Create Bill or Quotation',
    subtitle: 'Select a customer, add items from your catalog, and send a branded PDF directly on WhatsApp.',
  },
  invoices: {
    docTitle: 'Invoices & Quotes',
    title: 'Invoices & Quotations',
    subtitle: 'Track live WhatsApp delivery, customer read receipts, payment screenshots, and PAID statuses.',
  },
  customers: {
    docTitle: 'Customers',
    title: 'Customer Directory',
    subtitle: 'Manage saved customers, phone numbers, and launch a new bill in one click.',
  },
  products: {
    docTitle: 'Products & Catalog',
    title: 'Products & Price Catalog',
    subtitle: 'Manage your products, pump models, rates, and categories used in invoices and the AI Bot.',
  },
  webhooks: {
    docTitle: 'AI Bot & Webhooks',
    title: 'AI Bot, Keywords & Webhooks',
    subtitle: 'Configure your WhatsApp AI sales assistant, custom reply keywords, and incoming/outgoing webhooks.',
  },
  pdf_templates: {
    docTitle: 'PDF Templates',
    title: 'PDF Templates & Brand Studio',
    subtitle: 'Customize your invoice PDF layout, brand accent color, UPI QR payment block, and live preview.',
  },
  profile: {
    docTitle: 'Business Profile',
    title: 'Business Profile & Branding',
    subtitle: 'Set your shop name, GSTIN, address, invoice prefix, and PDF appearance.',
  },
};

export function InvoicePage({ section }: { section?: InvoiceSection } = {}) {
  const navigate = useNavigate();
  const currentSection: InvoiceSection = section ?? 'create';
  const sectionMeta = SECTION_META[currentSection];
  useDocumentTitle(sectionMeta.docTitle);
  const toast = useToastActions();
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<InvoiceSection>(currentSection);

  useEffect(() => {
    if (section) {
      setActiveTab(section);
    }
  }, [section]);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<InvoiceActivityLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkingWhatsApp, setCheckingWhatsApp] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [unregisteredAlert, setUnregisteredAlert] = useState<{
    phone: string;
    reason?: string;
    message: string;
  } | null>(null);
  const [reviewProofInvoice, setReviewProofInvoice] = useState<Invoice | null>(null);

  // Form State: Create Invoice / Quotation
  const [documentType, setDocumentType] = useState<'invoice' | 'quotation'>('invoice');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [items, setItems] = useState<Array<{ name: string; quantity: number; rate: number }>>([
    { name: '', quantity: 1, rate: 0 },
  ]);
  const [taxRate, setTaxRate] = useState<number>(18);
  const [discount, setDiscount] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [sendWhatsApp, setSendWhatsApp] = useState(true);
  const [saveNewCustomer, setSaveNewCustomer] = useState(true);

  // Quick Add Customer Modal (inside Create Invoice)
  const [showQuickCustomerModal, setShowQuickCustomerModal] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [quickCustAddress, setQuickCustAddress] = useState('');
  const [quickCustTaxId, setQuickCustTaxId] = useState('');

  // Form State: Customer modal
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustCity, setNewCustCity] = useState('');
  const [newCustTags, setNewCustTags] = useState('');
  const [newCustTaxId, setNewCustTaxId] = useState('');

  // Form State: Product modal
  const [newProdName, setNewProdName] = useState('');
  const [newProdRate, setNewProdRate] = useState<number>(0);
  const [newProdUnit, setNewProdUnit] = useState('pcs');
  const [newProdCategory, setNewProdCategory] = useState('');
  const [newProdModel, setNewProdModel] = useState('');
  const [newProdHp, setNewProdHp] = useState('');
  const [newProdStage, setNewProdStage] = useState('');
  const [newProdOutlet, setNewProdOutlet] = useState('');
  const [newProdHeadRange, setNewProdHeadRange] = useState('');
  const [newProdOnlyPumpRate, setNewProdOnlyPumpRate] = useState<string>('');
  const [newProdPumpSetRate, setNewProdPumpSetRate] = useState<string>('');
  const [newProdSsExtra, setNewProdSsExtra] = useState<string>('');
  const [prodSearch, setProdSearch] = useState('');
  const [prodCategoryFilter, setProdCategoryFilter] = useState('all');

  // Smart Catalog / Pump Builder State
  const [pickerCategory, setPickerCategory] = useState('all');
  const [pickerProductId, setPickerProductId] = useState('');
  const [pickerVariant, setPickerVariant] = useState<'set' | 'pump'>('set');
  const [pickerSsImpeller, setPickerSsImpeller] = useState(false);

  // Form State: Profile & Webhooks
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profTaxId, setProfTaxId] = useState('');
  const [profCurrency, setProfCurrency] = useState('Rs. ');
  const [profPrefix, setProfPrefix] = useState('INV-');
  const [profTerms, setProfTerms] = useState('');
  const [profLogo, setProfLogo] = useState('');
  const [autoReplyBotEnabled, setAutoReplyBotEnabled] = useState(true);
  const [incomingWebhookSecret, setIncomingWebhookSecret] = useState('');
  const [outgoingWebhookUrl, setOutgoingWebhookUrl] = useState('');
  const [outgoingWebhookSecret, setOutgoingWebhookSecret] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [notifyOwnerOnEvents, setNotifyOwnerOnEvents] = useState(false);
  const [whatsappProvider, setWhatsappProvider] = useState<'qr_session' | 'meta_cloud'>('qr_session');
  const [metaPhoneNumberId, setMetaPhoneNumberId] = useState('');
  const [metaWabaId, setMetaWabaId] = useState('');
  const [metaAccessToken, setMetaAccessToken] = useState('');
  const [metaVerifyToken, setMetaVerifyToken] = useState('');
  const [aiProvider, setAiProvider] = useState<'builtin' | 'gemini' | 'openai'>('builtin');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiModel, setAiModel] = useState('');
  const [aiSystemPrompt, setAiSystemPrompt] = useState('');
  const [aiTestInput, setAiTestInput] = useState('');
  const [aiTestReply, setAiTestReply] = useState<{ text: string; provider: string } | null>(null);
  const [customKeywords, setCustomKeywords] = useState<CustomBotKeywordRule[]>([]);
  const [newKwTrigger, setNewKwTrigger] = useState('');
  const [newKwMatchType, setNewKwMatchType] = useState<'exact' | 'contains'>('exact');
  const [newKwAction, setNewKwAction] = useState<'custom_text' | 'bill_lookup' | 'catalog' | 'confirm_quote'>('custom_text');
  const [newKwReply, setNewKwReply] = useState('');

  // Form State: PDF Templates & Branding
  const [pdfTemplate, setPdfTemplate] = useState<PdfTemplateId>('classic_gst');
  const [pdfAccentColor, setPdfAccentColor] = useState('#4F46E5');
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [showUpiQr, setShowUpiQr] = useState(true);
  const [bankDetails, setBankDetails] = useState('');
  const [signatoryLabel, setSignatoryLabel] = useState('Authorized Signatory');
  const [previewDocType, setPreviewDocType] = useState<'invoice' | 'quotation'>('invoice');
  const [previewPaid, setPreviewPaid] = useState(false);
  const [pdfPreviewLoading, setPdfPreviewLoading] = useState(false);

  // Search & list filters
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [docFilter, setDocFilter] = useState<'all' | 'invoice' | 'quotation' | 'paid' | 'pending_proof'>('all');

  // Load initial data
  const refreshData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [prof, custs, prods, invs, logs] = await Promise.all([
        invoiceApi.getProfile(),
        invoiceApi.getCustomers(),
        invoiceApi.getProducts(),
        invoiceApi.getInvoices(),
        invoiceApi.getWebhookLogs(),
      ]);
      setProfile(prof);
      setCustomers(custs);
      setProducts(prods);
      setInvoices(invs);
      setWebhookLogs(logs);

      if (!silent) {
        // Populate profile & webhook form
        setProfName(prof.name || '');
        setProfPhone(prof.phone || '');
        setProfEmail(prof.email || '');
        setProfAddress(prof.address || '');
        setProfTaxId(prof.taxId || '');
        setProfCurrency(prof.currency || 'Rs. ');
        setProfPrefix(prof.invoicePrefix || 'INV-');
        setProfTerms(prof.terms || '');
        setProfLogo(prof.logo || '');
        setAutoReplyBotEnabled(prof.autoReplyBotEnabled !== false);
        setIncomingWebhookSecret(prof.incomingWebhookSecret || '');
        setOutgoingWebhookUrl(prof.outgoingWebhookUrl || '');
        setOutgoingWebhookSecret(prof.outgoingWebhookSecret || '');
        setOwnerPhone(prof.ownerPhone || '');
        setNotifyOwnerOnEvents(Boolean(prof.notifyOwnerOnEvents));
        setWhatsappProvider(prof.whatsappProvider === 'meta_cloud' ? 'meta_cloud' : 'qr_session');
        setMetaPhoneNumberId(prof.metaPhoneNumberId || '');
        setMetaWabaId(prof.metaWabaId || '');
        setMetaAccessToken(prof.metaAccessToken || '');
        setMetaVerifyToken(prof.metaVerifyToken || '');
        setAiProvider(prof.aiProvider === 'gemini' || prof.aiProvider === 'openai' ? prof.aiProvider : 'builtin');
        setAiApiKey(prof.aiApiKey || '');
        setAiModel(prof.aiModel || '');
        setAiSystemPrompt(prof.aiSystemPrompt || '');
        setCustomKeywords(Array.isArray(prof.customKeywords) ? prof.customKeywords : []);
        setPdfTemplate(prof.pdfTemplate || 'classic_gst');
        setPdfAccentColor(prof.pdfAccentColor || '#4F46E5');
        setUpiId(prof.upiId || '');
        setUpiPayeeName(prof.upiPayeeName || '');
        setShowUpiQr(prof.showUpiQr !== false);
        setBankDetails(prof.bankDetails || '');
        setSignatoryLabel(prof.signatoryLabel || 'Authorized Signatory');
      }
    } catch (err: any) {
      if (!silent) setMessage({ type: 'error', text: err.message || 'Failed to load invoice data' });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void refreshData();
  }, []);

  // Poll silently every 10s when viewing Invoices or Automation Logs so live Seen ticks & payment proofs appear
  useEffect(() => {
    if (activeTab !== 'invoices' && activeTab !== 'webhooks') return;
    const timer = setInterval(() => {
      void refreshData(true);
    }, 10_000);
    return () => clearInterval(timer);
  }, [activeTab]);

  // Calculation helpers
  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.rate) || 0), 0);
  }, [items]);

  const taxableAmount = Math.max(0, subtotal - (Number(discount) || 0));
  const taxAmount = Number(((taxableAmount * (Number(taxRate) || 0)) / 100).toFixed(2));
  const grandTotal = Number((taxableAmount + taxAmount).toFixed(2));

  // Handle Customer Selection in Invoice Form
  const handleCustomerChange = (customerId: string) => {
    if (customerId === '__new__') {
      setQuickCustName(customerName);
      setQuickCustPhone(customerPhone);
      setQuickCustAddress(customerAddress);
      setQuickCustTaxId('');
      setShowQuickCustomerModal(true);
      return;
    }
    setSelectedCustomerId(customerId);
    const found = customers.find(c => c.id === customerId);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      setCustomerAddress(found.address || '');
    }
  };

  // Save new customer from Quick Add Modal and select immediately
  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustName.trim() || !quickCustPhone.trim()) return;
    try {
      setLoading(true);
      setMessage(null);
      const created = await invoiceApi.createCustomer({
        name: quickCustName.trim(),
        phone: quickCustPhone.trim(),
        address: quickCustAddress.trim() || undefined,
        taxId: quickCustTaxId.trim() || undefined,
      });
      setCustomers(prev => [created, ...prev]);
      setSelectedCustomerId(created.id);
      setCustomerName(created.name);
      setCustomerPhone(created.phone);
      setCustomerAddress(created.address || '');
      setShowQuickCustomerModal(false);
      setQuickCustName('');
      setQuickCustPhone('');
      setQuickCustAddress('');
      setQuickCustTaxId('');
      setMessage({ type: 'success', text: `Customer "${created.name}" added and selected!` });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to save customer' });
    } finally {
      setLoading(false);
    }
  };

  // Handle Item Row manipulation
  const handleItemChange = (index: number, field: 'name' | 'quantity' | 'rate', value: any) => {
    setItems(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const addItemRow = () => {
    setItems(prev => [...prev, { name: '', quantity: 1, rate: 0 }]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  // Execute invoice creation (called after WhatsApp check passes or when user skips WhatsApp)
  const executeCreateInvoice = async (shouldSendWhatsApp: boolean, phoneOverride?: string) => {
    const finalPhone = (phoneOverride || customerPhone).trim();
    try {
      setLoading(true);
      setMessage(null);

      let resolvedCustomerId = selectedCustomerId || undefined;
      let customerSavedNotice = '';

      // Auto-save new customer entry if user typed a new customer directly
      if (!resolvedCustomerId && saveNewCustomer) {
        const cleanDigits = finalPhone.replace(/[^0-9]/g, '');
        const existing = customers.find(c => c.phone.replace(/[^0-9]/g, '') === cleanDigits);
        if (existing) {
          resolvedCustomerId = existing.id;
        } else if (cleanDigits) {
          const newCust = await invoiceApi.createCustomer({
            name: customerName.trim(),
            phone: finalPhone,
            address: customerAddress.trim() || undefined,
          });
          resolvedCustomerId = newCust.id;
          customerSavedNotice = ' Customer saved to directory.';
        }
      }

      const created = await invoiceApi.createInvoice({
        customerId: resolvedCustomerId,
        customerName,
        customerPhone: finalPhone,
        customerAddress,
        items,
        taxRate,
        discount,
        notes,
        date: invoiceDate,
        sendWhatsApp: shouldSendWhatsApp,
        documentType,
      });

      const docLabel = documentType === 'quotation' ? 'Quotation' : 'Invoice';
      if (shouldSendWhatsApp && created.status !== 'sent') {
        const errText = `${docLabel} #${created.invoiceNumber} created,${customerSavedNotice} but WhatsApp send failed: ${created.whatsappError || 'Please verify the phone number (include country code like 91) and click Resend.'}`;
        setMessage({ type: 'error', text: errText });
        toast.warning('WhatsApp Send Failed', created.whatsappError || 'Please verify the phone number.');
      } else {
        const okText = `${docLabel} #${created.invoiceNumber} created successfully!${customerSavedNotice}${created.status === 'sent' ? ` Sent to WhatsApp (+${created.customerPhone}).` : ''}`;
        setMessage({ type: 'success', text: okText });
        toast.success(
          created.status === 'sent' ? `${docLabel} Sent on WhatsApp` : `${docLabel} Saved`,
          `#${created.invoiceNumber}${created.status === 'sent' ? ` → +${created.customerPhone}` : ''}`,
        );
      }

      // Reset form
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setSelectedCustomerId('');
      setItems([{ name: '', quantity: 1, rate: 0 }]);
      setNotes('');
      await refreshData();
      setActiveTab('invoices');
    } catch (err: any) {
      const errMsg = err.message || 'Failed to create invoice';
      setMessage({ type: 'error', text: errMsg });
      toast.error('Invoice Error', errMsg);
    } finally {
      setLoading(false);
    }
  };

  // Submit Invoice (checks WhatsApp registration first when Send on WhatsApp is enabled)
  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName || !customerPhone) {
      setMessage({ type: 'error', text: 'Please enter customer name and WhatsApp phone number.' });
      return;
    }
    if (items.some(it => !it.name.trim())) {
      setMessage({ type: 'error', text: 'Please provide a name for all invoice items.' });
      return;
    }

    if (sendWhatsApp) {
      try {
        setCheckingWhatsApp(true);
        setMessage(null);
        const check = await invoiceApi.checkWhatsApp(customerPhone);
        if (!check.exists) {
          const alertInfo = {
            phone: check.phone || customerPhone,
            reason: check.reason,
            message:
              check.message ||
              `The number +${check.phone || customerPhone} is not registered on WhatsApp.`,
          };
          setUnregisteredAlert(alertInfo);
          toast.warning(
            check.reason === 'no_session' ? 'WhatsApp Not Connected' : 'Number Not on WhatsApp',
            alertInfo.message,
          );
          return;
        }
        if (check.phone && check.phone !== customerPhone) {
          setCustomerPhone(check.phone);
        }
        await executeCreateInvoice(true, check.phone || customerPhone);
      } catch (err: any) {
        const errMsg = err.message || 'Could not verify WhatsApp number';
        setMessage({ type: 'error', text: errMsg });
        toast.error('Verification Error', errMsg);
      } finally {
        setCheckingWhatsApp(false);
      }
      return;
    }

    await executeCreateInvoice(false);
  };

  // Send WhatsApp manually
  const handleSendWhatsApp = async (invoiceId: string) => {
    try {
      setLoading(true);
      const res = await invoiceApi.sendInvoice(invoiceId);
      setMessage({ type: 'success', text: res.message });
      await refreshData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to send WhatsApp message' });
    } finally {
      setLoading(false);
    }
  };

  // Quick Customer Creation
  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName || !newCustPhone) return;
    try {
      setLoading(true);
      await invoiceApi.createCustomer({
        name: newCustName,
        phone: newCustPhone,
        address: newCustAddress,
        city: newCustCity,
        tags: newCustTags,
        taxId: newCustTaxId,
      });
      setNewCustName('');
      setNewCustPhone('');
      setNewCustAddress('');
      setNewCustCity('');
      setNewCustTags('');
      setNewCustTaxId('');
      setMessage({ type: 'success', text: 'Customer added successfully!' });
      await refreshData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to create customer' });
    } finally {
      setLoading(false);
    }
  };

  // Quick Product Creation
  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName) return;
    try {
      setLoading(true);
      const onlyPump = newProdOnlyPumpRate ? Number(newProdOnlyPumpRate) : undefined;
      const pumpSet = newProdPumpSetRate ? Number(newProdPumpSetRate) : undefined;
      await invoiceApi.createProduct({
        name: newProdName,
        rate: Number(newProdRate) || pumpSet || onlyPump || 0,
        unit: newProdUnit || (pumpSet ? 'set' : 'pcs'),
        category: newProdCategory.trim() || undefined,
        model: newProdModel.trim() || undefined,
        hp: newProdHp.trim() || undefined,
        stage: newProdStage.trim() || undefined,
        outlet: newProdOutlet.trim() || undefined,
        headRange: newProdHeadRange.trim() || undefined,
        onlyPumpRate: onlyPump,
        pumpSetRate: pumpSet,
        ssImpellerExtraPerStage: newProdSsExtra ? Number(newProdSsExtra) : undefined,
      });
      setNewProdName('');
      setNewProdRate(0);
      setNewProdCategory('');
      setNewProdModel('');
      setNewProdHp('');
      setNewProdStage('');
      setNewProdOutlet('');
      setNewProdHeadRange('');
      setNewProdOnlyPumpRate('');
      setNewProdPumpSetRate('');
      setNewProdSsExtra('');
      setMessage({ type: 'success', text: 'Product added successfully!' });
      await refreshData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to create product' });
    } finally {
      setLoading(false);
    }
  };

  const handleImportTrolkCatalog = async () => {
    try {
      setLoading(true);
      const res = await invoiceApi.importTrolkCatalog(false);
      toast.success(
        'Pump Catalog Imported',
        `Added ${res.imported} items (${res.skipped} already existed). Total catalog: ${res.total}.`,
      );
      setMessage({
        type: 'success',
        text: `Imported ${res.imported} Trolk pump models (${res.skipped} skipped).`,
      });
      await refreshData();
    } catch (err: any) {
      toast.error('Import Failed', err.message || 'Could not import pump catalog');
    } finally {
      setLoading(false);
    }
  };

  const productCategories = Array.from(
    new Set(products.map(p => p.category).filter((c): c is string => Boolean(c && c.trim()))),
  );

  const pickerProducts = products.filter(p => pickerCategory === 'all' || p.category === pickerCategory);
  const selectedPickerProduct = products.find(p => p.id === pickerProductId) || null;

  const handleAddFromSmartPicker = () => {
    if (!selectedPickerProduct) return;
    const hasOnly = typeof selectedPickerProduct.onlyPumpRate === 'number' && selectedPickerProduct.onlyPumpRate > 0;
    const hasSet = typeof selectedPickerProduct.pumpSetRate === 'number' && selectedPickerProduct.pumpSetRate > 0;
    const useSet = pickerVariant === 'set' && hasSet ? true : !hasOnly;
    let finalRate = useSet
      ? selectedPickerProduct.pumpSetRate ?? selectedPickerProduct.rate
      : selectedPickerProduct.onlyPumpRate ?? selectedPickerProduct.rate;
    const variantLabel = hasOnly && hasSet ? (useSet ? ' [Pump Set]' : ' [Only Pump]') : '';
    let ssLabel = '';
    if (pickerSsImpeller && selectedPickerProduct.ssImpellerExtraPerStage) {
      const stages = Number(selectedPickerProduct.stage) || 1;
      finalRate += selectedPickerProduct.ssImpellerExtraPerStage * stages;
      ssLabel = ` + S.S. Impeller`;
    }
    const itemName = `${selectedPickerProduct.name}${variantLabel}${ssLabel}`;

    setItems(prev => {
      const emptyIdx = prev.findIndex(r => !r.name.trim() && (Number(r.rate) || 0) === 0);
      if (emptyIdx >= 0) {
        const next = [...prev];
        next[emptyIdx] = { ...next[emptyIdx], name: itemName, rate: finalRate };
        return next;
      }
      return [...prev, { name: itemName, quantity: 1, rate: finalRate }];
    });
    setPickerSsImpeller(false);
  };

  // Save Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      await invoiceApi.updateProfile({
        name: profName,
        phone: profPhone,
        email: profEmail,
        address: profAddress,
        taxId: profTaxId,
        currency: profCurrency,
        invoicePrefix: profPrefix,
        terms: profTerms,
        logo: profLogo,
      });
      setMessage({ type: 'success', text: 'Business profile updated successfully!' });
      await refreshData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update profile' });
    } finally {
      setLoading(false);
    }
  };

  // Handle Logo file upload
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = ev => {
        setProfLogo(ev.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  // Feature 2: Approve / Mark Paid & Send Official PAID Receipt
  const handleApprovePayment = async (invoiceId: string) => {
    try {
      setLoading(true);
      const updated = await invoiceApi.approvePayment(invoiceId);
      setReviewProofInvoice(null);
      setMessage({
        type: 'success',
        text: `Invoice #${updated.invoiceNumber} marked PAID and official receipt sent to WhatsApp!`,
      });
      toast.success('Payment Approved', `PAID receipt sent for #${updated.invoiceNumber}`);
      await refreshData(true);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to mark paid' });
      toast.error('Payment Error', err.message || 'Failed to mark paid');
    } finally {
      setLoading(false);
    }
  };

  const handleRejectPayment = async (invoiceId: string) => {
    try {
      setLoading(true);
      const updated = await invoiceApi.rejectPayment(invoiceId);
      setReviewProofInvoice(null);
      setMessage({
        type: 'error',
        text: `Payment proof rejected for #${updated.invoiceNumber}. Customer notified to share a clear screenshot.`,
      });
      toast.warning('Proof Rejected', `Notified customer for #${updated.invoiceNumber}`);
      await refreshData(true);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to reject proof' });
    } finally {
      setLoading(false);
    }
  };

  // Feature 4: Convert Quotation -> Final Invoice
  const handleConvertQuotation = async (quotationId: string) => {
    try {
      setLoading(true);
      const { quotation, invoice } = await invoiceApi.convertQuotation(quotationId);
      setMessage({
        type: 'success',
        text: `Quotation #${quotation.invoiceNumber} converted to Final Invoice #${invoice.invoiceNumber} and sent on WhatsApp!`,
      });
      toast.success('Quotation Converted', `${quotation.invoiceNumber} → ${invoice.invoiceNumber}`);
      await refreshData(true);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to convert quotation' });
      toast.error('Conversion Error', err.message || 'Failed to convert quotation');
    } finally {
      setLoading(false);
    }
  };

  // Feature 5: Save Automation & Webhook Settings
  const handleSaveAutomationSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      await invoiceApi.updateProfile({
        autoReplyBotEnabled,
        incomingWebhookSecret,
        outgoingWebhookUrl,
        outgoingWebhookSecret,
        ownerPhone,
        notifyOwnerOnEvents,
        whatsappProvider,
        metaPhoneNumberId,
        metaWabaId,
        metaAccessToken,
        metaVerifyToken,
        aiProvider,
        aiApiKey,
        aiModel,
        aiSystemPrompt,
        customKeywords,
      });
      setMessage({ type: 'success', text: 'Bot & Webhook settings saved!' });
      toast.success('Settings Saved', 'WhatsApp Bot & Webhook settings updated');
      await refreshData(true);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to save webhook settings' });
    } finally {
      setLoading(false);
    }
  };

  const handleTestOutgoingWebhook = async () => {
    try {
      setLoading(true);
      const res = await invoiceApi.testOutgoingWebhook();
      if (res.delivered) {
        toast.success('Outgoing Webhook Delivered', `Status HTTP ${res.status}`);
        setMessage({ type: 'success', text: `Test event delivered successfully (HTTP ${res.status})` });
      } else {
        toast.warning('Outgoing Webhook Failed', res.error || 'Could not reach URL');
        setMessage({ type: 'error', text: `Outgoing webhook test failed: ${res.error}` });
      }
      await refreshData(true);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Webhook test failed' });
    } finally {
      setLoading(false);
    }
  };

  const handleTestIncomingOrder = async () => {
    const testPhone = customerPhone || customers[0]?.phone || '';
    const testName = customerName || customers[0]?.name || 'Webhook Test Customer';
    if (!testPhone) {
      toast.warning('Add a Customer First', 'Please add at least one customer with a WhatsApp number to test auto-billing.');
      return;
    }
    try {
      setLoading(true);
      const created = await invoiceApi.triggerIncomingOrderTest(
        {
          customerName: testName,
          customerPhone: testPhone,
          items: [{ name: products[0]?.name || 'Sample Service', quantity: 1, rate: products[0]?.rate || 499 }],
          taxRate: 18,
          notes: 'Auto-created via Incoming Order Webhook Test',
          sendWhatsApp: true,
        },
        incomingWebhookSecret,
      );
      toast.success('Incoming Order Auto-Billed', `#${created.invoiceNumber} created & dispatched!`);
      setMessage({
        type: 'success',
        text: `Incoming Order Webhook tested! Created & dispatched #${created.invoiceNumber} to +${created.customerPhone}.`,
      });
      await refreshData(true);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Incoming webhook test failed' });
    } finally {
      setLoading(false);
    }
  };

  const pendingProofInvoices = useMemo(
    () => invoices.filter(inv => inv.paymentProofStatus === 'pending_review'),
    [invoices],
  );

  const filteredInvoices = useMemo(() => {
    let list = invoices;
    if (docFilter === 'invoice') list = list.filter(i => i.documentType !== 'quotation');
    else if (docFilter === 'quotation') list = list.filter(i => i.documentType === 'quotation');
    else if (docFilter === 'paid') list = list.filter(i => i.status === 'paid');
    else if (docFilter === 'pending_proof') list = list.filter(i => i.paymentProofStatus === 'pending_review');

    if (!invoiceSearch.trim()) return list;
    const q = invoiceSearch.toLowerCase();
    return list.filter(
      inv =>
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.includes(q),
    );
  }, [invoices, invoiceSearch, docFilter]);

  const formatShortTime = (iso?: string | null) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const incomingWebhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/invoice/webhook/order` : '/api/invoice/webhook/order';

  const currencySymbol = profile?.currency || 'Rs. ';

  const pageMeta = SECTION_META[activeTab];

  return (
    <div className="invoice-page-container">
      <PageHeader title={pageMeta.title} subtitle={pageMeta.subtitle} />
      <ModuleGuide moduleId={activeTab} />

      {message && (
        <div className={`invoice-alert ${message.type}`}>
          {message.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span>{message.text}</span>
          <button className="close-alert" onClick={() => setMessage(null)}>
            ×
          </button>
        </div>
      )}

      {pendingProofInvoices.length > 0 && (
        <div className="proof-pending-banner">
          <div className="proof-banner-left">
            <ImageIcon size={20} />
            <div>
              <strong>{pendingProofInvoices.length} Payment Screenshot(s) Pending Verification!</strong>
              <p>
                Latest: #{pendingProofInvoices[0].invoiceNumber} from {pendingProofInvoices[0].customerName} (
                {currencySymbol}
                {pendingProofInvoices[0].grandTotal.toFixed(2)})
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => setReviewProofInvoice(pendingProofInvoices[0])}
          >
            <Eye size={15} /> Review Screenshot & Approve
          </button>
        </div>
      )}

      {/* Navigation Tabs (shown only when rendered without dedicated route section) */}
      {!section && (
        <div className="invoice-tabs">
          <button
            className={`invoice-tab-btn ${activeTab === 'create' ? 'active' : ''}`}
            onClick={() => setActiveTab('create')}
          >
            <FileText size={16} /> Create Bill / Quote
          </button>
          <button
            className={`invoice-tab-btn ${activeTab === 'invoices' ? 'active' : ''}`}
            onClick={() => setActiveTab('invoices')}
          >
            <Clock size={16} /> Invoices & Quotes ({invoices.length})
          </button>
          <button
            className={`invoice-tab-btn ${activeTab === 'customers' ? 'active' : ''}`}
            onClick={() => setActiveTab('customers')}
          >
            <Users size={16} /> Customers ({customers.length})
          </button>
          <button
            className={`invoice-tab-btn ${activeTab === 'products' ? 'active' : ''}`}
            onClick={() => setActiveTab('products')}
          >
            <Package size={16} /> Products ({products.length})
          </button>
          <button
            className={`invoice-tab-btn ${activeTab === 'webhooks' ? 'active' : ''}`}
            onClick={() => setActiveTab('webhooks')}
          >
            <Webhook size={16} /> Bot & Webhooks
          </button>
          <button
            className={`invoice-tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => setActiveTab('profile')}
          >
            <Settings size={16} /> Business Profile
          </button>
        </div>
      )}

      {/* ── TAB 1: CREATE INVOICE / QUOTATION ────────────────────── */}
      {activeTab === 'create' && (
        <form onSubmit={handleCreateInvoice} className="invoice-form-card">
          <div className="form-section-header header-with-toggle">
            <div>
              <h3>{documentType === 'quotation' ? 'Create Estimate / Invoice Quote' : 'Create Final Bill (Purchased)'}</h3>
              <p className="section-subtext">
                {documentType === 'quotation'
                  ? 'Share an estimate / charge quote first — when customer replies YES on WhatsApp, it auto-converts to a Final Bill.'
                  : 'Generate a Final Bill for purchased items and deliver the branded PDF + UPI QR instantly via WhatsApp.'}
              </p>
            </div>
            <div className="doc-type-toggle" role="group" aria-label="Document Type">
              <button
                type="button"
                className={`doc-type-btn ${documentType === 'invoice' ? 'active' : ''}`}
                onClick={() => setDocumentType('invoice')}
              >
                Final Bill
              </button>
              <button
                type="button"
                className={`doc-type-btn ${documentType === 'quotation' ? 'active' : ''}`}
                onClick={() => setDocumentType('quotation')}
              >
                Estimate / Quote
              </button>
            </div>
          </div>

          <div className="form-grid-3">
            <div className="form-group">
              <div className="label-action-row">
                <label>Select Saved Customer</label>
                <button
                  type="button"
                  className="btn-inline-link"
                  onClick={() => handleCustomerChange('__new__')}
                >
                  <UserPlus size={14} /> + New Customer
                </button>
              </div>
              <select
                value={selectedCustomerId}
                onChange={e => handleCustomerChange(e.target.value)}
                className="invoice-input"
              >
                <option value="">-- Choose Saved Customer or Enter New --</option>
                <option value="__new__">+ Add New Customer</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} (+{c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Customer Name *</label>
              <input
                type="text"
                placeholder="e.g. Rahul Sharma"
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                required
                className="invoice-input"
              />
            </div>

            <div className="form-group">
              <label>WhatsApp Number * (with country code)</label>
              <input
                ref={phoneInputRef}
                type="text"
                placeholder="e.g. 919876543210"
                value={customerPhone}
                onChange={e => setCustomerPhone(e.target.value)}
                required
                className="invoice-input"
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label>Customer Address</label>
              <input
                type="text"
                placeholder="e.g. 102, Shivalik Plaza, Ahmedabad"
                value={customerAddress}
                onChange={e => setCustomerAddress(e.target.value)}
                className="invoice-input"
              />
            </div>

            <div className="form-group">
              <label>Invoice Date</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={e => setInvoiceDate(e.target.value)}
                className="invoice-input"
              />
            </div>
          </div>

          {!selectedCustomerId && (
            <div className="save-customer-inline">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={saveNewCustomer}
                  onChange={e => setSaveNewCustomer(e.target.checked)}
                />
                <span>Save this new customer automatically to Customers list</span>
              </label>
            </div>
          )}

          {/* Line Items Table */}
          <div className="items-section">
            <div className="items-header">
              <h4>Items & Services</h4>
              <button type="button" onClick={addItemRow} className="btn-secondary btn-sm">
                <Plus size={14} /> Add Row
              </button>
            </div>

            {products.length > 0 && (
              <div className="bot-commands-box" style={{ marginBottom: '0.85rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                  Quick Catalog / Pump Selector
                </div>
                <div className="form-grid-2" style={{ gap: '0.5rem' }}>
                  {productCategories.length > 0 && (
                    <select
                      value={pickerCategory}
                      onChange={e => {
                        setPickerCategory(e.target.value);
                        setPickerProductId('');
                        setPickerSsImpeller(false);
                      }}
                      className="invoice-input"
                    >
                      <option value="all">All Categories ({products.length})</option>
                      {productCategories.map(cat => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    value={pickerProductId}
                    onChange={e => {
                      const id = e.target.value;
                      setPickerProductId(id);
                      setPickerSsImpeller(false);
                      const found = products.find(p => p.id === id);
                      if (found) {
                        setPickerVariant(found.pumpSetRate ? 'set' : 'pump');
                      }
                    }}
                    className="invoice-input"
                  >
                    <option value="">Select model / product...</option>
                    {pickerProducts.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {currencySymbol}
                        {p.rate}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPickerProduct && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '0.75rem',
                      marginTop: '0.6rem',
                    }}
                  >
                    {selectedPickerProduct.onlyPumpRate && selectedPickerProduct.pumpSetRate && (
                      <div className="doc-type-toggle">
                        <button
                          type="button"
                          className={`doc-type-btn ${pickerVariant === 'set' ? 'active' : ''}`}
                          onClick={() => setPickerVariant('set')}
                        >
                          Pump Set ({currencySymbol}
                          {selectedPickerProduct.pumpSetRate})
                        </button>
                        <button
                          type="button"
                          className={`doc-type-btn ${pickerVariant === 'pump' ? 'active' : ''}`}
                          onClick={() => setPickerVariant('pump')}
                        >
                          Only Pump ({currencySymbol}
                          {selectedPickerProduct.onlyPumpRate})
                        </button>
                      </div>
                    )}
                    {selectedPickerProduct.ssImpellerExtraPerStage && (
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={pickerSsImpeller}
                          onChange={e => setPickerSsImpeller(e.target.checked)}
                        />
                        <span>
                          + S.S. Impeller ({currencySymbol}
                          {selectedPickerProduct.ssImpellerExtraPerStage} × {selectedPickerProduct.stage || 1} stg)
                        </span>
                      </label>
                    )}
                    <button type="button" className="btn-primary btn-sm" onClick={handleAddFromSmartPicker}>
                      <Plus size={14} /> Add to {documentType === 'quotation' ? 'Quotation' : 'Invoice'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="items-table-wrapper">
              <table className="items-table">
                <thead>
                  <tr>
                    <th style={{ width: '40%' }}>Item Description</th>
                    <th style={{ width: '15%' }}>Qty</th>
                    <th style={{ width: '20%' }}>Rate ({currencySymbol})</th>
                    <th style={{ width: '20%' }}>Amount ({currencySymbol})</th>
                    <th style={{ width: '5%' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => {
                    const rowAmount = (Number(item.quantity) || 0) * (Number(item.rate) || 0);
                    return (
                      <tr key={index}>
                        <td>
                          <div className="item-input-cell">
                            <input
                              type="text"
                              placeholder="Item name / description"
                              value={item.name}
                              onChange={e => handleItemChange(index, 'name', e.target.value)}
                              className="invoice-input"
                              required
                            />
                          </div>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            step="any"
                            value={item.quantity}
                            onChange={e => handleItemChange(index, 'quantity', e.target.value)}
                            className="invoice-input text-center"
                            required
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.rate}
                            onChange={e => handleItemChange(index, 'rate', e.target.value)}
                            className="invoice-input text-right"
                            required
                          />
                        </td>
                        <td className="text-right font-medium">
                          {currencySymbol}
                          {rowAmount.toFixed(2)}
                        </td>
                        <td className="text-center">
                          <button
                            type="button"
                            onClick={() => removeItemRow(index)}
                            className="btn-icon-danger"
                            title="Remove item"
                            disabled={items.length <= 1}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Calculations & Summary */}
          <div className="invoice-summary-grid">
            <div className="invoice-notes-block">
              <label>Notes / Payment Instructions (Optional)</label>
              <textarea
                placeholder="e.g. Please pay via UPI / Bank transfer. Thanks!"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                rows={3}
                className="invoice-textarea"
              />

              <div className="whatsapp-dispatch-toggle">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={sendWhatsApp}
                    onChange={e => setSendWhatsApp(e.target.checked)}
                  />
                  <span>
                    <strong>Send automatically to WhatsApp</strong> (Delivers PDF Bill + Summary to customer immediately)
                  </span>
                </label>
              </div>
            </div>

            <div className="invoice-totals-box">
              <div className="total-row">
                <span>Subtotal:</span>
                <span>
                  {currencySymbol}
                  {subtotal.toFixed(2)}
                </span>
              </div>

              <div className="total-row">
                <span>Discount ({currencySymbol}):</span>
                <input
                  type="number"
                  min="0"
                  value={discount}
                  onChange={e => setDiscount(Number(e.target.value) || 0)}
                  className="invoice-input small-num-input"
                />
              </div>

              <div className="total-row">
                <span>Tax Rate (%):</span>
                <select
                  value={taxRate}
                  onChange={e => setTaxRate(Number(e.target.value))}
                  className="invoice-input small-num-input"
                >
                  <option value={0}>0% (No Tax)</option>
                  <option value={5}>5% (GST)</option>
                  <option value={12}>12% (GST)</option>
                  <option value={18}>18% (Standard GST)</option>
                  <option value={28}>28% (Luxury GST)</option>
                </select>
              </div>

              {taxRate > 0 && (
                <div className="total-row tax-breakdown">
                  <span>Tax Amount:</span>
                  <span>
                    {currencySymbol}
                    {taxAmount.toFixed(2)}
                  </span>
                </div>
              )}

              <div className="total-row grand-total">
                <span>Grand Total:</span>
                <span>
                  {currencySymbol}
                  {grandTotal.toFixed(2)}
                </span>
              </div>

              <button type="submit" disabled={loading || checkingWhatsApp} className="btn-primary btn-block">
                <Send size={16} />{' '}
                {checkingWhatsApp
                  ? 'Checking WhatsApp...'
                  : loading
                    ? 'Creating & Sending...'
                    : sendWhatsApp
                      ? documentType === 'quotation'
                        ? 'Create & Send Quotation'
                        : 'Create & Send on WhatsApp'
                      : documentType === 'quotation'
                        ? 'Save Quotation'
                        : 'Save Invoice'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ── TAB 2: INVOICES & QUOTATIONS LIST ────────────────────── */}
      {activeTab === 'invoices' && (
        <div className="invoice-list-card">
          <div className="list-toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search by #, customer name, or phone..."
                value={invoiceSearch}
                onChange={e => setInvoiceSearch(e.target.value)}
                className="invoice-input"
              />
            </div>

            <div className="filter-pills-row">
              {(
                [
                  ['all', 'All'],
                  ['invoice', 'Invoices'],
                  ['quotation', 'Quotations'],
                  ['paid', 'Paid'],
                  ['pending_proof', `Proofs (${pendingProofInvoices.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`filter-pill-btn ${docFilter === key ? 'active' : ''}`}
                  onClick={() => setDocFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="actions-cluster">
              <button
                type="button"
                onClick={() => void refreshData(true)}
                className="btn-secondary btn-sm"
                title="Refresh live tracking"
              >
                <RefreshCw size={14} /> Refresh
              </button>
              <button onClick={() => setActiveTab('create')} className="btn-primary btn-sm">
                <Plus size={15} /> New Bill
              </button>
            </div>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="empty-state">
              <FileText size={48} />
              <h4>No records found</h4>
              <p>Create your first invoice or quotation to see live WhatsApp delivery tracking here.</p>
            </div>
          ) : (
            <div className="invoice-table-wrapper">
              <table className="items-table">
                <thead>
                  <tr>
                    <th>Doc #</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Amount</th>
                    <th>Status & Live WhatsApp Tracking</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map(inv => {
                    const isQuote = inv.documentType === 'quotation';
                    return (
                      <tr key={inv.id}>
                        <td>
                          <div className="doc-num-cell">
                            <span className="font-bold text-primary">{inv.invoiceNumber}</span>
                            <div className="doc-badges-row">
                              <span className={`mini-badge ${isQuote ? 'quote' : 'inv'}`}>
                                {isQuote ? 'QUOTE' : 'INVOICE'}
                              </span>
                              {inv.source === 'webhook' && <span className="mini-badge webhook">AUTO-WEBHOOK</span>}
                            </div>
                          </div>
                        </td>
                        <td>{inv.date}</td>
                        <td>
                          <div className="doc-num-cell">
                            <span className="font-medium">{inv.customerName}</span>
                            <span className="sub-phone">+{inv.customerPhone}</span>
                          </div>
                        </td>
                        <td className="font-bold">
                          {currencySymbol}
                          {inv.grandTotal.toFixed(2)}
                        </td>
                        <td>
                          <div className="tracking-cell">
                            <span className={`status-pill ${inv.status}`}>
                              {inv.status === 'paid'
                                ? 'PAID ✅'
                                : inv.status === 'converted'
                                  ? 'Converted'
                                  : inv.status === 'sent'
                                    ? 'Sent'
                                    : inv.status}
                            </span>

                            {inv.deliveryStatus && (
                              <span className={`ack-pill ${inv.deliveryStatus}`}>
                                <CheckCheck size={13} />
                                {inv.deliveryStatus === 'read'
                                  ? `Seen 👁️ ${formatShortTime(inv.readAt)}`
                                  : inv.deliveryStatus === 'delivered'
                                    ? 'Delivered ✓✓'
                                    : inv.deliveryStatus === 'failed'
                                      ? 'Failed'
                                      : 'Sent ✓'}
                              </span>
                            )}

                            {inv.paymentProofStatus === 'pending_review' && (
                              <button
                                type="button"
                                className="proof-review-pill"
                                onClick={() => setReviewProofInvoice(inv)}
                              >
                                <ImageIcon size={12} /> Screenshot Pending
                              </button>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="actions-cluster">
                            <a
                              href={invoiceApi.getPdfUrl(inv.id)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-action"
                              title="View / Download PDF"
                            >
                              <Eye size={14} /> PDF
                            </a>
                            <button
                              onClick={() => handleSendWhatsApp(inv.id)}
                              className="btn-action whatsapp-action"
                              title="Send / Resend via WhatsApp"
                              disabled={loading}
                            >
                              <Send size={14} /> Send
                            </button>
                            {isQuote && inv.status !== 'converted' && (
                              <button
                                onClick={() => handleConvertQuotation(inv.id)}
                                className="btn-action convert-action"
                                title="Convert Quotation to Final Invoice & Send"
                                disabled={loading}
                              >
                                <ArrowRightCircle size={14} /> Convert
                              </button>
                            )}
                            {!isQuote && inv.status !== 'paid' && (
                              <button
                                onClick={() =>
                                  inv.paymentProofStatus === 'pending_review'
                                    ? setReviewProofInvoice(inv)
                                    : void handleApprovePayment(inv.id)
                                }
                                className="btn-action paid-action"
                                title={
                                  inv.paymentProofStatus === 'pending_review'
                                    ? 'Review Payment Screenshot'
                                    : 'Mark as Paid & Send Receipt'
                                }
                                disabled={loading}
                              >
                                <BadgeCheck size={14} />
                                {inv.paymentProofStatus === 'pending_review' ? 'Verify Proof' : 'Mark Paid'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: CUSTOMERS ───────────────────────────────────── */}
      {activeTab === 'customers' && (
        <div className="two-column-layout">
          <div className="column-main">
            <h3>Customers List</h3>
            {customers.length === 0 ? (
              <p className="empty-note">No customers yet. Add a customer using the form on the right.</p>
            ) : (
              <table className="items-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>WhatsApp Phone</th>
                    <th>City / Tags</th>
                    <th>Address</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map(c => (
                    <tr key={c.id}>
                      <td className="font-medium">{c.name}</td>
                      <td>+{c.phone}</td>
                      <td>{[c.city, c.tags].filter(Boolean).join(' • ') || '-'}</td>
                      <td>{c.address || '-'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="action-buttons-group" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomerId(c.id);
                              setCustomerName(c.name);
                              setCustomerPhone(c.phone);
                              setCustomerAddress(c.address || '');
                              setSaveNewCustomer(false);
                              if (section) {
                                navigate('/create-bill');
                              } else {
                                setActiveTab('create');
                              }
                            }}
                            className="btn-inline-link"
                            title="Create a new bill for this customer"
                          >
                            <FileText size={13} /> Create Bill
                          </button>
                          <button
                            onClick={async () => {
                              if (confirm(`Delete customer ${c.name}?`)) {
                                await invoiceApi.deleteCustomer(c.id);
                                await refreshData();
                              }
                            }}
                            className="btn-icon-danger"
                            title="Delete customer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="column-side">
            <form onSubmit={handleAddCustomer} className="side-form-card">
              <h4>Add New Customer</h4>
              <div className="form-group">
                <label>Customer Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Rahul Sharma"
                  value={newCustName}
                  onChange={e => setNewCustName(e.target.value)}
                  required
                  className="invoice-input"
                />
              </div>

              <div className="form-group">
                <label>WhatsApp Number *</label>
                <input
                  type="text"
                  placeholder="e.g. 919876543210"
                  value={newCustPhone}
                  onChange={e => setNewCustPhone(e.target.value)}
                  required
                  className="invoice-input"
                />
              </div>

              <div className="form-grid-2" style={{ gap: '0.65rem' }}>
                <div className="form-group">
                  <label>City (For Campaigns)</label>
                  <input
                    type="text"
                    placeholder="e.g. Ahmedabad"
                    value={newCustCity}
                    onChange={e => setNewCustCity(e.target.value)}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>Tags / Group</label>
                  <input
                    type="text"
                    placeholder="e.g. Patient, VIP"
                    value={newCustTags}
                    onChange={e => setNewCustTags(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Address (Optional)</label>
                <input
                  type="text"
                  placeholder="City, State"
                  value={newCustAddress}
                  onChange={e => setNewCustAddress(e.target.value)}
                  className="invoice-input"
                />
              </div>

              <div className="form-group">
                <label>GST / Tax ID (Optional)</label>
                <input
                  type="text"
                  placeholder="GSTIN..."
                  value={newCustTaxId}
                  onChange={e => setNewCustTaxId(e.target.value)}
                  className="invoice-input"
                />
              </div>

              <button type="submit" disabled={loading} className="btn-primary btn-block">
                <Plus size={16} /> Save Customer
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── TAB 4: PRODUCTS ────────────────────────────────────── */}
      {activeTab === 'products' && (
        <div className="two-column-layout">
          <div className="column-main">
            <div className="label-action-row" style={{ marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ margin: 0 }}>Products &amp; Services Catalog ({products.length})</h3>
              <button type="button" disabled={loading} onClick={handleImportTrolkCatalog} className="btn-secondary btn-sm">
                <Plus size={14} /> Import 232 Submersible Pumps (Trolk PDF)
              </button>
            </div>

            {products.length > 0 && (
              <div className="form-grid-2" style={{ marginBottom: '0.85rem', gap: '0.5rem' }}>
                <input
                  type="text"
                  value={prodSearch}
                  onChange={e => setProdSearch(e.target.value)}
                  placeholder="Search model, HP, stage, SKU..."
                  className="invoice-input"
                />
                {productCategories.length > 0 && (
                  <select
                    value={prodCategoryFilter}
                    onChange={e => setProdCategoryFilter(e.target.value)}
                    className="invoice-input"
                  >
                    <option value="all">All Categories</option>
                    {productCategories.map(cat => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {products.length === 0 ? (
              <p className="empty-note">
                No products added yet. Add items on the right or click &quot;Import 232 Submersible Pumps&quot; above.
              </p>
            ) : (
              <table className="items-table">
                <thead>
                  <tr>
                    <th>Item / Specs</th>
                    <th>Only Pump</th>
                    <th>Pump Set / Rate</th>
                    <th>Unit</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {products
                    .filter(p => {
                      if (prodCategoryFilter !== 'all' && p.category !== prodCategoryFilter) return false;
                      if (!prodSearch.trim()) return true;
                      const q = prodSearch.toLowerCase();
                      return `${p.name} ${p.category || ''} ${p.model || ''} ${p.sku || ''} ${p.hp || ''}`.toLowerCase().includes(q);
                    })
                    .map(p => (
                      <tr key={p.id}>
                        <td>
                          <div className="font-medium">{p.name}</div>
                          {(p.category || p.headRange) && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              {[p.sku, p.category, p.headRange].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </td>
                        <td>
                          {p.onlyPumpRate ? `${currencySymbol}${p.onlyPumpRate.toFixed(0)}` : '—'}
                        </td>
                        <td className="font-bold">
                          {currencySymbol}
                          {(p.pumpSetRate ?? p.rate).toFixed(2)}
                        </td>
                        <td>{p.unit}</td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            onClick={async () => {
                              if (confirm(`Delete product ${p.name}?`)) {
                                await invoiceApi.deleteProduct(p.id);
                                await refreshData();
                              }
                            }}
                            className="btn-icon-danger"
                            title="Delete product"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="column-side">
            <form onSubmit={handleAddProduct} className="side-form-card">
              <h4>Add New Product / Pump</h4>
              <div className="form-group">
                <label>Product / Service Name *</label>
                <input
                  type="text"
                  placeholder="e.g. TSP-80 (5.00 HP / 6 Stg)"
                  value={newProdName}
                  onChange={e => setNewProdName(e.target.value)}
                  required
                  className="invoice-input"
                />
              </div>

              <div className="form-grid-2" style={{ gap: '0.5rem' }}>
                <div className="form-group">
                  <label>Category / Series</label>
                  <input
                    type="text"
                    placeholder="e.g. V-6 S.S."
                    value={newProdCategory}
                    onChange={e => setNewProdCategory(e.target.value)}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>Model</label>
                  <input
                    type="text"
                    placeholder="e.g. TSP-80"
                    value={newProdModel}
                    onChange={e => setNewProdModel(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>

              <div className="form-grid-2" style={{ gap: '0.5rem' }}>
                <div className="form-group">
                  <label>H.P.</label>
                  <input
                    type="text"
                    placeholder="e.g. 5.00"
                    value={newProdHp}
                    onChange={e => setNewProdHp(e.target.value)}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>Stage</label>
                  <input
                    type="text"
                    placeholder="e.g. 6"
                    value={newProdStage}
                    onChange={e => setNewProdStage(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>

              <div className="form-grid-2" style={{ gap: '0.5rem' }}>
                <div className="form-group">
                  <label>Outlet</label>
                  <input
                    type="text"
                    placeholder='e.g. 2"'
                    value={newProdOutlet}
                    onChange={e => setNewProdOutlet(e.target.value)}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>Head / L.P.M.</label>
                  <input
                    type="text"
                    placeholder="30-90 m"
                    value={newProdHeadRange}
                    onChange={e => setNewProdHeadRange(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>

              <div className="form-grid-2" style={{ gap: '0.5rem' }}>
                <div className="form-group">
                  <label>Only Pump ({currencySymbol})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Optional"
                    value={newProdOnlyPumpRate}
                    onChange={e => setNewProdOnlyPumpRate(e.target.value)}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>Pump Set ({currencySymbol})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Optional"
                    value={newProdPumpSetRate}
                    onChange={e => setNewProdPumpSetRate(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>

              <div className="form-grid-2" style={{ gap: '0.5rem' }}>
                <div className="form-group">
                  <label>Default Rate ({currencySymbol}) *</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0.00"
                    value={newProdRate}
                    onChange={e => setNewProdRate(Number(e.target.value) || 0)}
                    required={!newProdPumpSetRate && !newProdOnlyPumpRate}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>Unit</label>
                  <input
                    type="text"
                    placeholder="set / pcs"
                    value={newProdUnit}
                    onChange={e => setNewProdUnit(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>S.S. Impeller Extra / Stage ({currencySymbol})</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g. 200 (for C.I. models)"
                  value={newProdSsExtra}
                  onChange={e => setNewProdSsExtra(e.target.value)}
                  className="invoice-input"
                />
              </div>

              <button type="submit" disabled={loading} className="btn-primary btn-block">
                <Plus size={16} /> Save Product
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── TAB 5: BOT & WEBHOOK AUTOMATION ────────────────────── */}
      {activeTab === 'webhooks' && (
        <div className="webhooks-studio-grid">
          <form onSubmit={handleSaveAutomationSettings} className="invoice-form-card">
            <div className="form-section-header">
              <h3>
                <Bot size={18} style={{ verticalAlign: 'text-bottom', marginRight: '0.4rem' }} />
                WhatsApp Bot & Webhook Settings
              </h3>
              <p className="section-subtext">
                Two-way self-service customer bot, quotation approval, payment proof capture, and external CRM/Sheets sync.
              </p>
            </div>

            <div className="bot-commands-box">
              <div className="bot-toggle-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={autoReplyBotEnabled}
                    onChange={e => setAutoReplyBotEnabled(e.target.checked)}
                  />
                  <span>
                    <strong>Enable Self-Service Customer Bot</strong> (Auto-replies to BILL / INVOICE / HELP)
                  </span>
                </label>
              </div>
              <div className="bot-commands-list">
                <span>
                  <code>BILL</code> / <code>INVOICE</code> / <code>HISTORY</code> → Auto-sends latest PDF + Pending Balance
                </span>
                <span>
                  <code>HELP</code> / <code>MENU</code> → Sends Products & Services rate list
                </span>
                <span>
                  <code>YES</code> / <code>CONFIRM</code> → Auto-converts open Quotation into Tax Invoice
                </span>
                <span>
                  <code>Any Question</code> → AI Bot answers from your Business &amp; Product Catalog
                </span>
              </div>
            </div>

            <div className="webhook-section-block">
              <h4>Per-Business AI WhatsApp Bot</h4>
              <p className="help-text">
                Replies automatically using your Business Profile, Products, and Customer Invoices. Use the built-in smart matcher for free, or add your Gemini / OpenAI key for full conversational AI.
              </p>
              <div className="form-grid-2">
                <div className="form-group">
                  <label>AI Bot Engine</label>
                  <select
                    value={aiProvider}
                    onChange={e => setAiProvider(e.target.value as 'builtin' | 'gemini' | 'openai')}
                    className="invoice-input"
                  >
                    <option value="builtin">Built-in Smart Catalog Bot (Free / Instant)</option>
                    <option value="gemini">Google Gemini AI (Recommended)</option>
                    <option value="openai">OpenAI ChatGPT</option>
                  </select>
                </div>
                {aiProvider !== 'builtin' && (
                  <div className="form-group">
                    <label>Model (Optional)</label>
                    <input
                      type="text"
                      value={aiModel}
                      onChange={e => setAiModel(e.target.value)}
                      placeholder={aiProvider === 'gemini' ? 'gemini-2.0-flash' : 'gpt-4o-mini'}
                      className="invoice-input"
                    />
                  </div>
                )}
              </div>

              {aiProvider !== 'builtin' && (
                <div className="form-group" style={{ marginTop: '0.65rem' }}>
                  <label>{aiProvider === 'gemini' ? 'Google Gemini API Key' : 'OpenAI API Key'}</label>
                  <input
                    type="password"
                    value={aiApiKey}
                    onChange={e => setAiApiKey(e.target.value)}
                    placeholder={aiProvider === 'gemini' ? 'AIza...' : 'sk-...'}
                    className="invoice-input"
                  />
                </div>
              )}

              <div className="form-group" style={{ marginTop: '0.65rem' }}>
                <label>Business Instructions / FAQ for AI Bot (Warranty, Delivery, GST rules)</label>
                <textarea
                  rows={3}
                  value={aiSystemPrompt}
                  onChange={e => setAiSystemPrompt(e.target.value)}
                  placeholder="e.g. We supply V-6 & V-4 submersible pumps Ex-Factory Rajkot. 1 year warranty on motor. GST 18% extra."
                  className="invoice-input"
                />
              </div>

              <div className="webhook-section-block" style={{ marginTop: '0.9rem', paddingTop: '0.9rem' }}>
                <h4>Custom Shop Keywords &amp; Auto-Replies</h4>
                <p className="help-text">
                  Add your own words (e.g. <code>UPI, PAY</code>, <code>WARRANTY</code>, <code>KHATA</code>, <code>ADDRESS</code>) so customers get instant custom replies or trigger bills/catalogs.
                </p>

                <div className="form-grid-2" style={{ gap: '0.5rem' }}>
                  <input
                    type="text"
                    value={newKwTrigger}
                    onChange={e => setNewKwTrigger(e.target.value)}
                    placeholder="Keyword(s) e.g. UPI, PAY, QR"
                    className="invoice-input"
                  />
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <select
                      value={newKwMatchType}
                      onChange={e => setNewKwMatchType(e.target.value as 'exact' | 'contains')}
                      className="invoice-input"
                    >
                      <option value="exact">Exact Word</option>
                      <option value="contains">Contains Word</option>
                    </select>
                    <select
                      value={newKwAction}
                      onChange={e =>
                        setNewKwAction(
                          e.target.value as 'custom_text' | 'bill_lookup' | 'catalog' | 'confirm_quote',
                        )
                      }
                      className="invoice-input"
                    >
                      <option value="custom_text">Send Custom Reply</option>
                      <option value="bill_lookup">Send Latest Bill &amp; PDF</option>
                      <option value="catalog">Send Product Price List</option>
                      <option value="confirm_quote">Confirm Open Quotation</option>
                    </select>
                  </div>
                </div>

                {newKwAction === 'custom_text' && (
                  <textarea
                    rows={2}
                    value={newKwReply}
                    onChange={e => setNewKwReply(e.target.value)}
                    placeholder="Reply message when customer sends this keyword (e.g. UPI ID: shop@okaxis — send screenshot after payment)"
                    className="invoice-input"
                    style={{ marginTop: '0.5rem' }}
                  />
                )}

                <div style={{ marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={loading || !newKwTrigger.trim() || (newKwAction === 'custom_text' && !newKwReply.trim())}
                    onClick={async () => {
                      const nextRule: CustomBotKeywordRule = {
                        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        keyword: newKwTrigger.trim(),
                        matchType: newKwMatchType,
                        action: newKwAction,
                        replyText: newKwReply.trim() || undefined,
                        enabled: true,
                      };
                      const nextList = [...customKeywords, nextRule];
                      setCustomKeywords(nextList);
                      setNewKwTrigger('');
                      setNewKwReply('');
                      try {
                        await invoiceApi.updateProfile({ customKeywords: nextList });
                        toast.success('Keyword Added', `"${nextRule.keyword}" is now active on WhatsApp.`);
                      } catch (err: any) {
                        toast.error('Save Failed', err.message || 'Could not save keyword');
                      }
                    }}
                  >
                    <Plus size={14} /> Add Custom Keyword
                  </button>
                </div>

                {customKeywords.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.75rem' }}>
                    {customKeywords.map(rule => (
                      <div
                        key={rule.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          padding: '0.55rem 0.75rem',
                          border: '1px solid var(--border)',
                          borderRadius: '8px',
                          background: 'var(--bg-light)',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                            <code>{rule.keyword}</code>{' '}
                            <span style={{ fontWeight: 400, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              ({rule.matchType} → {rule.action.replace('_', ' ')})
                            </span>
                          </div>
                          {rule.replyText && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                              {rule.replyText}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn-icon-danger"
                          title="Delete keyword"
                          onClick={async () => {
                            const nextList = customKeywords.filter(r => r.id !== rule.id);
                            setCustomKeywords(nextList);
                            await invoiceApi.updateProfile({ customKeywords: nextList }).catch(() => {});
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="copy-url-row" style={{ marginTop: '0.75rem' }}>
                <input
                  type="text"
                  value={aiTestInput}
                  onChange={e => setAiTestInput(e.target.value)}
                  placeholder="Test customer message (e.g. 5 HP pump price?)"
                  className="invoice-input"
                />
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={loading || !aiTestInput.trim()}
                  onClick={async () => {
                    try {
                      setLoading(true);
                      const res = await invoiceApi.testAiBot(aiTestInput.trim());
                      setAiTestReply({
                        text: res.replyText || `[Action triggered: ${res.action}]`,
                        provider: res.providerUsed,
                      });
                    } catch (err: any) {
                      toast.error('AI Test Failed', err.message || 'Could not test AI bot');
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  <Bot size={14} /> Test AI Reply
                </button>
              </div>
              {aiTestReply && (
                <div className="bot-commands-box" style={{ marginTop: '0.65rem', whiteSpace: 'pre-wrap' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--primary-text)' }}>
                    Preview Reply ({aiTestReply.provider}):
                  </div>
                  <div style={{ fontSize: '0.85rem' }}>{aiTestReply.text}</div>
                </div>
              )}
            </div>

            <div className="webhook-section-block">
              <h4>WhatsApp Channel Mode (QR-Scan vs Official Meta Cloud API)</h4>
              <p className="help-text">
                Choose <strong>QR-Scan Session</strong> (free WhatsApp Web + AI Bot) or{' '}
                <strong>Official Meta Cloud API</strong> (EPFO-style &quot;See all options&quot; List Menu &amp; Reply Buttons).
              </p>
              <div className="doc-type-toggle" style={{ marginBottom: '0.85rem' }}>
                <button
                  type="button"
                  className={`doc-type-btn ${whatsappProvider === 'qr_session' ? 'active' : ''}`}
                  onClick={() => setWhatsappProvider('qr_session')}
                >
                  QR-Scan Session (Baileys + AI Bot)
                </button>
                <button
                  type="button"
                  className={`doc-type-btn ${whatsappProvider === 'meta_cloud' ? 'active' : ''}`}
                  onClick={() => setWhatsappProvider('meta_cloud')}
                >
                  Official Meta Cloud API (EPFO List Menu)
                </button>
              </div>

              {whatsappProvider === 'meta_cloud' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.5rem' }}>
                  <div className="form-grid-2">
                    <div className="form-group">
                      <label>Meta Phone Number ID</label>
                      <input
                        type="text"
                        value={metaPhoneNumberId}
                        onChange={e => setMetaPhoneNumberId(e.target.value)}
                        placeholder="e.g. 123456789012345"
                        className="invoice-input"
                      />
                    </div>
                    <div className="form-group">
                      <label>WhatsApp Business Account ID (Optional)</label>
                      <input
                        type="text"
                        value={metaWabaId}
                        onChange={e => setMetaWabaId(e.target.value)}
                        placeholder="e.g. 987654321098765"
                        className="invoice-input"
                      />
                    </div>
                  </div>
                  <div className="form-grid-2">
                    <div className="form-group">
                      <label>Meta Permanent Access Token</label>
                      <input
                        type="password"
                        value={metaAccessToken}
                        onChange={e => setMetaAccessToken(e.target.value)}
                        placeholder="EAA..."
                        className="invoice-input"
                      />
                    </div>
                    <div className="form-group">
                      <label>Meta Webhook Verify Token</label>
                      <input
                        type="text"
                        value={metaVerifyToken}
                        onChange={e => setMetaVerifyToken(e.target.value)}
                        placeholder="bf_meta_..."
                        className="invoice-input"
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Meta Webhook Callback URL (Paste in Meta Developer App)</label>
                    <div className="copy-url-row">
                      <input
                        type="text"
                        readOnly
                        value={`${window.location.origin}/api/invoice/meta/webhook/${encodeURIComponent(profile?.ownerApiKeyId || 'legacy-admin')}`}
                        className="invoice-input"
                      />
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => {
                          const url = `${window.location.origin}/api/invoice/meta/webhook/${encodeURIComponent(profile?.ownerApiKeyId || 'legacy-admin')}`;
                          void navigator.clipboard?.writeText(url);
                          toast.success('Copied', 'Meta webhook callback URL copied');
                        }}
                      >
                        <Copy size={14} /> Copy URL
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="webhook-section-block">
              <h4>Incoming Auto-Order Webhook (Website / Google Forms / Shopify)</h4>
              <p className="help-text">
                POST JSON orders here to automatically save the customer, generate PDF, and dispatch on WhatsApp.
              </p>
              <div className="copy-url-row">
                <input type="text" readOnly value={incomingWebhookUrl} className="invoice-input" />
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(incomingWebhookUrl);
                    toast.success('Copied', 'Incoming webhook URL copied');
                  }}
                >
                  <Copy size={14} /> Copy URL
                </button>
              </div>

              <div className="form-grid-2" style={{ marginTop: '0.85rem' }}>
                <div className="form-group">
                  <label>Incoming Secret Header (X-BillFlow-Secret)</label>
                  <input
                    type="text"
                    value={incomingWebhookSecret}
                    onChange={e => setIncomingWebhookSecret(e.target.value)}
                    placeholder="bf_wh_..."
                    className="invoice-input"
                  />
                </div>
                <div className="form-group" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleTestIncomingOrder}
                    disabled={loading}
                  >
                    <Webhook size={15} /> Test Auto-Order Webhook
                  </button>
                </div>
              </div>
            </div>

            <div className="webhook-section-block">
              <h4>Outgoing Webhook (Google Sheets / n8n / Tally / Zapier)</h4>
              <p className="help-text">
                Fires JSON events on <code>invoice.created</code>, <code>invoice.sent</code>, <code>invoice.paid</code>,{' '}
                <code>invoice.payment_proof</code>, and <code>quotation.converted</code>.
              </p>
              <div className="form-grid-2">
                <div className="form-group">
                  <label>Outgoing Webhook URL</label>
                  <input
                    type="url"
                    value={outgoingWebhookUrl}
                    onChange={e => setOutgoingWebhookUrl(e.target.value)}
                    placeholder="https://your-n8n-or-sheets-script.com/webhook"
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>Signing Secret (Optional HMAC SHA-256)</label>
                  <input
                    type="text"
                    value={outgoingWebhookSecret}
                    onChange={e => setOutgoingWebhookSecret(e.target.value)}
                    placeholder="Optional secret key"
                    className="invoice-input"
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label>Owner WhatsApp Alert Number (Optional)</label>
                  <input
                    type="text"
                    value={ownerPhone}
                    onChange={e => setOwnerPhone(e.target.value)}
                    placeholder="e.g. 919876543210"
                    className="invoice-input"
                  />
                </div>
                <div className="form-group" style={{ justifyContent: 'flex-end' }}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={notifyOwnerOnEvents}
                      onChange={e => setNotifyOwnerOnEvents(e.target.checked)}
                    />
                    <span>Notify owner on new orders & payment screenshots</span>
                  </label>
                </div>
              </div>

              <div className="actions-cluster" style={{ marginTop: '0.75rem' }}>
                <button type="submit" disabled={loading} className="btn-primary">
                  Save Bot & Webhook Settings
                </button>
                <button
                  type="button"
                  disabled={loading || !outgoingWebhookUrl}
                  onClick={handleTestOutgoingWebhook}
                  className="btn-secondary"
                >
                  Test Outgoing Webhook
                </button>
              </div>
            </div>
          </form>

          <div className="side-form-card">
            <div className="label-action-row" style={{ marginBottom: '1rem' }}>
              <h4 style={{ margin: 0 }}>Live Webhook & Bot Activity</h4>
              <button type="button" className="btn-secondary btn-sm" onClick={() => void refreshData(true)}>
                <RefreshCw size={13} />
              </button>
            </div>
            {webhookLogs.length === 0 ? (
              <p className="empty-note">
                No activity yet. Send an invoice, ask a customer to reply BILL, or test a webhook to see live events.
              </p>
            ) : (
              <div className="activity-feed">
                {webhookLogs.map(log => (
                  <div key={log.id} className={`activity-item ${log.status}`}>
                    <div className="activity-top">
                      <span className="activity-type">{log.type.replace('_', ' ')}</span>
                      <span className="activity-time">{formatShortTime(log.timestamp)}</span>
                    </div>
                    <div className="activity-title">{log.title}</div>
                    <div className="activity-details">{log.details}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 6A: PDF TEMPLATES & BRAND STUDIO ───────────────── */}
      {activeTab === 'pdf_templates' && (
        <div className="pdf-studio-layout">
          <form
            className="invoice-form-card pdf-studio-controls"
            onSubmit={async e => {
              e.preventDefault();
              try {
                setLoading(true);
                const updated = await invoiceApi.updateProfile({
                  pdfTemplate,
                  pdfAccentColor,
                  upiId: upiId.trim() || undefined,
                  upiPayeeName: upiPayeeName.trim() || undefined,
                  showUpiQr,
                  bankDetails: bankDetails.trim() || undefined,
                  signatoryLabel: signatoryLabel.trim() || 'Authorized Signatory',
                });
                setProfile(updated);
                toast.success('PDF Design Saved', 'All new invoices & WhatsApp bot PDFs will use this template.');
                setMessage({ type: 'success', text: 'PDF template & branding saved successfully!' });
              } catch (err: any) {
                setMessage({ type: 'error', text: err.message || 'Failed to save PDF template settings' });
              } finally {
                setLoading(false);
              }
            }}
          >
            <div className="form-section-header">
              <h3>Choose PDF Layout &amp; Branding</h3>
              <p className="section-subtext">
                Pick a template style and accent color that matches your shop logo. Changes apply to all new invoices, quotations, and WhatsApp bot PDFs.
              </p>
            </div>

            <div className="pdf-subsection">
              <label className="pdf-subsection-label">1. Select Bill Template</label>
              <div className="pdf-template-grid">
                {PDF_TEMPLATE_OPTIONS.map(tpl => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setPdfTemplate(tpl.id)}
                    className={`pdf-template-card ${pdfTemplate === tpl.id ? 'active' : ''}`}
                  >
                    <div className="pdf-template-card-head">
                      <strong>{tpl.name}</strong>
                      <span className="pdf-template-badge">{tpl.badge}</span>
                    </div>
                    <p>{tpl.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="pdf-subsection">
              <label className="pdf-subsection-label">2. Brand Accent Color</label>
              <div className="pdf-color-row">
                {PDF_COLOR_PRESETS.map(c => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setPdfAccentColor(c.hex)}
                    className={`pdf-color-chip ${pdfAccentColor.toLowerCase() === c.hex.toLowerCase() ? 'active' : ''}`}
                    title={`${c.name} (${c.hex})`}
                  >
                    <span className="pdf-color-swatch" style={{ backgroundColor: c.hex }} />
                    <span>{c.name}</span>
                  </button>
                ))}
                <label className="pdf-color-custom" title="Pick custom hex color">
                  <input
                    type="color"
                    value={pdfAccentColor}
                    onChange={e => setPdfAccentColor(e.target.value)}
                  />
                  <span>{pdfAccentColor.toUpperCase()}</span>
                </label>
              </div>
            </div>

            <div className="pdf-subsection">
              <label className="pdf-subsection-label">3. UPI Payment QR &amp; Bank Details</label>
              <div className="form-grid-2">
                <div className="form-group">
                  <label>UPI ID (for Scan &amp; Pay QR on PDF)</label>
                  <input
                    type="text"
                    placeholder="e.g. kalathiyatech@okicici"
                    value={upiId}
                    onChange={e => setUpiId(e.target.value)}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>UPI Payee / Shop Name</label>
                  <input
                    type="text"
                    placeholder={profName || 'e.g. Kalathiya Tech Solutions'}
                    value={upiPayeeName}
                    onChange={e => setUpiPayeeName(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>

              <label className="checkbox-label" style={{ marginBottom: '0.85rem' }}>
                <input
                  type="checkbox"
                  checked={showUpiQr}
                  onChange={e => setShowUpiQr(e.target.checked)}
                />
                <span>Show dynamic UPI Payment QR Code on unpaid invoice PDFs</span>
              </label>

              <div className="form-grid-2">
                <div className="form-group">
                  <label>Bank Details (Optional, printed on PDF)</label>
                  <textarea
                    rows={3}
                    placeholder={'Bank: HDFC Bank\nA/C: 50200012345678\nIFSC: HDFC0001234'}
                    value={bankDetails}
                    onChange={e => setBankDetails(e.target.value)}
                    className="invoice-textarea"
                  />
                </div>
                <div className="form-group">
                  <label>Authorized Signatory Label</label>
                  <input
                    type="text"
                    placeholder="Authorized Signatory"
                    value={signatoryLabel}
                    onChange={e => setSignatoryLabel(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>
            </div>

            <div className="pdf-studio-actions">
              <button type="submit" disabled={loading} className="btn-primary">
                <Palette size={16} /> Save PDF Design
              </button>
              <button
                type="button"
                disabled={pdfPreviewLoading}
                className="btn-secondary"
                onClick={async () => {
                  try {
                    setPdfPreviewLoading(true);
                    const blob = await invoiceApi.previewSamplePdf({
                      pdfTemplate,
                      pdfAccentColor,
                      upiId: upiId.trim() || undefined,
                      upiPayeeName: upiPayeeName.trim() || undefined,
                      showUpiQr,
                      bankDetails: bankDetails.trim() || undefined,
                      signatoryLabel: signatoryLabel.trim() || 'Authorized Signatory',
                      documentType: previewDocType,
                      markPaid: previewPaid,
                    });
                    const url = URL.createObjectURL(blob);
                    window.open(url, '_blank', 'noopener,noreferrer');
                    setTimeout(() => URL.revokeObjectURL(url), 60000);
                  } catch (err: any) {
                    toast.error('Preview Failed', err.message || 'Could not generate sample PDF');
                  } finally {
                    setPdfPreviewLoading(false);
                  }
                }}
              >
                <Download size={16} /> {pdfPreviewLoading ? 'Generating...' : 'Open Real Sample PDF'}
              </button>
            </div>
          </form>

          {/* Live Interactive Paper Preview */}
          <div className="invoice-form-card pdf-live-preview-panel">
            <div className="pdf-preview-toolbar">
              <strong>Live PDF Preview</strong>
              <div className="pdf-preview-toggles">
                <button
                  type="button"
                  className={`filter-pill-btn ${previewDocType === 'invoice' ? 'active' : ''}`}
                  onClick={() => setPreviewDocType('invoice')}
                >
                  Invoice
                </button>
                <button
                  type="button"
                  className={`filter-pill-btn ${previewDocType === 'quotation' ? 'active' : ''}`}
                  onClick={() => {
                    setPreviewDocType('quotation');
                    setPreviewPaid(false);
                  }}
                >
                  Quotation
                </button>
                {previewDocType === 'invoice' && (
                  <label className="pdf-paid-toggle">
                    <input
                      type="checkbox"
                      checked={previewPaid}
                      onChange={e => setPreviewPaid(e.target.checked)}
                    />
                    <span>PAID Stamp</span>
                  </label>
                )}
              </div>
            </div>

            <div className={`pdf-paper-sheet tpl-${pdfTemplate}`}>
              {pdfTemplate !== 'technical_quote' && (
                <div className="paper-accent-bar" style={{ backgroundColor: pdfAccentColor }} />
              )}

              <div
                className={`paper-header ${pdfTemplate === 'technical_quote' ? 'dark-header' : ''} ${pdfTemplate === 'compact_receipt' ? 'centered-header' : ''}`}
                style={pdfTemplate === 'technical_quote' ? { borderLeft: `5px solid ${pdfAccentColor}` } : undefined}
              >
                <div className="paper-brand">
                  {profLogo && <img src={profLogo} alt="Logo" className="paper-logo" />}
                  <div>
                    <div className="paper-shop-name">{profName || 'Kalathiya Tech Solutions'}</div>
                    <div className="paper-shop-meta">
                      {profAddress || 'Surat, Gujarat'} • {profPhone || '+91 9876543210'}
                    </div>
                    {profTaxId && <div className="paper-shop-meta">GSTIN: {profTaxId}</div>}
                  </div>
                </div>
                <div className="paper-doc-meta">
                  <div
                    className="paper-doc-title"
                    style={{ color: pdfTemplate === 'technical_quote' ? '#FFFFFF' : pdfAccentColor }}
                  >
                    {previewDocType === 'quotation'
                      ? 'QUOTATION'
                      : pdfTemplate === 'classic_gst'
                        ? 'TAX INVOICE'
                        : 'INVOICE'}
                  </div>
                  <div className="paper-doc-num">
                    #{profPrefix || 'INV-'}
                    {previewDocType === 'quotation' ? 'QT-1042' : '1042'}
                  </div>
                  <div className="paper-doc-date">Date: 2026-12-17</div>
                </div>
                {previewPaid && previewDocType === 'invoice' && <div className="paper-paid-stamp">PAID</div>}
              </div>

              <div className="paper-bill-to">
                <span className="paper-label" style={{ color: pdfAccentColor }}>
                  {previewDocType === 'quotation' ? 'QUOTATION FOR' : 'BILL TO'}
                </span>
                <strong>Rameshbhai Patel</strong>
                <span>WhatsApp: +919876543210 • Adajan, Surat</span>
              </div>

              <table className="paper-table">
                <thead>
                  <tr
                    style={{
                      backgroundColor:
                        pdfTemplate === 'modern_minimal' || pdfTemplate === 'compact_receipt'
                          ? `${pdfAccentColor}1A`
                          : pdfAccentColor,
                      color:
                        pdfTemplate === 'modern_minimal' || pdfTemplate === 'compact_receipt'
                          ? pdfAccentColor
                          : '#FFFFFF',
                    }}
                  >
                    <th>#</th>
                    <th>{pdfTemplate === 'technical_quote' ? 'Model / Specs' : 'Item'}</th>
                    <th>Qty</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>1</td>
                    <td>TSP-80 Submersible Pump Set (5.00 HP / 6 Stg)</td>
                    <td>1</td>
                    <td style={{ textAlign: 'right' }}>{currencySymbol}31,900.00</td>
                  </tr>
                  <tr>
                    <td>2</td>
                    <td>Control Panel + Copper Cable Kit (30m)</td>
                    <td>2</td>
                    <td style={{ textAlign: 'right' }}>{currencySymbol}4,900.00</td>
                  </tr>
                </tbody>
              </table>

              <div className="paper-bottom-grid">
                <div className="paper-left-extras">
                  {showUpiQr && upiId.trim() && previewDocType === 'invoice' && !previewPaid && (
                    <div className="paper-upi-box">
                      <QrCode size={42} style={{ color: pdfAccentColor }} />
                      <div>
                        <strong style={{ color: pdfAccentColor }}>SCAN &amp; PAY UPI</strong>
                        <span>{upiId}</span>
                        <span>Pay {currencySymbol}42,480.00</span>
                      </div>
                    </div>
                  )}
                  {bankDetails.trim() && (
                    <div className="paper-bank-box">
                      <strong>BANK DETAILS</strong>
                      <pre>{bankDetails.trim()}</pre>
                    </div>
                  )}
                </div>

                <div className="paper-totals">
                  <div>
                    <span>Subtotal</span>
                    <span>{currencySymbol}36,800.00</span>
                  </div>
                  <div>
                    <span>Discount</span>
                    <span>-{currencySymbol}800.00</span>
                  </div>
                  <div>
                    <span>GST (18%)</span>
                    <span>{currencySymbol}6,480.00</span>
                  </div>
                  <div className="paper-grand-total" style={{ backgroundColor: `${pdfAccentColor}18`, color: '#0F172A' }}>
                    <span>Grand Total</span>
                    <span>{currencySymbol}42,480.00</span>
                  </div>
                </div>
              </div>

              <div className="paper-footer">
                <span>For {profName || 'Kalathiya Tech Solutions'}</span>
                <span>{signatoryLabel || 'Authorized Signatory'}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 6: BUSINESS PROFILE ────────────────────────────── */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="invoice-form-card">
          <div className="form-section-header">
            <h3>Business Branding & PDF Details</h3>
            <p className="section-subtext">These details and logo will appear at the top of every generated PDF invoice.</p>
          </div>

          <div className="logo-upload-wrapper">
            <div className="logo-preview-box">
              {profLogo ? (
                <img src={profLogo} alt="Logo" className="logo-preview-img" />
              ) : (
                <div className="no-logo-placeholder">No Logo Uploaded</div>
              )}
            </div>
            <div className="logo-upload-controls">
              <label className="btn-secondary btn-sm file-input-label">
                Upload Logo Image
                <input type="file" accept="image/*" onChange={handleLogoUpload} style={{ display: 'none' }} />
              </label>
              {profLogo && (
                <button type="button" onClick={() => setProfLogo('')} className="btn-danger btn-sm">
                  Remove Logo
                </button>
              )}
              <span className="help-text">PNG, JPG or WebP recommended (approx. 200x200 px).</span>
            </div>
          </div>

          <div className="form-grid-3">
            <div className="form-group">
              <label>Business / Company Name *</label>
              <input
                type="text"
                placeholder="e.g. Darshan Enterprises"
                value={profName}
                onChange={e => setProfName(e.target.value)}
                required
                className="invoice-input"
              />
            </div>

            <div className="form-group">
              <label>Business Phone</label>
              <input
                type="text"
                placeholder="e.g. +91 98765 43210"
                value={profPhone}
                onChange={e => setProfPhone(e.target.value)}
                className="invoice-input"
              />
            </div>

            <div className="form-group">
              <label>Business Email</label>
              <input
                type="email"
                placeholder="info@business.com"
                value={profEmail}
                onChange={e => setProfEmail(e.target.value)}
                className="invoice-input"
              />
            </div>
          </div>

          <div className="form-grid-3">
            <div className="form-group">
              <label>Address</label>
              <input
                type="text"
                placeholder="Business address..."
                value={profAddress}
                onChange={e => setProfAddress(e.target.value)}
                className="invoice-input"
              />
            </div>

            <div className="form-group">
              <label>GSTIN / Tax ID</label>
              <input
                type="text"
                placeholder="24AAAAA0000A1Z5"
                value={profTaxId}
                onChange={e => setProfTaxId(e.target.value)}
                className="invoice-input"
              />
            </div>

            <div className="form-group">
              <label>Currency Symbol</label>
              <input
                type="text"
                placeholder="Rs. or ₹ or $"
                value={profCurrency}
                onChange={e => setProfCurrency(e.target.value)}
                className="invoice-input"
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label>Invoice Prefix</label>
              <input
                type="text"
                placeholder="INV-"
                value={profPrefix}
                onChange={e => setProfPrefix(e.target.value)}
                className="invoice-input"
              />
            </div>

            <div className="form-group">
              <label>Terms & Conditions / Footer Note</label>
              <input
                type="text"
                placeholder="Payment due within 7 days. Thank you!"
                value={profTerms}
                onChange={e => setProfTerms(e.target.value)}
                className="invoice-input"
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className="btn-primary" style={{ marginTop: '1rem' }}>
            Save Business Profile
          </button>
        </form>
      )}

      {/* Quick Add New Customer Modal */}
      {showQuickCustomerModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowQuickCustomerModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Add New Customer"
        >
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Add New Customer</h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setShowQuickCustomerModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleQuickCreateCustomer}>
              <div className="modal-body">
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label>Customer Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. Rahul Sharma"
                    value={quickCustName}
                    onChange={e => setQuickCustName(e.target.value)}
                    required
                    autoFocus
                    className="invoice-input"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label>WhatsApp Number * (with country code)</label>
                  <input
                    type="text"
                    placeholder="e.g. 919876543210"
                    value={quickCustPhone}
                    onChange={e => setQuickCustPhone(e.target.value)}
                    required
                    className="invoice-input"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label>Address (Optional)</label>
                  <input
                    type="text"
                    placeholder="Customer billing address"
                    value={quickCustAddress}
                    onChange={e => setQuickCustAddress(e.target.value)}
                    className="invoice-input"
                  />
                </div>
                <div className="form-group">
                  <label>GSTIN / Tax ID (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. 24ABCDE1234F1Z5"
                    value={quickCustTaxId}
                    onChange={e => setQuickCustTaxId(e.target.value)}
                    className="invoice-input"
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowQuickCustomerModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="btn-primary">
                  <UserPlus size={16} /> Save & Select Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* WhatsApp Unregistered Number Warning Popup */}
      {unregisteredAlert && (
        <div
          className="modal-overlay"
          onClick={() => setUnregisteredAlert(null)}
          role="dialog"
          aria-modal="true"
          aria-label="WhatsApp Number Verification"
        >
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="wa-warning-title">
                <AlertTriangle size={20} className="wa-warning-icon" />
                {unregisteredAlert.reason === 'no_session' ? 'WhatsApp Not Connected' : 'Number Not on WhatsApp'}
              </h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setUnregisteredAlert(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="wa-warning-box">
                <p className="wa-warning-main">{unregisteredAlert.message}</p>
                {unregisteredAlert.reason !== 'no_session' && (
                  <p className="wa-warning-hint">
                    Please verify the WhatsApp number and make sure the country code (e.g. <strong>91</strong> for India) is correct. Invoice has not been created yet.
                  </p>
                )}
              </div>
            </div>
            <div className="modal-footer wa-warning-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  setUnregisteredAlert(null);
                  await executeCreateInvoice(false);
                }}
              >
                Create Invoice Only (Skip WhatsApp)
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setUnregisteredAlert(null);
                  setTimeout(() => {
                    phoneInputRef.current?.focus();
                    phoneInputRef.current?.select();
                  }, 50);
                }}
              >
                Edit Phone Number
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Screenshot Verification Modal */}
      {reviewProofInvoice && (
        <div
          className="modal-overlay"
          onClick={() => setReviewProofInvoice(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Review Payment Proof"
        >
          <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                Verify Payment — #{reviewProofInvoice.invoiceNumber}
              </h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setReviewProofInvoice(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="proof-meta-grid">
                <div>
                  <span className="proof-meta-label">Customer</span>
                  <strong>{reviewProofInvoice.customerName}</strong>
                </div>
                <div>
                  <span className="proof-meta-label">Amount Due</span>
                  <strong>
                    {currencySymbol}
                    {reviewProofInvoice.grandTotal.toFixed(2)}
                  </strong>
                </div>
                <div>
                  <span className="proof-meta-label">WhatsApp</span>
                  <strong>+{reviewProofInvoice.customerPhone}</strong>
                </div>
              </div>

              {reviewProofInvoice.paymentProofNote && (
                <p className="proof-note-text">Note: {reviewProofInvoice.paymentProofNote}</p>
              )}

              <div className="proof-image-frame">
                <img
                  src={invoiceApi.getProofUrl(reviewProofInvoice.id)}
                  alt="Customer Payment Screenshot"
                  className="proof-preview-img"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn-secondary"
                disabled={loading}
                onClick={() => void handleRejectPayment(reviewProofInvoice.id)}
              >
                Reject Screenshot
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={loading}
                onClick={() => void handleApprovePayment(reviewProofInvoice.id)}
              >
                <BadgeCheck size={16} /> Approve & Send PAID Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

