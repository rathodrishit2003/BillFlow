import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Languages, Check } from 'lucide-react';
import { CustomSelect } from '../components/CustomSelect';
import { languageOptions, resolveSupportedLanguage, type SupportedLanguage } from '../i18n';
import { authApi } from '../services/api';
import { normalizeDeniedPermissions } from '../utils/authLifecycle';
import './Login.css';

export interface LoginSessionResult {
  role?: string;
  engineType?: string;
  scoped?: boolean;
  apiKeyId?: string;
  deniedPermissions?: string[];
  email?: string;
  displayName?: string;
  mustChangePassword?: boolean;
}

interface LoginProps {
  onLogin: (session: LoginSessionResult) => void;
}

export function Login({ onLogin }: LoginProps) {
  const { t, i18n } = useTranslation();
  const [apiKey, setApiKey] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mode, setMode] = useState<'email' | 'register' | 'apiKey' | 'bootstrap'>('email');
  const [showKey, setShowKey] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const currentLang = resolveSupportedLanguage(i18n.resolvedLanguage || i18n.language);

  const changeLanguage = (language: SupportedLanguage) => {
    void i18n.changeLanguage(language);
  };

  const performLogin = useCallback(
    async (rawKey: string) => {
      const key = rawKey.trim();
      if (!key) {
        setError(t('login.apiKeyRequired'));
        return;
      }

      setIsLoading(true);
      setError('');
      setNotice('');

      try {
        const response = await authApi.createSession(key);

        if (response.ok) {
          const data: {
            valid?: unknown;
            role?: string;
            engineType?: string;
            scoped?: unknown;
            apiKeyId?: unknown;
            deniedPermissions?: unknown;
          } = await response.json().catch(() => ({}));

          if (data.valid !== true) {
            setError(t('login.connectionError'));
            return;
          }

          if ((await authApi.getSession()).status === 401) {
            setError(t('login.sessionNotKept'));
            return;
          }

          try {
            localStorage.setItem('openwa_saved_api_key', key);
            sessionStorage.removeItem('openwa_manual_logout');
          } catch {
            /* ignore storage errors */
          }

          setApiKey('');
          onLogin({
            role: data.role,
            engineType: typeof data.engineType === 'string' ? data.engineType : undefined,
            scoped: data.scoped === true,
            apiKeyId: typeof data.apiKeyId === 'string' && data.apiKeyId.length > 0 ? data.apiKeyId : undefined,
            deniedPermissions: normalizeDeniedPermissions(data.deniedPermissions),
          });
        } else {
          const errorData: { message?: unknown } = await response.json().catch(() => ({}));
          const reason = response.status < 500 && typeof errorData.message === 'string' ? errorData.message : '';
          setError(reason || t(response.status === 401 ? 'login.invalidKey' : 'login.connectionError'));
        }
      } catch {
        setError(t('login.connectionError'));
      } finally {
        setIsLoading(false);
      }
    },
    [onLogin, t],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(apiKey);
  };

  const handleAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      const response = await authApi.accountLogin(email.trim(), password);
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.valid !== true) {
        setError(response.status === 401 ? 'Incorrect email or password.' : 'Could not sign in. Please try again.');
        return;
      }
      if ((await authApi.getSession()).status === 401) {
        setError(t('login.sessionNotKept'));
        return;
      }
      setPassword('');
      sessionStorage.removeItem('openwa_manual_logout');
      onLogin({
        role: typeof data.role === 'string' ? data.role : undefined,
        engineType: typeof data.engineType === 'string' ? data.engineType : undefined,
        scoped: data.scoped === true,
        apiKeyId: typeof data.apiKeyId === 'string' ? data.apiKeyId : undefined,
        deniedPermissions: normalizeDeniedPermissions(data.deniedPermissions),
        email: typeof data.email === 'string' ? data.email : email.trim(),
        displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
        mustChangePassword: data.mustChangePassword === true,
      });
    } catch {
      setError(t('login.connectionError'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      const response = await authApi.registerAccount({
        email: email.trim(),
        displayName: displayName.trim(),
        password,
        businessName: businessName.trim() || undefined,
        businessPhone: businessPhone.trim() || undefined,
        businessAddress: businessAddress.trim() || undefined,
        taxId: taxId.trim() || undefined,
      });
      const data: Record<string, unknown> = await response.json().catch(() => ({}));
      if (!response.ok || data.valid !== true) {
        setError(typeof data.message === 'string' ? data.message : 'Could not create account.');
        return;
      }
      try {
        sessionStorage.removeItem('openwa_manual_logout');
        localStorage.removeItem('openwa_saved_api_key');
      } catch {
        /* ignore */
      }
      setPassword('');
      setConfirmPassword('');
      onLogin({
        role: typeof data.role === 'string' ? data.role : 'operator',
        engineType: typeof data.engineType === 'string' ? data.engineType : undefined,
        scoped: data.scoped === true,
        apiKeyId: typeof data.apiKeyId === 'string' ? data.apiKeyId : undefined,
        deniedPermissions: normalizeDeniedPermissions(data.deniedPermissions),
        email: typeof data.email === 'string' ? data.email : email.trim(),
        displayName: typeof data.displayName === 'string' ? data.displayName : displayName.trim(),
        mustChangePassword: false,
      });
    } catch {
      setError(t('login.connectionError'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      await authApi.bootstrapAccount(apiKey.trim(), email.trim(), displayName.trim(), password);
      setPassword('');
      setApiKey('');
      setMode('email');
      setNotice('Administrator login created. Sign in with your email and password.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create the administrator login.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem('openwa_manual_logout') === 'true') return;

    // 1. Check URL query parameters (?key=... or ?apiKey=...)
    const params = new URLSearchParams(window.location.search);
    const urlKey = params.get('key') || params.get('apiKey');
    if (urlKey) {
      window.history.replaceState({}, document.title, window.location.pathname);
      void performLogin(urlKey);
      return;
    }

    // 2. Check saved key in localStorage
    const savedKey = localStorage.getItem('openwa_saved_api_key');
    if (savedKey) {
      void performLogin(savedKey);
      return;
    }
  }, [performLogin]);

  const headingTitle =
    mode === 'register'
      ? 'Create your business account'
      : mode === 'apiKey'
        ? 'API key sign in'
        : mode === 'bootstrap'
          ? 'Set up administrator login'
          : 'Sign in to BillFlow';

  const headingSub =
    mode === 'register'
      ? 'Set up your isolated invoicing & WhatsApp automation workspace.'
      : mode === 'apiKey'
        ? 'Connect directly using an administrator or scoped API key.'
        : mode === 'bootstrap'
          ? 'Link an email and password to your administrator key.'
          : 'Enter your email and password to access your workspace.';

  return (
    <div className="login-container">
      <aside className="auth-brand-panel">
        <div className="auth-brand-top">
          <div className="auth-brand-mark">
            <img src="/billflow_logo.svg" alt="BillFlow" className="logo-icon" />
            <span className="auth-brand-name">{t('common.appName')}</span>
          </div>
          <h2 className="auth-hero-title">
            WhatsApp billing &amp; automated collections, built for real businesses.
          </h2>
          <p className="auth-hero-copy">
            Send GST invoices, convert customer-approved quotations automatically, and verify UPI payment proofs in one isolated workspace.
          </p>
        </div>

        <ul className="auth-feature-list">
          <li>
            <span className="auth-check"><Check size={14} /></span>
            <span>Instant Invoice &amp; Quotation PDFs over QR-Scan or Meta Cloud API</span>
          </li>
          <li>
            <span className="auth-check"><Check size={14} /></span>
            <span>Automated Payment Screenshot detection &amp; 1-click PAID stamp</span>
          </li>
          <li>
            <span className="auth-check"><Check size={14} /></span>
            <span>Live Delivered &amp; Seen receipts with two-way customer self-service</span>
          </li>
        </ul>

        <div className="auth-brand-meta">
          <span>{t('login.footer')}</span>
        </div>
      </aside>

      <main className="auth-form-panel">
        <div className="auth-topbar">
          <div className="auth-mobile-brand">
            <img src="/billflow_logo.svg" alt="BillFlow" className="logo-icon-sm" />
            <span>{t('common.appName')}</span>
          </div>
          <div className="login-language">
            <Languages size={16} />
            <CustomSelect
              value={currentLang}
              onChange={value => changeLanguage(value as SupportedLanguage)}
              options={languageOptions.map(opt => ({ value: opt.value, label: opt.label }))}
              ariaLabel={t('common.language')}
            />
          </div>
        </div>

        <div className="login-card">
          <div className="auth-card-header">
            <h1 className="login-brand-title">{headingTitle}</h1>
            <p className="auth-card-subtitle">{headingSub}</p>
          </div>

          {(mode === 'email' || mode === 'register') && (
            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'email'}
                className={`auth-tab-btn ${mode === 'email' ? 'active' : ''}`}
                onClick={() => {
                  setError('');
                  setNotice('');
                  setMode('email');
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={`auth-tab-btn ${mode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setError('');
                  setNotice('');
                  setMode('register');
                }}
              >
                Create Account
              </button>
            </div>
          )}

        {mode === 'register' ? (
          <form onSubmit={handleRegister} className="login-form">
            <div className="login-grid-2">
              <div className="input-group">
                <label htmlFor="regName">Your Full Name *</label>
                <div className="input-wrapper">
                  <input
                    id="regName"
                    type="text"
                    required
                    value={displayName}
                    onChange={e => setDisplayName(e.target.value)}
                    placeholder="e.g. Darshan Kalathiya"
                  />
                </div>
              </div>
              <div className="input-group">
                <label htmlFor="regBizName">Business / Shop Name *</label>
                <div className="input-wrapper">
                  <input
                    id="regBizName"
                    type="text"
                    required
                    value={businessName}
                    onChange={e => setBusinessName(e.target.value)}
                    placeholder="e.g. Kalathiya Tech"
                  />
                </div>
              </div>
            </div>
            <div className="login-grid-2">
              <div className="input-group">
                <label htmlFor="regBizPhone">Business WhatsApp No.</label>
                <div className="input-wrapper">
                  <input
                    id="regBizPhone"
                    type="tel"
                    value={businessPhone}
                    onChange={e => setBusinessPhone(e.target.value)}
                    placeholder="e.g. 919876543210"
                  />
                </div>
              </div>
              <div className="input-group">
                <label htmlFor="regTaxId">GSTIN / Tax ID (Optional)</label>
                <div className="input-wrapper">
                  <input
                    id="regTaxId"
                    type="text"
                    value={taxId}
                    onChange={e => setTaxId(e.target.value)}
                    placeholder="24AAAAA0000A1Z5"
                  />
                </div>
              </div>
            </div>
            <div className="input-group">
              <label htmlFor="regBizAddress">Business Address (Optional)</label>
              <div className="input-wrapper">
                <input
                  id="regBizAddress"
                  type="text"
                  value={businessAddress}
                  onChange={e => setBusinessAddress(e.target.value)}
                  placeholder="City, State"
                />
              </div>
            </div>
            <div className="input-group">
              <label htmlFor="regEmail">Email Address *</label>
              <div className="input-wrapper">
                <input
                  id="regEmail"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@business.com"
                />
              </div>
            </div>
            <div className="login-grid-2">
              <div className="input-group">
                <label htmlFor="regPassword">Password (8+ chars) *</label>
                <div className="input-wrapper">
                  <input
                    id="regPassword"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="toggle-visibility"
                    onClick={() => setShowKey(!showKey)}
                    aria-label={showKey ? 'Hide password' : 'Show password'}
                  >
                    {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <div className="input-group">
                <label htmlFor="regConfirmPassword">Confirm Password *</label>
                <div className="input-wrapper">
                  <input
                    id="regConfirmPassword"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>
            </div>
            {error && (
              <span className="error-message" role="alert">
                {error}
              </span>
            )}
            <button type="submit" className="connect-btn" disabled={isLoading}>
              {isLoading ? 'Creating account…' : 'Create Business Account'}
            </button>
          </form>
        ) : mode === 'email' ? (
          <form onSubmit={handleAccountLogin} className="login-form">
            <div className="input-group">
              <label htmlFor="accountEmail">Email</label>
              <div className="input-wrapper">
                <input
                  id="accountEmail"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                />
              </div>
            </div>
            <div className="input-group">
              <label htmlFor="accountPassword">Password</label>
              <div className="input-wrapper">
                <input
                  id="accountPassword"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="toggle-visibility"
                  onClick={() => setShowKey(!showKey)}
                  aria-label={showKey ? 'Hide password' : 'Show password'}
                >
                  {showKey ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>
            {error && (
              <span className="error-message" role="alert">
                {error}
              </span>
            )}
            {notice && (
              <span className="login-notice" role="status">
                {notice}
              </span>
            )}
            <button type="submit" className="connect-btn" disabled={isLoading}>
              {isLoading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        ) : (
          <form onSubmit={mode === 'apiKey' ? handleSubmit : handleBootstrap} className="login-form">
            {mode === 'bootstrap' && (
              <div className="input-group">
                <label htmlFor="displayName">Name</label>
                <div className="input-wrapper">
                  <input id="displayName" required value={displayName} onChange={e => setDisplayName(e.target.value)} />
                </div>
              </div>
            )}
            {mode === 'bootstrap' && (
              <div className="input-group">
                <label htmlFor="bootstrapEmail">Email</label>
                <div className="input-wrapper">
                  <input
                    id="bootstrapEmail"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </div>
              </div>
            )}
            <div className="input-group">
              <label htmlFor="apiKey">{t('login.apiKey')}</label>
              <div className="input-wrapper">
                <input
                  id="apiKey"
                  type={showKey ? 'text' : 'password'}
                  className={error ? 'error' : ''}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'apiKey-error' : undefined}
                  autoComplete="current-password"
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  placeholder={t('login.apiKeyPlaceholder')}
                  required
                />
                <button
                  type="button"
                  className="toggle-visibility"
                  onClick={() => setShowKey(!showKey)}
                  aria-label={showKey ? t('common.hideApiKey') : t('common.showApiKey')}
                >
                  {showKey ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>
            {mode === 'bootstrap' && (
              <div className="input-group">
                <label htmlFor="newPassword">New password (8+ characters)</label>
                <div className="input-wrapper">
                  <input
                    id="newPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                  />
                </div>
              </div>
            )}
            {error && (
              <span id="apiKey-error" className="error-message" role="alert">
                {error}
              </span>
            )}
            {notice && (
              <span className="login-notice" role="status">
                {notice}
              </span>
            )}
            <button type="submit" className="connect-btn" disabled={isLoading}>
              {isLoading ? t('login.connecting') : mode === 'bootstrap' ? 'Create admin login' : t('login.connect')}
            </button>
          </form>
        )}
          <div style={{ marginTop: '1rem', textAlign: 'center' }}>
            {mode === 'email' || mode === 'register' ? (
              <button
                type="button"
                className="mode-link"
                onClick={() => {
                  setError('');
                  setNotice('');
                  setMode('apiKey');
                }}
              >
                Administrator setup / API-key sign in
              </button>
            ) : (
              <>
                {mode === 'apiKey' && (
                  <button
                    type="button"
                    className="mode-link"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setMode('bootstrap');
                    }}
                  >
                    Set up email login
                  </button>
                )}{' '}
                <button
                  type="button"
                  className="mode-link"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('email');
                  }}
                >
                  Back to email sign in
                </button>
              </>
            )}
          </div>
        </div>

        <footer className="login-footer">
          <span>
            {t('login.version', {
              version: __APP_VERSION__,
              date: new Date(__BUILD_TIME__).toISOString().slice(0, 10).replace(/-/g, ''),
            })}
          </span>
        </footer>
      </main>
    </div>
  );
}
