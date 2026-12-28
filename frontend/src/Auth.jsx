import React, { useState } from 'react';
import { supabase, supabaseConfigError, getRedirectUrl } from './supabaseClient';
import { getAuthErrorMessage, validateEmail, validatePassword } from './authErrors';
import signinImage from './assets/signin.png';
import signupImage from './assets/signup.png';
import photoboothLogo from './assets/photoboothlogo.png';

const EMPTY_FORM = { name: '', email: '', password: '', confirmPassword: '' };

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

        // A session is normally established synchronously here and App.jsx
        // swaps the view. If it is somehow missing, keep the user informed
        // rather than leaving them on a dead form.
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
          // Email confirmation is disabled on the project: the user is already in.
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
        <div className="auth-card" style={{ flexDirection: 'column', maxWidth: '520px', minHeight: 'auto' }}>
          <div className="auth-form-column">
            <div className="auth-form-container">
              <img src={photoboothLogo} alt="Photo Booth Logo" className="auth-logo" />
              <h1 className="header">Setup required</h1>
              <p className="auth-message">{supabaseConfigError}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-image-column">
          <img src={isLogin ? signinImage : signupImage} alt={isLogin ? 'Sign In illustration' : 'Sign Up illustration'} />
        </div>
        <div className="auth-form-column">
          <div className="auth-form-container">
            <img src={photoboothLogo} alt="Photo Booth Logo" className="auth-logo" />
             <h1 className="header">{isLogin ? 'Login' : 'Create Account'}</h1>

            {message && (
              <p className={`auth-message auth-message--${message.type}`} role={message.type === 'error' ? 'alert' : 'status'}>
                {message.text}
              </p>
            )}
            <form onSubmit={handleAuth} noValidate>
              {!isLogin && (
                <div className="input-group">
                  <label htmlFor="name">Full Name</label>
                  <input
                    id="name"
                    className="input-field"
                    type="text"
                    placeholder="e.g., John Doe"
                    value={form.name}
                    required={true}
                    autoComplete="name"
                    onChange={updateField('name')}
                  />
                </div>
              )}
              <div className="input-group">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  className="input-field"
                  type="email"
                  placeholder="your@email.com"
                  value={form.email}
                  required={true}
                  autoComplete="email"
                  onChange={updateField('email')}
                />
              </div>
              <div className="input-group">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  className="input-field"
                  type={showPassword ? 'text' : 'password'}
                  placeholder={isLogin ? 'Your password' : 'Your password (min. 6 characters)'}
                  value={form.password}
                  required={true}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  onChange={updateField('password')}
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
              {!isLogin && (
                <div className="input-group">
                  <label htmlFor="confirm-password">Confirm Password</label>
                  <input
                    id="confirm-password"
                    className="input-field"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Your password"
                    value={form.confirmPassword}
                    required={true}
                    autoComplete="new-password"
                    onChange={updateField('confirmPassword')}
                  />
                </div>
              )}
              {isLogin && (
                <button type="button" className="forgot-password-link" onClick={handlePasswordReset} disabled={loading}>
                  Forgot Password?
                </button>
              )}
              <div className="button-group">
                <button className="button-primary" type="submit" disabled={loading}>
                  <span>{loading ? 'Loading...' : isLogin ? 'Sign In' : 'Sign Up'}</span>
                </button>
              </div>
            </form>
            <p className="toggle-auth">
              {isLogin ? "Don't have an account? " : 'Already have an account? '}
              <span onClick={switchMode} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && switchMode()}>
                {isLogin ? 'Sign Up' : 'Login'}
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
