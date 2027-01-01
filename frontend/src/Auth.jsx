import React, { useState } from 'react';
import { supabase, supabaseConfigError, getRedirectUrl } from './supabaseClient';
import { getAuthErrorMessage, validateEmail, validatePassword } from './authErrors';
import signinImage from './assets/signin.png';
import signupImage from './assets/signup.png';
import photoboothLogo from './assets/Logo.png';

const EMPTY_FORM = { name: '', email: '', password: '', confirmPassword: '' };

const EyeIcon = ({ off }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    stroke-width="1.5"
    stroke="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    {off ? (
      <>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c5.4 0 9 4 9 4a17 17 0 0 1-2.9 3.7M6.2 6.5A16.9 16.9 0 0 0 5 10c0 2 .8 3.7 2 4.9M9.9 9.9a3 3 0 0 0 4.2 4.2"
        />
      </>
    ) : (
      <>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
        />
        <circle cx="12" cy="12" r="3.2" />
      </>
    )}
  </svg>
);

export default function Auth() {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isLogin, setIsLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState(null);

  const updateField = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const switchMode = () => {
    setIsLogin((prev) => !prev);
    setForm(EMPTY_FORM);
    setShowPassword(false);
    setMessage(null);
  };

  const handleAuth = async (event) => {
    event.preventDefault();
    if (loading) return;

    const email = form.email.trim();

    const emailError = validateEmail(email);
    if (emailError) {
      setMessage({ type: 'error', text: emailError });
      return;
    }

    const passwordError = validatePassword(form.password);
    if (passwordError) {
      setMessage({ type: 'error', text: passwordError });
      return;
    }

    if (!isLogin && form.password !== form.confirmPassword) {
      setMessage({ type: 'error', text: 'Passwords do not match. Please try again.' });
      return;
    }

    if (!isLogin && !form.name.trim()) {
      setMessage({ type: 'error', text: 'Please enter your full name.' });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      if (isLogin) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password: form.password });
        if (error) throw error;

        if (!data.session) {
          setMessage({ type: 'error', text: 'Sign in did not complete. Please try again.' });
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password: form.password,
          options: { data: { full_name: form.name.trim() } },
        });
        if (error) throw error;

        if (data.session) {
          setMessage({ type: 'success', text: 'Account created. Signing you in...' });
        } else {
          setIsLogin(true);
          setForm(EMPTY_FORM);
          setMessage({
            type: 'success',
            text: 'Account created! Check your email for the verification link, then sign in.',
          });
        }
      }
    } catch (error) {
      setMessage({ type: 'error', text: getAuthErrorMessage(error) });
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    if (loading) return;

    const email = form.email.trim();
    const emailError = validateEmail(email);
    if (emailError) {
      setMessage({ type: 'error', text: `${emailError} You need your email address to reset your password.` });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const redirectTo = getRedirectUrl();
      if (!redirectTo) {
        setMessage({
          type: 'error',
          text: 'Password reset is unavailable in this build. Set VITE_SUPABASE_REDIRECT_URL in frontend/.env to the address this app is served from.',
        });
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      setMessage({ type: 'success', text: 'Password reset link sent! Please check your email.' });
    } catch (error) {
      setMessage({ type: 'error', text: getAuthErrorMessage(error) });
    } finally {
      setLoading(false);
    }
  };

  if (supabaseConfigError) {
    return (
      <div className="auth-container">
        <div className="auth-card auth-card--single">
          <div className="auth-form-column">
            <div className="auth-form-container">
              <img src={photoboothLogo} alt="KOLOMPURE-PHOTOBOOTH Logo" className="auth-logo" />
              <h1 className="auth-title">Setup required</h1>
              <p className="auth-message">{supabaseConfigError}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const inputClass = 'input-field';
  const showConfirm = !isLogin;

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-image-column">
          <img
            src={isLogin ? signinImage : signupImage}
            alt={isLogin ? 'Sign In illustration' : 'Sign Up illustration'}
          />
        </div>
        <div className="auth-form-column">
          <div className="auth-form-container">
            <img src={photoboothLogo} alt="KOLOMPURE-PHOTOBOOTH Logo" className="auth-logo" />
            <h1 className="auth-title">{isLogin ? 'Login' : 'Create Account'}</h1>

            {message && (
              <p
                className={`auth-message auth-message--${message.type}`}
                role={message.type === 'error' ? 'alert' : 'status'}
              >
                {message.text}
              </p>
            )}

            <form className="auth-form" onSubmit={handleAuth} noValidate>
              {showConfirm && (
                <div className="input-group">
                  <label htmlFor="name">Full Name</label>
                  <input
                    id="name"
                    className={inputClass}
                    type="text"
                    placeholder="e.g., John Doe"
                    value={form.name}
                    required
                    autoComplete="name"
                    onChange={updateField('name')}
                  />
                </div>
              )}

              <div className="input-group">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  className={inputClass}
                  type="email"
                  placeholder="your@email.com"
                  value={form.email}
                  required
                  autoComplete="email"
                  onChange={updateField('email')}
                />
              </div>

              <div className="input-group">
                <label htmlFor="password">Password</label>
                <div className="password-field">
                  <input
                    id="password"
                    className={`${inputClass} password-input`}
                    type={showPassword ? 'text' : 'password'}
                    placeholder={isLogin ? 'Your password' : 'Your password (min. 6 characters)'}
                    value={form.password}
                    required
                    autoComplete={isLogin ? 'current-password' : 'new-password'}
                    onChange={updateField('password')}
                  />
                  <button
                    type="button"
                    className="password-toggle-icon"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    tabIndex={0}
                  >
                    <EyeIcon off={showPassword} />
                  </button>
                </div>
              </div>

              {showConfirm && (
                <div className="input-group">
                  <label htmlFor="confirm-password">Confirm Password</label>
                  <div className="password-field">
                    <input
                      id="confirm-password"
                      className={`${inputClass} password-input`}
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Your password"
                      value={form.confirmPassword}
                      required
                      autoComplete="new-password"
                      onChange={updateField('confirmPassword')}
                    />
                    <button
                      type="button"
                      className="password-toggle-icon"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      tabIndex={0}
                    >
                      <EyeIcon off={showPassword} />
                    </button>
                  </div>
                </div>
              )}

              {isLogin && (
                <div className="form-footer-row">
                  <button
                    type="button"
                    className="forgot-password-link"
                    onClick={handlePasswordReset}
                    disabled={loading}
                  >
                    Forgot Password?
                  </button>
                </div>
              )}

              <div className="button-group">
                <button className="button-primary" type="submit" disabled={loading}>
                  {loading ? 'Loading...' : isLogin ? 'Sign In' : 'Sign Up'}
                </button>
              </div>
            </form>

            <p className="toggle-auth">
              {isLogin ? "Don't have an account? " : 'Already have an account? '}
              <button type="button" className="auth-link" onClick={switchMode}>
                {isLogin ? 'Sign Up' : 'Login'}
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}