'use client'

import { useState, useEffect } from 'react'
import { listPendingCatches } from '@/lib/offline-db'

interface Props {
  onClick?: () => void
}

export default function PendingSyncBadge({ onClick }: Props) {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let active = true
    const refresh = () => {
      listPendingCatches().then(items => {
        if (active) setCount(items.length)
      })
    }

    refresh()
    window.addEventListener('catches-synced', refresh)
    window.addEventListener('pending-catches-changed', refresh)
    return () => {
      active = false
      window.removeEventListener('catches-synced', refresh)
      window.removeEventListener('pending-catches-changed', refresh)
    }
  }, [])

  if (count === 0) return null

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${count} catch${count !== 1 ? 'es' : ''} waiting to sync`}
      aria-label={`${count} pending catch${count !== 1 ? 'es' : ''} — tap to sync`}
      style={{
        background: 'rgba(201,168,76,0.15)',
        border: '1px solid rgba(201,168,76,0.35)',
        borderRadius: '20px',
        padding: '0.2rem 0.6rem',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.3rem',
        fontSize: '0.75rem',
        fontWeight: 600,
        color: '#C9A84C',
        whiteSpace: 'nowrap',
      }}
    >
      <span style={{ fontSize: '0.625rem' }}>⬆</span>
      {count}
    </button>
  )
}
