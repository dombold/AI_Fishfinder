'use client'

import { useState, useEffect, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import MapPicker from '@/components/MapPicker'
import CoordInput from '@/components/CoordInput'
import SpeciesSelector from '@/components/SpeciesSelector'
import DashboardNav from '@/components/DashboardNav'
import ForecastGraphs from '@/components/ForecastGraphs'
import { checkFishingClosures } from '@/lib/regulations'
import type { PeriodSummary, TideEvent, WindHourlyPoint } from '@/lib/marine-api'

interface ForecastDay {
  date: string
  tides: TideEvent[]
  periods: PeriodSummary[]
  windHourly: WindHourlyPoint[]
  nearestStation?: string
}

type FishingType = 'beach' | 'boat'
type TargetType = 'pelagic' | 'demersal' | 'both'

function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function todayStr() { return localDateStr() }
function maxDateStr() {
  const d = new Date()
  d.setDate(d.getDate() + 7)
  return localDateStr(d)
}
const noopSubscribe = () => () => {}
const emptyString = () => ''

export default function DashboardPage() {
  const router = useRouter()

  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null)
  // Dates come from the browser's clock only — '' on the server avoids a UTC vs local-time
  // hydration mismatch. null = the user hasn't touched the field yet, so default to today.
  const minDate = useSyncExternalStore(noopSubscribe, todayStr, emptyString)
  const maxDate = useSyncExternalStore(noopSubscribe, maxDateStr, emptyString)
  const [startDateInput, setStartDate] = useState<string | null>(null)
  const [endDateInput, setEndDate] = useState<string | null>(null)
  const startDate = startDateInput ?? minDate
  const endDate = endDateInput ?? minDate
  const [fishingType, setFishingType] = useState<FishingType>('boat')
  const [targetType, setTargetType] = useState<TargetType>('pelagic')
  const [species, setSpecies] = useState<string[]>([])
  const [availableSpecies, setAvailableSpecies] = useState<string[]>([])

  const [minDepthM, setMinDepthM] = useState<number | null>(null)
  const [maxDepthM, setMaxDepthM] = useState<number | null>(null)
  const [maxDistanceKm, setMaxDistanceKm] = useState<number | null>(null)
  const [planInstructions, setPlanInstructions] = useState('')

  const [loading, setLoading] = useState(false)
  const [loadingStep, setLoadingStep] = useState('')
  const [error, setError] = useState('')

  // Forecast preview result, tagged with the request it answers so a stale one is never shown
  const [forecast, setForecast] = useState<{ key: string; days: ForecastDay[] | null } | null>(null)

  // Changing location or fishing setup invalidates the chosen species
  function handleLocationChange(loc: { lat: number; lng: number } | null) {
    setLocation(loc)
    setSpecies([])
  }
  function handleFishingTypeChange(ft: FishingType) {
    setFishingType(ft)
    setSpecies([])
  }
  function handleTargetTypeChange(tt: TargetType) {
    setTargetType(tt)
    setSpecies([])
  }

  // Fetch available species — filtered by location lat when available
  useEffect(() => {
    const latParam = location ? `&lat=${location.lat}` : ''
    fetch(`/api/species?fishingType=${fishingType}&targetType=${targetType}${latParam}`)
      .then(r => r.json())
      .then(d => setAvailableSpecies(d.species ?? []))
  }, [fishingType, targetType, location])

  // Closure warnings for the current location and setup (none without a location)
  const closureWarnings = location
    ? checkFishingClosures(location.lat, location.lng, fishingType, targetType, species)
    : []

  // Validate date range
  const dateError = (() => {
    if (!startDate || !endDate) return ''
    if (endDate < startDate) return 'End date must be on or after start date'
    const diff = Math.ceil((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400000)
    if (diff > 2) return 'Date range cannot exceed 3 days'
    return ''
  })()

  // Fetch forecast preview when location + valid dates are set
  const forecastUrl = location && startDate && endDate && !dateError
    ? `/api/forecast-preview?lat=${location.lat}&lng=${location.lng}&startDate=${startDate}&endDate=${endDate}`
    : null
  const forecastLoading = forecastUrl !== null && forecast?.key !== forecastUrl
  const forecastDays = forecastUrl !== null && forecast?.key === forecastUrl ? forecast.days : null
  useEffect(() => {
    if (!forecastUrl) return
    let active = true
    fetch(forecastUrl)
      .then(r => r.json())
      .then(d => { if (active) setForecast({ key: forecastUrl, days: d.days ?? null }) })
      .catch(() => { if (active) setForecast({ key: forecastUrl, days: null }) })
    return () => { active = false }
  }, [forecastUrl])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!location) { setError('Please select a location on the map'); return }
    if (species.length === 0) { setError('Please select at least one species'); return }
    if (dateError) { setError(dateError); return }
    setError('')
    setLoading(true)

    try {
      // Step 1: Create session
      setLoadingStep('Creating fishing session…')
      const sessionRes = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: location.lat,
          longitude: location.lng,
          startDate,
          endDate,
          fishingType,
          targetType,
          selectedSpecies: species,
          ...(minDepthM !== null && { minDepthM }),
          ...(maxDepthM !== null && { maxDepthM }),
          ...(maxDistanceKm !== null && { maxDistanceKm }),
          ...(planInstructions.trim() && { planInstructions: planInstructions.trim() }),
        }),
      })
      if (!sessionRes.ok) {
        const d = await sessionRes.json()
        throw new Error(d.error || 'Failed to create session')
      }
      const { sessionId } = await sessionRes.json()

      // Step 2: Fetch marine data
      setLoadingStep('Gathering ocean conditions…')
      await fetch('/api/marine-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })

      // Step 3: Generate AI plan
      setLoadingStep('AI is crafting your fishing plan…')
      await fetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })

      router.push(`/plan/${sessionId}`)
    } catch (err) {
      setError((err instanceof Error && err.message) || 'Something went wrong')
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'radial-gradient(ellipse at 30% 0%, #0E2A45 0%, #0B1929 55%, #061018 100%)' }}>
      <DashboardNav />

      <main style={{ maxWidth: '860px', margin: '0 auto', padding: '2rem 1.5rem' }}>
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', color: 'var(--color-foam)', marginBottom: '0.25rem' }}>
            Plan Your Fishing Trip
          </h1>
          <p style={{ color: 'var(--color-mist)', fontSize: '0.9375rem' }}>
            Select your location, dates and target species — we&apos;ll generate a personalised daily briefing.
          </p>
        </div>

        {/* Loading overlay */}
        {loading && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(11,25,41,0.92)', zIndex: 9000, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1.5rem' }}>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
              {[...Array(5)].map((_,i) => <span key={i} className="wave-bar" style={{ animationDelay: `${i*0.1}s` }} />)}
            </div>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: 'var(--color-foam)' }}>{loadingStep}</p>
            <p style={{ color: 'var(--color-mist)', fontSize: '0.875rem' }}>This may take up to 30 seconds…</p>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

            {/* Section 1: Location */}
            <section className="card" style={{ padding: '1.5rem' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: 'var(--color-foam)', marginBottom: '0.25rem' }}>1. Fishing Location</h2>
              <p style={{ color: 'var(--color-mist)', fontSize: '0.8125rem', marginBottom: '1rem' }}>Click the map to drop a pin, or enter coordinates below.</p>
              <MapPicker value={location} onChange={handleLocationChange} />
              <div style={{ marginTop: '0.75rem' }}>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Or enter coordinates</label>
                <CoordInput value={location} onChange={handleLocationChange} />
              </div>
            </section>

            {/* Section 2: Dates */}
            <section className="card" style={{ padding: '1.5rem' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: 'var(--color-foam)', marginBottom: '1rem' }}>2. Fishing Dates</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Start Date</label>
                  <input type="date" value={startDate} min={minDate} max={maxDate} onChange={e => { setStartDate(e.target.value); if (e.target.value > endDate) setEndDate(e.target.value) }} required />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>End Date</label>
                  <input type="date" value={endDate} min={startDate} max={maxDate} onChange={e => setEndDate(e.target.value)} required />
                </div>
              </div>
              {dateError && <p role="alert" style={{ color: 'var(--color-warning)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>{dateError}</p>}
              <p style={{ color: 'var(--color-mist)', fontSize: '0.75rem', marginTop: '0.625rem' }}>Up to 7 days in advance · Maximum 3-day range</p>
            </section>

            {/* Forecast Preview — appears once location + dates are set */}
            {forecastLoading && (
              <section className="card" style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ display: 'flex', gap: '4px', alignItems: 'flex-end' }}>
                  {[...Array(4)].map((_,i) => <span key={i} className="wave-bar" style={{ animationDelay: `${i*0.1}s`, height: `${10 + i*4}px` }} />)}
                </div>
                <p style={{ color: 'var(--color-mist)', fontSize: '0.875rem' }}>Loading wind &amp; tide forecast…</p>
              </section>
            )}
            {!forecastLoading && forecastDays && forecastDays.length > 0 && (() => {
              const start = new Date(forecastDays[0].date + 'T12:00:00')
              const end   = new Date(forecastDays[forecastDays.length - 1].date + 'T12:00:00')
              const rangeLabel = forecastDays.length === 1
                ? start.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })
                : `${start.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })} – ${end.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`
              const allWind  = forecastDays.flatMap(d => d.windHourly  ?? [])
              const allTides = forecastDays.flatMap(d => d.tides ?? [])
              const station  = forecastDays[0]?.nearestStation
              return (
                <section className="card" style={{ padding: '1.5rem' }}>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', color: 'var(--color-foam)', marginBottom: '0.25rem' }}>
                    Wind &amp; Tide Forecast
                  </h2>
                  <p style={{ color: 'var(--color-mist)', fontSize: '0.8125rem', marginBottom: '0.75rem' }}>
                    {rangeLabel}
                    {station && (
                      <span style={{ marginLeft: '0.75rem', color: 'var(--color-seafoam)', fontWeight: 500 }}>
                        · {station}
                      </span>
                    )}
                  </p>
                  <ForecastGraphs windHourly={allWind} tideData={allTides} />
                </section>
              )
            })()}

            {/* Section 3 & 4: Fishing Type + Target */}
            <section className="card" style={{ padding: '1.5rem' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: 'var(--color-foam)', marginBottom: '1rem' }}>3. Fishing Setup</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                <div>
                  <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.625rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Fishing Type</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {([['boat', 'Boat'], ['beach', 'Beach']] as [FishingType, string][]).map(([ft, label]) => (
                      <label key={ft} style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', cursor: 'pointer' }}>
                        <input type="radio" name="fishingType" value={ft} checked={fishingType === ft} onChange={() => handleFishingTypeChange(ft)} style={{ accentColor: 'var(--color-current)', width: 'auto' }} />
                        <span style={{ color: fishingType === ft ? 'var(--color-foam)' : 'var(--color-mist)', fontSize: '0.9375rem' }}>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.625rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Target Fish</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {(['pelagic', 'demersal', 'both'] as TargetType[]).map(tt => (
                      <label key={tt} style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', cursor: 'pointer' }}>
                        <input type="radio" name="targetType" value={tt} checked={targetType === tt} onChange={() => handleTargetTypeChange(tt)} style={{ accentColor: 'var(--color-current)', width: 'auto' }} />
                        <span style={{ color: targetType === tt ? 'var(--color-foam)' : 'var(--color-mist)', fontSize: '0.9375rem', textTransform: 'capitalize' }}>{tt}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Closure Warnings */}
            {closureWarnings.length > 0 && (
              <div role="alert">
                {closureWarnings.map((w, i) => (
                  <div key={i} style={{
                    background: w.severity === 'CLOSED' ? 'rgba(220,38,38,0.12)' : 'rgba(201,168,76,0.12)',
                    border: `1px solid ${w.severity === 'CLOSED' ? 'rgba(220,38,38,0.4)' : 'rgba(201,168,76,0.4)'}`,
                    borderRadius: '0.625rem',
                    padding: '1rem',
                    marginBottom: '0.5rem',
                  }}>
                    <p style={{ fontWeight: 700, color: w.severity === 'CLOSED' ? '#DC2626' : 'var(--color-sand)', fontSize: '0.875rem', marginBottom: '0.25rem' }}>
                      {w.severity === 'CLOSED' ? '⛔ FISHERY CLOSURE' : '⚠ SEASONAL RESTRICTION'}
                    </p>
                    <p style={{ color: 'var(--color-foam)', fontSize: '0.8125rem' }}>{w.message}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Section 5: Species */}
            <section className="card" style={{ padding: '1.5rem' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: 'var(--color-foam)', marginBottom: '0.25rem' }}>4. Target Species</h2>
              <p style={{ color: 'var(--color-mist)', fontSize: '0.8125rem', marginBottom: '1rem' }}>Select up to 4 species. List adjusts based on your fishing setup above.</p>
              <SpeciesSelector available={availableSpecies} selected={species} onChange={setSpecies} max={4} />
            </section>

            {/* Section 5: Plan Preferences */}
            <section className="card" style={{ padding: '1.5rem' }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', color: 'var(--color-foam)', marginBottom: '0.25rem' }}>5. Plan Preferences</h2>
              <p style={{ color: 'var(--color-mist)', fontSize: '0.8125rem', marginBottom: '1.25rem' }}>
                Optionally constrain the AI plan. Leave as &ldquo;Default&rdquo; to let the AI decide based on conditions.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1.25rem', marginBottom: '1.25rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Minimum Water Depth
                  </label>
                  <select
                    value={minDepthM ?? ''}
                    onChange={e => setMinDepthM(e.target.value === '' ? null : Number(e.target.value))}
                    style={{ width: '100%' }}
                  >
                    <option value="">Default</option>
                    <option value="5">5 m</option>
                    <option value="10">10 m</option>
                    <option value="20">20 m</option>
                    <option value="30">30 m</option>
                    <option value="50">50 m</option>
                    <option value="100">100 m</option>
                    <option value="200">200 m</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Maximum Water Depth
                  </label>
                  <select
                    value={maxDepthM ?? ''}
                    onChange={e => setMaxDepthM(e.target.value === '' ? null : Number(e.target.value))}
                    style={{ width: '100%' }}
                  >
                    <option value="">Default</option>
                    <option value="5">5 m</option>
                    <option value="10">10 m</option>
                    <option value="20">20 m</option>
                    <option value="30">30 m</option>
                    <option value="50">50 m</option>
                    <option value="100">100 m</option>
                    <option value="200">200 m</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Maximum Distance from Pin
                  </label>
                  <select
                    value={maxDistanceKm ?? ''}
                    onChange={e => setMaxDistanceKm(e.target.value === '' ? null : Number(e.target.value))}
                    style={{ width: '100%' }}
                  >
                    <option value="">Default</option>
                    <option value="5">5 km</option>
                    <option value="10">10 km</option>
                    <option value="20">20 km</option>
                    <option value="30">30 km</option>
                    <option value="50">50 km</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--color-mist)', marginBottom: '0.375rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Specific Instructions <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
                </label>
                <textarea
                  value={planInstructions}
                  onChange={e => setPlanInstructions(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="e.g. Focus on shallow reefs, avoid trolling, prefer morning starts…"
                  style={{ width: '100%', resize: 'vertical', minHeight: '72px' }}
                />
                {planInstructions.length > 400 && (
                  <p style={{ color: 'var(--color-mist)', fontSize: '0.75rem', marginTop: '0.25rem', textAlign: 'right' }}>
                    {planInstructions.length}/500
                  </p>
                )}
              </div>
            </section>

            {/* Error */}
            {error && (
              <div role="alert" style={{ background: 'rgba(224,92,42,0.15)', border: '1px solid rgba(224,92,42,0.4)', borderRadius: '0.625rem', padding: '0.875rem 1rem', color: 'var(--color-warning)', fontSize: '0.875rem' }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !!dateError || !location || species.length === 0 || !startDate || !endDate}
              style={{ width: '100%', justifyContent: 'center', fontSize: '1rem', padding: '0.875rem' }}
            >
              Generate Fishing Plan
            </button>
          </div>
        </form>
      </main>
    </div>
  )
}
