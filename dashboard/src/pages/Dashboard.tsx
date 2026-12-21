import { Suspense, useEffect, useState } from 'react';
import { lazyWithRetry as lazy } from '../utils/lazyWithRetry';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MessageSquare, Send, Webhook, Activity, Loader2, Receipt, Smartphone, ArrowRight, CheckCircle2, Megaphone } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useRole } from '../hooks/useRole';
import { useToast } from '../hooks/useToast';
import {
  useSessionsQuery,
  useSessionStatsQuery,
  useWebhooksQuery,
  useStopSessionMutation,
  useStatsOverviewQuery,
} from '../hooks/queries';
import { PageHeader } from '../components/PageHeader';
import { ModuleGuide } from '../components/ModuleGuide';
import { isSessionStarted } from '../utils/sessionActions';
import './Dashboard.css';
import { formatLastActive, formatSessionStatus } from '../utils/sessionDisplay';
import { invoiceApi, type BusinessProfile, type Invoice } from '../services/invoiceApi';

// recharts is heavy (~116 kB gzip); load the analytics section on demand so it never bloats the
// main/login bundle, and only for an unscoped admin key: /stats/messages refuses every other key.
const DashboardCharts = lazy(() => import('../components/DashboardCharts').then(m => ({ default: m.DashboardCharts })));

// How often the overview re-reads the sessions and their statistics while it stays open. It holds no socket, so without
// this a session dropping changed nothing here until the window lost and regained focus. Paused while the tab is hidden.
const SESSION_REFRESH_MS = 30_000;

