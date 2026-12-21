import { useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Users,
  Send,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
  Eye,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { ModuleGuide } from '../components/ModuleGuide';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useToastActions } from '../hooks/useToast';
import {
  invoiceApi,
  type BusinessProfile,
  type CampaignRecipient,
  type Customer,
  type InvoiceCampaign,
} from '../services/invoiceApi';
import './Campaigns.css';

export function Campaigns() {
  useDocumentTitle('Campaigns & Ads');
  const toast = useToastActions();

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [campaigns, setCampaigns] = useState<InvoiceCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Audience filters
  const [cityFilter, setCityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<Set<string>>(new Set());
  const [bulkCsvText, setBulkCsvText] = useState('');

  // Composer state
  const [campaignName, setCampaignName] = useState('');
  const [messageTemplate, setMessageTemplate] = useState(
    'Namaste {{name}} ji,\n\n{{business}} ki taraf se update: hum {{city}} me visit kar rahe hain. Appointment ya booking ke liye isi WhatsApp par reply karein!',
  );
  const [mediaBase64, setMediaBase64] = useState<string | null>(null);
  const [mediaFilename, setMediaFilename] = useState<string | null>(null);
  const [mediaMimeType, setMediaMimeType] = useState<string | null>(null);
  const [delayMinSec, setDelayMinSec] = useState(5);
  const [delayMaxSec, setDelayMaxSec] = useState(10);

  // Delivery report modal
  const [inspectCampaign, setInspectCampaign] = useState<InvoiceCampaign | null>(null);

  const loadAll = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [custs, prof, camps] = await Promise.all([
        invoiceApi.getCustomers(),
        invoiceApi.getProfile(),
        invoiceApi.getCampaigns(),
      ]);
      setCustomers(custs);
      setProfile(prof);
      setCampaigns(camps);
    } catch (err: any) {
      if (!silent) toast.error('Load Failed', err.message || 'Could not load campaigns');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const hasRunningCampaign = campaigns.some(c => c.status === 'running');
  useEffect(() => {
    if (!hasRunningCampaign) return;
    const timer = setInterval(() => {
      void invoiceApi.getCampaigns().then(setCampaigns).catch(() => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [hasRunningCampaign]);

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) {
      if (c.city?.trim()) set.add(c.city.trim());
    }
    return Array.from(set).sort();
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    return customers.filter(c => {
      if (cityFilter !== 'all' && (c.city || '').trim() !== cityFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return `${c.name} ${c.phone} ${c.city || ''} ${c.tags || ''} ${c.address || ''}`.toLowerCase().includes(q);
    });
  }, [customers, cityFilter, searchQuery]);

  const parsedBulkRecipients = useMemo(() => {
    const rows: Array<{ name: string; phone: string; city?: string }> = [];
    for (const rawLine of bulkCsvText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split(/[,\t|]/).map(s => s.trim());
      if (parts.length === 1) {
        const digits = parts[0].replace(/[^0-9]/g, '');
        if (digits.length >= 8) rows.push({ name: 'Customer', phone: digits });
      } else {
        const firstDigits = parts[0].replace(/[^0-9]/g, '');
        const secondDigits = (parts[1] || '').replace(/[^0-9]/g, '');
        if (secondDigits.length >= 8) {
          rows.push({ name: parts[0] || 'Customer', phone: secondDigits, city: parts[2] || undefined });
        } else if (firstDigits.length >= 8) {
          rows.push({ name: parts[1] || 'Customer', phone: firstDigits, city: parts[2] || undefined });
        }
      }
    }
    return rows;
  }, [bulkCsvText]);

  const combinedRecipients = useMemo(() => {
    const map = new Map<string, { name: string; phone: string; city?: string }>();
    for (const c of customers) {
      if (!selectedCustomerIds.has(c.id)) continue;
      const digits = c.phone.replace(/[^0-9]/g, '');
      if (digits.length >= 8) {
        map.set(digits, { name: c.name, phone: digits, city: c.city || undefined });
      }
    }
    for (const b of parsedBulkRecipients) {
      if (!map.has(b.phone)) {
        map.set(b.phone, b);
      }
    }
    return Array.from(map.values());
  }, [customers, selectedCustomerIds, parsedBulkRecipients]);

  const toggleCustomer = (id: string) => {
    setSelectedCustomerIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedCustomerIds(prev => {
      const next = new Set(prev);
      for (const c of filteredCustomers) next.add(c.id);
      return next;
    });
  };

  const clearSelection = () => setSelectedCustomerIds(new Set());

  const insertVariable = (token: string) => {
    setMessageTemplate(prev => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') || !prev ? '' : ' '}${token}`);
  };

  const handleMediaUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error('File too large', 'Please select an image or PDF under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMediaBase64(reader.result);
        setMediaFilename(file.name);
        setMediaMimeType(file.type || 'image/jpeg');
      }
    };
    reader.readAsDataURL(file);
  };

  const sampleRecipient = combinedRecipients[0] || {
    name: 'Rameshbhai Patel',
    phone: '919876543210',
    city: cityFilter !== 'all' ? cityFilter : 'Ahmedabad',
  };
  const previewText = messageTemplate
    .replace(/\{\{\s*name\s*\}\}/gi, sampleRecipient.name)
    .replace(/\{\{\s*city\s*\}\}/gi, sampleRecipient.city || 'your city')
    .replace(/\{\{\s*phone\s*\}\}/gi, sampleRecipient.phone)
    .replace(/\{\{\s*business\s*\}\}/gi, profile?.name || 'Our Business');

  const submitCampaign = async (startImmediately: boolean) => {
    if (!campaignName.trim()) {
      toast.warning('Campaign Name Required', 'Please enter a title like "Ahmedabad Visit - Dec 25".');
      return;
    }
    if (combinedRecipients.length === 0) {
      toast.warning('No Recipients Selected', 'Select customers or paste phone numbers first.');
      return;
    }
    if (!messageTemplate.trim()) {
      toast.warning('Message Required', 'Please write your campaign message.');
      return;
    }
    try {
      setSubmitting(true);
      const created = await invoiceApi.createCampaign({
        name: campaignName.trim(),
        messageTemplate: messageTemplate.trim(),
        mediaBase64: mediaBase64 || undefined,
        mediaFilename: mediaFilename || undefined,
        mediaMimeType: mediaMimeType || undefined,
        recipients: combinedRecipients,
        delayMinSec,
        delayMaxSec,
        startImmediately,
      });
      setCampaigns(prev => [created, ...prev]);
      setCampaignName('');
      toast.success(
        startImmediately ? 'Campaign Started!' : 'Campaign Saved as Draft',
        `${created.totalCount} recipients queued (${delayMinSec}–${delayMaxSec}s safe delay).`,
      );
    } catch (err: any) {
      toast.error('Campaign Error', err.message || 'Could not create campaign');
    } finally {
      setSubmitting(false);
    }
  };

  const inspectRecipients: CampaignRecipient[] = useMemo(() => {
    if (!inspectCampaign) return [];
    try {
      return JSON.parse(inspectCampaign.recipientsJson || '[]');
    } catch {
      return [];
    }
  }, [inspectCampaign]);

  return (
    <div className="campaigns-page">
      <PageHeader
        title="WhatsApp Campaigns & Personalized Ads"
        subtitle="Send personalized visit alerts, offers, flyers, and updates to city-wise customer lists with built-in anti-ban delay."
      />
      <ModuleGuide moduleId="campaigns" />

      <div className="campaigns-grid">
        {/* Left: Audience Builder */}
        <section className="campaigns-card">
          <div className="campaigns-card-head">
            <h3>
              <Users size={18} /> 1. Select Audience ({combinedRecipients.length} selected)
            </h3>
            <div className="campaigns-head-actions">
              <button type="button" className="btn-link-sm" onClick={selectAllFiltered}>
                Select All ({filteredCustomers.length})
              </button>
              {selectedCustomerIds.size > 0 && (
                <button type="button" className="btn-link-sm" onClick={clearSelection}>
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="campaigns-filters">
            <input
              type="text"
              className="camp-input"
              placeholder="Search name, phone, tag..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
            <select className="camp-input" value={cityFilter} onChange={e => setCityFilter(e.target.value)}>
              <option value="all">All Cities ({customers.length})</option>
              {cities.map(city => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div className="campaigns-customer-list">
            {loading ? (
              <p className="camp-muted">Loading customers...</p>
            ) : filteredCustomers.length === 0 ? (
              <p className="camp-muted">No saved customers match this filter. You can paste numbers below.</p>
            ) : (
              filteredCustomers.map(c => (
                <label key={c.id} className={`camp-customer-row ${selectedCustomerIds.has(c.id) ? 'selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={selectedCustomerIds.has(c.id)}
                    onChange={() => toggleCustomer(c.id)}
                  />
                  <div className="camp-customer-info">
                    <strong>{c.name}</strong>
                    <span>
                      +{c.phone}
                      {c.city ? ` • ${c.city}` : ''}
                      {c.tags ? ` • ${c.tags}` : ''}
                    </span>
                  </div>
                </label>
              ))
            )}
          </div>

          <div className="camp-bulk-box">
            <label>Or Paste Bulk Numbers / CSV (Name, Phone, City — one per line)</label>
            <textarea
              rows={4}
              className="camp-textarea"
              placeholder={'Ramesh Patel, 919876543210, Ahmedabad\nSuresh Shah, 919825012345, Surat'}
              value={bulkCsvText}
              onChange={e => setBulkCsvText(e.target.value)}
            />
            {parsedBulkRecipients.length > 0 && (
              <small className="camp-muted">{parsedBulkRecipients.length} valid number(s) parsed from paste box.</small>
            )}
          </div>
        </section>

        {/* Right: Composer & Live Preview */}
        <section className="campaigns-card">
          <div className="campaigns-card-head">
            <h3>
              <Megaphone size={18} /> 2. Compose Personalized Message &amp; Media
            </h3>
          </div>

          <div className="camp-field">
            <label>Campaign Title *</label>
            <input
              type="text"
              className="camp-input"
              placeholder="e.g. Ahmedabad Clinic Visit — 25 Dec"
              value={campaignName}
              onChange={e => setCampaignName(e.target.value)}
            />
          </div>

          <div className="camp-field">
            <div className="camp-label-row">
              <label>Personalized Message *</label>
              <div className="camp-var-chips">
                <button type="button" onClick={() => insertVariable('{{name}}')}>
                  + Name
                </button>
                <button type="button" onClick={() => insertVariable('{{city}}')}>
                  + City
                </button>
                <button type="button" onClick={() => insertVariable('{{business}}')}>
                  + Business
                </button>
              </div>
            </div>
            <textarea
              rows={5}
              className="camp-textarea"
              value={messageTemplate}
              onChange={e => setMessageTemplate(e.target.value)}
            />
          </div>

          <div className="camp-media-delay-row">
            <div className="camp-field">
              <label>Attach Flyer Image / PDF (Optional)</label>
              <label className="camp-upload-btn">
                <Upload size={15} />
                <span>{mediaFilename || 'Choose Image or PDF (max 4 MB)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleMediaUpload}
                  hidden
                />
              </label>
              {mediaBase64 && (
                <button
                  type="button"
                  className="btn-link-sm"
                  onClick={() => {
                    setMediaBase64(null);
                    setMediaFilename(null);
                    setMediaMimeType(null);
                  }}
                >
                  Remove attachment
                </button>
              )}
            </div>

            <div className="camp-field">
              <label>Anti-Ban Safe Delay (Seconds / Msg)</label>
              <div className="camp-delay-inputs">
                <input
                  type="number"
                  min={2}
                  max={60}
                  className="camp-input"
                  value={delayMinSec}
                  onChange={e => setDelayMinSec(Math.max(2, Number(e.target.value) || 5))}
                />
                <span>to</span>
                <input
                  type="number"
                  min={delayMinSec}
                  max={90}
                  className="camp-input"
                  value={delayMaxSec}
                  onChange={e => setDelayMaxSec(Math.max(delayMinSec, Number(e.target.value) || 10))}
                />
              </div>
            </div>
          </div>

          <div className="camp-wa-preview">
            <span className="camp-preview-label">WhatsApp Preview (for {sampleRecipient.name})</span>
            <div className="camp-wa-bubble">
              {mediaBase64 && mediaMimeType?.startsWith('image/') && (
                <img src={mediaBase64} alt="Campaign attachment" className="camp-wa-img" />
              )}
              {mediaBase64 && mediaMimeType === 'application/pdf' && (
                <div className="camp-wa-pdf-chip">PDF: {mediaFilename}</div>
              )}
              <p>{previewText}</p>
            </div>
          </div>

          <div className="camp-actions">
            <button
              type="button"
              disabled={submitting}
              className="btn-camp-primary"
              onClick={() => submitCampaign(true)}
            >
              <Send size={16} /> Launch Campaign ({combinedRecipients.length})
            </button>
            <button
              type="button"
              disabled={submitting}
              className="btn-camp-secondary"
              onClick={() => submitCampaign(false)}
            >
              Save as Draft
            </button>
          </div>
        </section>
      </div>

      {/* Bottom: Campaign History & Live Progress */}
      <section className="campaigns-card campaigns-history">
        <div className="campaigns-card-head">
          <h3>
            <Clock size={18} /> Campaign History &amp; Live Delivery Tracker ({campaigns.length})
          </h3>
          <button type="button" className="btn-link-sm" onClick={() => loadAll(true)}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {campaigns.length === 0 ? (
          <p className="camp-muted">No campaigns launched yet.</p>
        ) : (
          <div className="campaigns-table-wrap">
            <table className="campaigns-table">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Delay</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Controls</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map(c => {
                  const done = c.sentCount + c.failedCount;
                  const pct = c.totalCount > 0 ? Math.round((done / c.totalCount) * 100) : 0;
                  return (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                        <div className="camp-sub">{c.messageTemplate.slice(0, 65)}...</div>
                      </td>
                      <td>
                        <span className={`camp-status status-${c.status}`}>{c.status.toUpperCase()}</span>
                      </td>
                      <td>
                        <div className="camp-progress-wrap">
                          <div className="camp-progress-bar">
                            <div className="camp-progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                          <span>
                            {c.sentCount} sent • {c.failedCount} failed / {c.totalCount}
                          </span>
                        </div>
                      </td>
                      <td>
                        {c.delayMinSec}–{c.delayMaxSec}s
                      </td>
                      <td>{new Date(c.createdAt).toLocaleDateString()}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="camp-row-btns">
                          {(c.status === 'draft' || c.status === 'paused' || c.status === 'stopped') && (
                            <button
                              type="button"
                              className="camp-icon-btn"
                              title="Start / Resume"
                              onClick={async () => {
                                await invoiceApi.startCampaign(c.id);
                                void loadAll(true);
                              }}
                            >
                              <Play size={14} />
                            </button>
                          )}
                          {c.status === 'running' && (
                            <button
                              type="button"
                              className="camp-icon-btn"
                              title="Pause"
                              onClick={async () => {
                                await invoiceApi.pauseCampaign(c.id);
                                void loadAll(true);
                              }}
                            >
                              <Pause size={14} />
                            </button>
                          )}
                          {(c.status === 'running' || c.status === 'paused') && (
                            <button
                              type="button"
                              className="camp-icon-btn"
                              title="Stop"
                              onClick={async () => {
                                await invoiceApi.stopCampaign(c.id);
                                void loadAll(true);
                              }}
                            >
                              <Square size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="camp-icon-btn"
                            title="View Delivery Report"
                            onClick={() => setInspectCampaign(c)}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className="camp-icon-btn danger"
                            title="Delete"
                            onClick={async () => {
                              if (confirm(`Delete campaign "${c.name}"?`)) {
                                await invoiceApi.deleteCampaign(c.id);
                                void loadAll(true);
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {inspectCampaign && (
        <div className="camp-modal-overlay" onClick={() => setInspectCampaign(null)}>
          <div className="camp-modal" onClick={e => e.stopPropagation()}>
            <div className="campaigns-card-head">
              <h3>Delivery Report: {inspectCampaign.name}</h3>
              <button type="button" className="btn-link-sm" onClick={() => setInspectCampaign(null)}>
                Close
              </button>
            </div>
            <div className="camp-report-list">
              {inspectRecipients.map((r, idx) => (
                <div key={`${r.phone}-${idx}`} className="camp-report-row">
                  <div>
                    <strong>{r.name}</strong>
                    <span>
                      +{r.phone}
                      {r.city ? ` • ${r.city}` : ''}
                    </span>
                  </div>
                  <span className={`camp-status status-${r.status}`}>
                    {r.status === 'sent' && <CheckCircle2 size={12} />}
                    {r.status === 'failed' && <AlertCircle size={12} />}
                    {r.status.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
