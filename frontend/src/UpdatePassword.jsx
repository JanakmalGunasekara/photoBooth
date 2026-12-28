import React, { useState } from 'react';
import { supabase } from './supabaseClient';
import { getAuthErrorMessage, validatePassword } from './authErrors';

export default function UpdatePassword({ onDone }) {
  const [loading, setLoading] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState('');

  const handleUpdatePassword = async (event) => {
    event.preventDefault();
    if (loading) return;

    setError('');
    setMessage(null);

    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;

      // Persist the new password into the current session so later requests
      // are not made with a token that predates the change.
      const { error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError) throw refreshError;

      setMessage('Your password has been updated successfully!');
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card" style={{ flexDirection: 'column', maxWidth: '450px', minHeight: 'auto' }}>
        <div className="auth-form-column">
          <div className="auth-form-container">
            <h1 className="header">Update Password</h1>
            <p className="description">Enter and confirm your new password below.</p>
            {message && (
              <p className="auth-message auth-message--success" role="status">
                {message}
              </p>
            )}
            {error && (
              <p className="auth-message auth-message--error" role="alert">
                {error}
              </p>
            )}

            {!message && (
              <form onSubmit={handleUpdatePassword} noValidate>
                <div className="input-group">
                  <label htmlFor="new-password">New Password</label>
                  <input
                    id="new-password"
                    className="input-field"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                  />
                  <span
                    className="password-toggle-icon"
                    onClick={() => setShowPassword((prev) => !prev)}
                    role="button"
                    tabIndex={0}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setShowPassword((prev) => !prev);
                      }
                    }}
                  >
                    {showPassword ? '🙈' : '👁️'}
                  </span>
                </div>
                <div className="input-group">
                  <label htmlFor="confirm-password">Confirm New Password</label>
                  <input
                    id="confirm-password"
                    className="input-field"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                  />
                </div>
                <div className="button-group">
                  <button type="submit" className="button-primary" disabled={loading}>
                    <span>{loading ? 'Updating...' : 'Update Password'}</span>
                  </button>
                </div>
              </form>
            )}

            <button type="button" className="auth-secondary-action" onClick={() => onDone?.()} disabled={loading}>
              {message ? 'Continue to the app' : 'Go back'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
