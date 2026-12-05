import { useEffect, useState } from 'react'
import { confirmCheckoutSession } from '../../api/stripe'
import { useAuth } from '../../context/AuthContext'

export default function BillingStatus({ canceled = false }) {
  const { refreshAccount } = useAuth()
  const [confirmation, setConfirmation] = useState('checking')
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (canceled) return undefined
    let active = true

    const confirmCheckout = async () => {
      const sessionId = new URLSearchParams(window.location.search).get('session_id')
      if (!sessionId) {
        setConfirmation('error')
        return
      }

      try {
        const result = await confirmCheckoutSession(sessionId)
        if (!active) return

        refreshAccount()
        setConfirmation(result.tier === 'free' ? 'pending' : 'confirmed')
      } catch {
        if (active) setConfirmation('error')
      }
    }

    confirmCheckout()
    return () => {
      active = false
    }
  }, [canceled, refreshAccount, retryCount])

  useEffect(() => {
    if (canceled) return
    refreshAccount()
  }, [canceled, refreshAccount])

  const isConfirmed = confirmation === 'confirmed'
  const isChecking = confirmation === 'checking'

  return (
    <main className="billing-screen">
      <div className="billing-card">
        <p className="login-kicker">LabelCrafter billing</p>
        <h1>{canceled ? 'Checkout was canceled.' : isConfirmed ? "You're all set!" : 'Confirming your subscription...'}</h1>
        <p>{canceled ? 'No changes were made to your plan.' : isConfirmed ? 'Your subscription is active.' : 'Your payment was received. We are checking the subscription status with Stripe.'}</p>
        {!canceled && <p role="status">{isChecking ? 'Checking your plan...' : isConfirmed ? 'Your account plan has been updated.' : 'Your plan is not confirmed yet. You can check again shortly.'}</p>}
        {!canceled && !isChecking && !isConfirmed && (
          <button type="button" className="subscription-button secondary" onClick={() => {
            setConfirmation('checking')
            setRetryCount((count) => count + 1)
          }}>
            Check subscription status again
          </button>
        )}
        <a className="subscription-button primary" href="/?route=pricing">Return to plans</a>
      </div>
    </main>
  )
}