export function Dashboard() {
  const { t } = useTranslation();
  useDocumentTitle(t('dashboard.title'));
  const navigate = useNavigate();
  const { canWrite, isAdmin, scoped, deniedPermissions = [] } = useRole();
  // The cross-session statistics also refuse a session-scoped key, whatever its role, and a key that blocks them.
  const canReadStats = isAdmin && !scoped && !deniedPermissions.includes('stats:read');
  const toast = useToast();
  const {
    data: sessions = [],
    isLoading: loadingSessions,
    error: sessionsError,
    isLoadingError: sessionsNeverLoaded,
  } = useSessionsQuery(SESSION_REFRESH_MS);
  const { data: stats } = useSessionStatsQuery(SESSION_REFRESH_MS);
  // GET /webhooks is OPERATOR-only and /stats/overview ADMIN-only. A key without the role, or blocked from
  // the capability, is not sent them, since the gateway audits every refusal as a failed authentication;
  // their cards show the unavailable placeholder.
  const canReadWebhooks = canWrite && !deniedPermissions.includes('webhooks:read');
  const { data: webhooks } = useWebhooksQuery(canReadWebhooks);
  const { data: overview } = useStatsOverviewQuery(canReadStats);
  const stopMutation = useStopSessionMutation();
  const canReadInvoices = !deniedPermissions.includes('invoices:read');
  const [recentInvoices, setRecentInvoices] = useState<Invoice[] | null>(null);
  const [bizProfile, setBizProfile] = useState<BusinessProfile | null>(null);
  const [productsCount, setProductsCount] = useState<number>(0);
  useEffect(() => {
    if (!canReadInvoices) return;
    let active = true;
    Promise.all([
      invoiceApi.getInvoices().catch(() => null),
      invoiceApi.getProfile().catch(() => null),
      invoiceApi.getProducts().catch(() => null),
    ]).then(([list, prof, prods]) => {
      if (!active) return;
      if (Array.isArray(list)) setRecentInvoices(list);
      if (prof) setBizProfile(prof);
      if (Array.isArray(prods)) setProductsCount(prods.length);
    });
    return () => {
      active = false;
    };
  }, [canReadInvoices]);

  const paidTotal = recentInvoices
    ? recentInvoices.filter(i => i.documentType !== 'quotation' && i.status === 'paid').reduce((s, i) => s + (i.grandTotal || 0), 0)
    : 0;
  const pendingTotal = recentInvoices
    ? recentInvoices.filter(i => i.documentType !== 'quotation' && i.status !== 'paid').reduce((s, i) => s + (i.grandTotal || 0), 0)
    : 0;
  const pendingProofsCount = recentInvoices
    ? recentInvoices.filter(i => i.paymentProofStatus === 'pending_review').length
    : 0;
  const unavailable = '—';
  const messagesToday = overview ? overview.messages.today.sent + overview.messages.today.received : unavailable;
  const totalMessages = overview ? overview.messages.sent + overview.messages.received : unavailable;
  const loading = loadingSessions;
  // Statistics that are unread or refused do not mean no session is connected: the list says which are.
  const readyCount = stats?.ready ?? sessions.filter(session => session.status === 'ready').length;
  // Only a read that never succeeded replaces the page: a failed background refetch keeps its cached
  // data (as the webhook card below does), so the last good view stays on screen.
  const error = sessionsNeverLoaded
    ? sessionsError instanceof Error
      ? sessionsError.message
      : t('dashboard.loadError')
    : null;
  // A viewer is not sent the webhook read, and a pending or failed read is not zero webhooks either.
  // A failed background refetch keeps the cached list, which still counts.
  const webhookCount = !canReadWebhooks || !webhooks ? unavailable : webhooks.length;

  const handleDisconnect = async (id: string) => {
    try {
      await stopMutation.mutateAsync(id);
    } catch (err) {
      toast.error(t('dashboard.disconnectFailed'), err instanceof Error ? err.message : undefined);
    }
  };

  const statsCards = [
    {
      // `stats.active` counts running engines — which includes initializing/qr_ready/connecting — so
      // it overstates what an operator reads as "connected". READY is the only status where the
      // session can actually send and receive.
      label: t('dashboard.stats.activeSessions'),
      value: readyCount,
      icon: MessageSquare,
      detail: stats ? t('dashboard.stats.sessionsDetail', { running: stats.active, total: stats.total }) : undefined,
    },
    { label: t('dashboard.stats.messagesToday'), value: messagesToday, icon: Send },
    { label: t('dashboard.stats.webhooksConfigured'), value: webhookCount, icon: Webhook },
    { label: t('dashboard.stats.totalMessages'), value: totalMessages, icon: Activity },
  ];

  if (loading) {
    return (
      <div
        className="dashboard"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '400px' }}
      >
        <Loader2 className="animate-spin" size={32} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard" style={{ padding: '2rem' }}>
        <div
          role="alert"
          style={{
            background: 'rgba(239, 68, 68, 0.12)',
            padding: '1rem',
            borderRadius: '8px',
            color: 'var(--error-text)',
          }}
        >
          {t('dashboard.errorPrefix', { message: error })}
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        badge={
          <span className={`status-badge ${readyCount > 0 ? 'connected' : 'disconnected'}`}>
            {readyCount > 0 ? t('common.connected') : t('common.disconnected')}
          </span>
        }
      />

      <ModuleGuide moduleId="dashboard" />

      {canReadInvoices && (
        <section className="onboarding-checklist-card">
          <div className="onboarding-head">
            <div>
              <h3>Quick Setup Checklist</h3>
              <p>Complete these 5 simple steps to start automated WhatsApp billing &amp; campaigns</p>
            </div>
            <span className="onboarding-progress-pill">
              {[
                Boolean(bizProfile?.name && bizProfile.name !== 'My Business'),
                readyCount > 0,
                productsCount > 0,
                Boolean(bizProfile?.pdfTemplate || bizProfile?.upiId),
                (recentInvoices?.length ?? 0) > 0,
              ].filter(Boolean).length}{' '}
              / 5 Done
            </span>
          </div>
          <div className="onboarding-steps-grid">
            {[
              {
                done: Boolean(bizProfile?.name && bizProfile.name !== 'My Business'),
                label: '1. Set Business Profile & Logo',
                to: '/business-profile',
              },
              {
                done: readyCount > 0,
                label: '2. Connect WhatsApp (Scan QR)',
                to: '/sessions',
              },
              {
                done: productsCount > 0,
                label: '3. Add Products / Pump Catalog',
                to: '/products',
              },
              {
                done: Boolean(bizProfile?.pdfTemplate || bizProfile?.upiId),
                label: '4. Pick PDF Template & UPI QR',
                to: '/pdf-templates',
              },
              {
                done: (recentInvoices?.length ?? 0) > 0,
                label: '5. Send First Final Bill or Quote',
                to: '/create-bill',
              },
            ].map(step => (
              <button
                key={step.to}
                type="button"
                onClick={() => navigate(step.to)}
                className={`onboarding-step-btn ${step.done ? 'done' : ''}`}
              >
                <CheckCircle2 size={16} />
                <span>{step.label}</span>
                <ArrowRight size={14} className="onboarding-arrow" />
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="quick-actions-grid">
        <button type="button" className="quick-action-card primary" onClick={() => navigate('/create-bill')}>
          <div className="qa-icon">
            <Receipt size={18} />
          </div>
          <div className="qa-text">
            <strong>Create Final Bill or Estimate</strong>
            <span>Generate PDF bills &amp; send on WhatsApp</span>
          </div>
          <ArrowRight size={16} className="qa-arrow" />
        </button>

        <button type="button" className="quick-action-card" onClick={() => navigate('/campaigns')}>
          <div className="qa-icon">
            <Megaphone size={18} />
          </div>
          <div className="qa-text">
            <strong>Send WhatsApp Campaign</strong>
            <span>Personalized city-wise ads &amp; flyers</span>
          </div>
          <ArrowRight size={16} className="qa-arrow" />
        </button>

        <button type="button" className="quick-action-card" onClick={() => navigate('/sessions')}>
          <div className="qa-icon">
            <Smartphone size={18} />
          </div>
          <div className="qa-text">
            <strong>{readyCount > 0 ? 'WhatsApp Connected' : 'Connect Your WhatsApp'}</strong>
            <span>
              {readyCount > 0
                ? `${readyCount} active number ready to send`
                : 'Scan QR code or set up Meta Cloud API'}
            </span>
          </div>
          <ArrowRight size={16} className="qa-arrow" />
        </button>

        <button type="button" className="quick-action-card" onClick={() => navigate('/chats')}>
          <div className="qa-icon">
            <MessageSquare size={18} />
          </div>
          <div className="qa-text">
            <strong>Customer Chats</strong>
            <span>View replies, approvals &amp; payment proofs</span>
          </div>
          <ArrowRight size={16} className="qa-arrow" />
        </button>
      </div>

      {recentInvoices !== null && (
        <div className="billing-snapshot-bar">
          <div className="snapshot-item">
            <span className="snapshot-label">Invoices &amp; Quotes</span>
            <strong className="snapshot-value">{recentInvoices.length}</strong>
          </div>
          <div className="snapshot-item">
            <span className="snapshot-label">Collected (Paid)</span>
            <strong className="snapshot-value success">₹{paidTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</strong>
          </div>
          <div className="snapshot-item">
            <span className="snapshot-label">Pending Due</span>
            <strong className="snapshot-value warning">₹{pendingTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</strong>
          </div>
          <button type="button" className="snapshot-item clickable" onClick={() => navigate('/invoices')}>
            <span className="snapshot-label">Proofs Pending Review</span>
            <strong className="snapshot-value">{pendingProofsCount}</strong>
          </button>
        </div>
      )}

      <div className="stats-grid">
        {statsCards.map(({ label, value, icon: Icon, detail }) => (
          <div key={label} className="stat-card">
            <div className="stat-header">
              <span className="stat-label">{label}</span>
              <Icon size={18} className="stat-icon" />
            </div>
            <div className="stat-value">{typeof value === 'number' ? value.toLocaleString() : value}</div>
            {detail && <div className="stat-detail">{detail}</div>}
          </div>
        ))}
      </div>

      {canReadStats && (
        <Suspense fallback={null}>
          <DashboardCharts />
        </Suspense>
      )}

      <section className="sessions-section">
        <div className="section-header">
          <h2>{t('dashboard.sessionsOverview')}</h2>
          <span className="section-subtitle">
            {t('dashboard.showingSessions', { shown: sessions.length, total: stats?.total ?? sessions.length })}
          </span>
        </div>

        <div className="sessions-table">
          <div className="table-header">
            <span>{t('dashboard.columns.sessionId')}</span>
            <span>{t('dashboard.columns.phone')}</span>
            <span>{t('dashboard.columns.status')}</span>
            <span>{t('dashboard.columns.lastActive')}</span>
            <span>{t('dashboard.columns.actions')}</span>
          </div>
          {sessions.length === 0 ? (
            <div className="table-row table-row-empty">{t('dashboard.noSessions')}</div>
          ) : (
            sessions.map(session => (
              <div key={session.id} className="table-row">
                <div className="session-info-cell">
                  <span className="session-id">{session.id.substring(0, 12)}</span>
                  <span className="session-name" title={session.name}>
                    {session.name}
                  </span>
                </div>
                <span className="phone">{session.phone || '—'}</span>
                <span className={`status-pill ${session.status}`}>{formatSessionStatus(t, session.status)}</span>
                <span className="last-active">{formatLastActive(t, session.lastActive)}</span>
                <div className="actions">
                  <button className="btn-sm" onClick={() => navigate('/sessions')}>
                    {t('dashboard.view')}
                  </button>
                  {/* Stopping a session is an operator write; a read-only key would only collect a 403. */}
                  {canWrite && isSessionStarted(session) && (
                    <button className="btn-sm danger" onClick={() => handleDisconnect(session.id)}>
                      {t('dashboard.disconnect')}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
