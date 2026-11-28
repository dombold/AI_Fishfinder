'use client'

import { useState, type Ref } from 'react'

interface Props {
  /** Return to the sign-in view */
  onBack: () => void
  /** Lets a parent (e.g. AuthModal) focus the email field */
  inputRef?: Ref<HTMLInputElement>
  autoFocus?: boolean
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.8125rem',
  fontWeight: 600,
  color: 'var(--color-mist)',
  marginBottom: '0.375rem',
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
}

const linkButtonStyle: React.CSSProperties = {
  color: 'var(--color-seafoam)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  fontWeight: 500,
  fontSize: '0.875rem',
  padding: 0,
  fontFamily: 'var(--font-body)',
}

/** "Reset Password" view: asks for an email and calls /api/auth/forgot-password. */
export default function ForgotPasswordForm({ onBack, inputRef, autoFocus }: Props) {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!res.ok) {
        const data = await res.json()
        setError(data.error ?? 'Something went wrong')
      } else {
        setSent(true)
      }
    } catch {
      setError('Network error — please try again')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', marginBottom: '0.5rem', color: 'var(--color-foam)' }}>
        Reset Password
      </h2>
      <p style={{ color: 'var(--color-mist)', fontSize: '0.875rem', marginBottom: '1.5rem', lineHeight: 1.6 }}>
        Enter your email and we&apos;ll send you a reset link.
      </p>

      {error && (
        <div role="alert" style={{ background: 'rgba(224,92,42,0.15)', border: '1px solid rgba(224,92,42,0.4)', borderRadius: '0.5rem', padding: '0.75rem 1rem', marginBottom: '1.25rem', color: 'var(--color-warning)', fontSize: '0.875rem' }}>
          {error}
        </div>
      )}

      {sent ? (
        <div role="status" style={{ background: 'rgba(46,204,138,0.12)', border: '1px solid rgba(46,204,138,0.3)', borderRadius: '0.5rem', padding: '0.875rem 1rem', marginBottom: '1.25rem', color: 'var(--color-success)', fontSize: '0.875rem', lineHeight: 1.6 }}>
          If that email is registered, a reset link has been sent. Check your inbox.
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label htmlFor="forgot-email" style={labelStyle}>Email</label>
              <input
                id="forgot-email"
                ref={inputRef}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                autoFocus={autoFocus}
              />
            </div>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !email.trim()}
              style={{ width: '100%', justifyContent: 'center', marginTop: '0.5rem' }}
            >
              {loading ? (
                <span style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                  <span className="wave-bar" /><span className="wave-bar" /><span className="wave-bar" />
                  &nbsp;Sending…
                </span>
              ) : 'Send Reset Link'}
            </button>
          </div>
        </form>
      )}

      <p style={{ marginTop: '1.25rem', textAlign: 'center' }}>
        <button type="button" onClick={onBack} style={linkButtonStyle}>
          ← Back to sign in
        </button>
      </p>
    </>
  )
}
