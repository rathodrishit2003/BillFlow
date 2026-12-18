import { useState } from 'react';
import { authApi } from '../services/api';
import './Login.css';

export function ChangePasswordPrompt({ email, onComplete }: { email?: string; onComplete: () => void }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setError('Use at least 8 characters for your new password.');
      return;
    }
    if (password !== confirmation) {
      setError('The passwords do not match.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      await authApi.changePassword(password);
      onComplete();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not change your password.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <h1>Choose a new password</h1>
        <p>{email ? `Signed in as ${email}.` : 'Your temporary password must be changed before continuing.'}</p>
        <form className="login-form" onSubmit={submit}>
          <div className="input-group">
            <label htmlFor="changePassword">New password (8+ characters)</label>
            <div className="input-wrapper">
              <input
                id="changePassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
            </div>
          </div>
          <div className="input-group">
            <label htmlFor="confirmPassword">Confirm new password</label>
            <div className="input-wrapper">
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                value={confirmation}
                onChange={event => setConfirmation(event.target.value)}
              />
            </div>
          </div>
          {error && (
            <span className="error-message" role="alert">
              {error}
            </span>
          )}
          <button type="submit" className="connect-btn" disabled={isLoading}>
            {isLoading ? 'Saving…' : 'Save new password'}
          </button>
        </form>
      </div>
    </div>
  );
}
