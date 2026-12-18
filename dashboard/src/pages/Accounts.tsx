import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Loader2, Plus, Users } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useSessionsQuery } from '../hooks/queries';
import { useToast } from '../hooks/useToast';
import { userAccountsApi } from '../services/api';
import { copyToClipboard } from '../utils/clipboard';
import './Accounts.css';

export function Accounts() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const sessionsQuery = useSessionsQuery();
  const accountsQuery = useQuery({
    queryKey: ['userAccounts'],
    queryFn: userAccountsApi.list,
  });
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [selectedSessions, setSelectedSessions] = useState<string[]>([]);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);

  const createAccount = useMutation({
    mutationFn: userAccountsApi.create,
    onSuccess: async result => {
      setTemporaryPassword(result.temporaryPassword);
      setEmail('');
      setDisplayName('');
      setSelectedSessions([]);
      await queryClient.invalidateQueries({ queryKey: ['userAccounts'] });
      toast.success('Account created', `Share the temporary password with ${result.email}.`);
    },
    onError: error =>
      toast.error('Account creation failed', error instanceof Error ? error.message : 'Please try again.'),
  });

  const assignedSessionIds = useMemo(
    () => new Set((accountsQuery.data ?? []).flatMap(account => account.sessionIds)),
    [accountsQuery.data],
  );
  const availableSessions = (sessionsQuery.data ?? []).filter(session => !assignedSessionIds.has(session.id));

  const toggleSession = (id: string) => {
    setSelectedSessions(current =>
      current.includes(id) ? current.filter(sessionId => sessionId !== id) : [...current, id],
    );
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    createAccount.mutate({ email: email.trim(), displayName: displayName.trim(), sessionIds: selectedSessions });
  };

  const copyPassword = async () => {
    if (temporaryPassword && (await copyToClipboard(temporaryPassword))) {
      toast.success('Copied', 'Temporary password copied to clipboard.');
    } else {
      toast.error('Copy failed');
    }
  };

  return (
    <div className="page-container accounts-page">
      <PageHeader
        title="Users & Businesses"
        subtitle="View registered business accounts, their billing stats, and account status. Each user's WhatsApp session and chats remain strictly private."
      />

      <section className="accounts-panel" aria-labelledby="create-account-heading">
        <h2 id="create-account-heading">
          <Plus size={19} /> Create account
        </h2>
        <form className="accounts-form" onSubmit={submit}>
          <label>
            Name
            <input
              required
              maxLength={120}
              value={displayName}
              onChange={event => setDisplayName(event.target.value)}
            />
          </label>
          <label>
            Email
            <input
              required
              type="email"
              autoComplete="off"
              maxLength={254}
              value={email}
              onChange={event => setEmail(event.target.value)}
            />
          </label>
          <fieldset>
            <legend>
              Assign WhatsApp sessions <span>(select at least one)</span>
            </legend>
            {sessionsQuery.isLoading || accountsQuery.isLoading ? (
              <p className="accounts-loading">
                <Loader2 size={17} className="animate-spin" /> Loading sessions…
              </p>
            ) : sessionsQuery.isError || accountsQuery.isError ? (
              <p className="accounts-error" role="alert">
                Could not load sessions or accounts. Refresh the page and try again.
              </p>
            ) : availableSessions.length === 0 ? (
              <p className="accounts-empty">There are no unassigned WhatsApp sessions available.</p>
            ) : (
              <div className="accounts-session-list">
                {availableSessions.map(session => (
                  <label key={session.id} className="accounts-session-option">
                    <input
                      type="checkbox"
                      checked={selectedSessions.includes(session.id)}
                      onChange={() => toggleSession(session.id)}
                    />
                    <span>
                      <strong>{session.name}</strong>
                      <small>{session.status}</small>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <button
            type="submit"
            className="accounts-create-btn"
            disabled={createAccount.isPending || selectedSessions.length === 0 || !email.trim() || !displayName.trim()}
          >
            {createAccount.isPending ? <Loader2 size={17} className="animate-spin" /> : <Plus size={17} />}
            Create account
          </button>
        </form>

        {temporaryPassword && (
          <div className="accounts-temp-password" role="status">
            <div>
              <strong>Temporary password</strong>
              <p>Copy it now and share it with the user. They must choose a new password at first sign-in.</p>
              <code>{temporaryPassword}</code>
            </div>
            <button type="button" onClick={copyPassword} aria-label="Copy temporary password">
              <Copy size={17} /> Copy
            </button>
          </div>
        )}
      </section>

      <section className="accounts-panel" aria-labelledby="accounts-list-heading">
        <h2 id="accounts-list-heading">
          <Users size={19} /> Registered Users &amp; Businesses ({accountsQuery.data?.length ?? 0})
        </h2>
        {accountsQuery.isLoading ? (
          <p className="accounts-loading">
            <Loader2 size={17} className="animate-spin" /> Loading accounts…
          </p>
        ) : accountsQuery.isError ? (
          <p className="accounts-error" role="alert">
            Could not load provisioned accounts.
          </p>
        ) : accountsQuery.data?.length ? (
          <div className="accounts-list">
            {accountsQuery.data.map(account => (
              <article className="accounts-row" key={account.id}>
                <div>
                  <strong>
                    {account.displayName}
                    {account.businessName ? ` — ${account.businessName}` : ''}
                  </strong>
                  <span>
                    {account.email}
                    {account.businessPhone ? ` • +${account.businessPhone}` : ''}
                    {account.taxId ? ` • GSTIN: ${account.taxId}` : ''}
                  </span>
                  <small>
                    Bills: {account.invoicesCount ?? 0} • Customers: {account.customersCount ?? 0} • Products:{' '}
                    {account.productsCount ?? 0} • Joined {new Date(account.createdAt).toLocaleDateString()}
                  </small>
                </div>
                <div className="accounts-status">
                  <span className={account.whatsappStatus === 'connected' ? 'active' : 'inactive'}>
                    {account.whatsappStatus === 'connected'
                      ? 'WhatsApp Connected (Private)'
                      : account.whatsappStatus === 'disconnected'
                        ? 'WhatsApp Disconnected (Private)'
                        : 'WhatsApp Not Connected'}
                  </span>
                  <span className={account.isActive ? 'active' : 'inactive'}>
                    {account.isActive ? 'Active' : 'Inactive'}
                  </span>
                  {account.mustChangePassword && <span className="password-status">Temporary password pending</span>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="accounts-empty">No email accounts have been created yet.</p>
        )}
      </section>
    </div>
  );
}
