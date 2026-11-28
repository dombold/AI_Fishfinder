'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Pending invite count, or null if it couldn't be fetched (keep the last known count). */
async function fetchInviteCount(): Promise<number | null> {
  try {
    const res = await fetch('/api/invites')
    if (!res.ok) return null
    const data: { invites?: unknown[] } = await res.json()
    return data.invites?.length ?? 0
  } catch {
    return null
  }
}

export default function InviteBadge() {
  const [count, setCount] = useState(0)
  const router = useRouter()

  useEffect(() => {
    let active = true
    const refresh = () => {
      fetchInviteCount().then(n => {
        if (active && n !== null) setCount(n)
      })
    }

    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
    }
  }, [])

  if (count === 0) return null

  return (
    <button
      type="button"
      onClick={() => router.push('/invites')}
      title={`${count} pending group invite${count !== 1 ? 's' : ''}`}
      aria-label={`${count} pending group invite${count !== 1 ? 's' : ''} — tap to view`}
      style={{
        background: 'rgba(61,184,200,0.12)',
        border: '1px solid rgba(61,184,200,0.3)',
        borderRadius: '20px',
        padding: '0.2rem 0.6rem',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.3rem',
        fontSize: '0.75rem',
        fontWeight: 600,
        color: 'var(--color-seafoam)',
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ fontSize: '0.625rem' }}>✉</span>
      {count}
    </button>
  )
}
