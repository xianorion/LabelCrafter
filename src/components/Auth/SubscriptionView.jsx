import { useState } from 'react'
import { createBillingPortalSession, createCheckoutSession } from '../../api/stripe'
import { useAuth } from '../../context/AuthContext'
import '../../styles/SubscriptionView.css'

export default function SubscriptionView({ onBack, currentTier = null, tierLoading = false, tierError = null }) {
  const { signInWithGoogle, user } = useAuth()
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [error, setError] = useState('')
  const isFreePlan = currentTier === 'free'
  const isHobbyPlan = currentTier === 'hobby'
  const isUnlimitedPlan = currentTier === 'unlimited'
  const isCheckingCurrentPlan = Boolean(user && tierLoading)

  const startGoogleFlow = async () => {
    if (user) return
    setError('')
    setIsSigningIn(true)

    try {
      await signInWithGoogle({ redirectTo: `${window.location.origin}/?route=pricing` })
    } catch (signInError) {
      setError(signInError.message || 'Google sign-in could not be started.')
      setIsSigningIn(false)
    }
  }

  const openBillingSession = async (createSession) => {
    if (!user) return startGoogleFlow();
    setError('');
    setIsSigningIn(true);
    try {
      const result = await createSession()
      window.location.assign(result.url);
    } catch (billingError) {
      setError(billingError.message || 'Billing request failed.');
      setIsSigningIn(false);
    }
  }


  const choosePlan = (plan) => {
    if (!user) return startGoogleFlow()
    if (isHobbyPlan || isUnlimitedPlan) return openBillingSession(createBillingPortalSession)
    return openBillingSession(() => createCheckoutSession(plan))
  }

  return (
    <main className="subscription-screen">
      <button type="button" className="subscription-back" onClick={onBack}>
        ← {user ? 'Back to account' : 'Back to sign in'}
      </button>
      <section className="subscription-header" aria-labelledby="subscription-title">
        <p className="login-kicker">Ready to get started?</p>
        <h1 id="subscription-title">Choose your plan</h1>
        <p>Choose the amount of label crafting that fits your shop.</p>
      </section>

      <div className="subscription-grid">
        <article className="subscription-card">
          <p className="subscription-card-label">For trying it out</p>
          <h2>Free</h2>
          <strong className="subscription-price">$0 <small>/ month</small></strong>
          <ul>
            <li>25 addresses per month</li>
            <li>PDF address extraction</li>
            <li>Printable labels</li>
            <li>Standard label sizing</li>
            <li>No credit card required</li>
          </ul>
          {isCheckingCurrentPlan ? (
            <p className="subscription-option-note">Checking your current plan...</p>
          ) : isFreePlan ? (
            <div className="current-plan-label">Current plan</div>
          ) : user ? (
            <p className="subscription-option-note">Your {currentTier} plan is active. Manage it below.</p>
          ) : (
            <div className="current-plan-label">Sign in to get started</div>
          )}
        </article>

        <article className="subscription-card featured">
          <span className="subscription-badge">Recommended</span>
          <p className="subscription-card-label">For regular batches</p>
          <h2>Hobby</h2>
          <strong className="subscription-price">$5 <small>/ month</small></strong>
          <ul>
            <li>250 addresses per month</li>
            <li>PDF address extraction</li>
            <li>Printable labels</li>
            <li>Custom label resizing</li>
            <li>Excellet for Hobbists</li>
          </ul>
          {isCheckingCurrentPlan ? (
            <p className="subscription-option-note">Checking your current plan...</p>
          ) : isHobbyPlan ? (
            <button type="button" className="subscription-button primary" onClick={() => openBillingSession(createBillingPortalSession)} disabled={isSigningIn}>Manage subscription</button>
          ) : isUnlimitedPlan ? (
            <button type="button" className="subscription-button primary" onClick={() => choosePlan('hobby')} disabled={isSigningIn}>
              {isSigningIn ? 'Opening billing settings...' : 'Downgrade to Hobby'}
            </button>
          ) : (
            <button type="button" className="subscription-button primary" onClick={() => choosePlan('hobby')} disabled={isSigningIn}>
              {isSigningIn ? 'Opening checkout...' : user ? 'Upgrade to Hobby' : 'Upgrade to Hobby'}
            </button>
          )}
        </article>

        <article className="subscription-card">
          <p className="subscription-card-label">For bigger batches</p>
          <h2>Unlimited</h2>
          <strong className="subscription-price">$10 <small>/ month</small></strong>
          <ul>
            <li>Unlimited addresses</li>
            <li>PDF address extraction</li>
            <li>Printable labels</li>
            <li>Custom label resizing</li>
            <li>For higher-volume sellers and creators</li>
          </ul>
          {isCheckingCurrentPlan ? (
            <p className="subscription-option-note">Checking your current plan...</p>
          ) : isUnlimitedPlan ? (
            <button type="button" className="subscription-button secondary" onClick={() => openBillingSession(createBillingPortalSession)} disabled={isSigningIn}>Manage subscription</button>
          ) : (
            <button type="button" className="subscription-button secondary" onClick={() => choosePlan('unlimited')} disabled={isSigningIn}>
            {isSigningIn ? 'Opening checkout...' : user ? 'Upgrade to Unlimited' : 'Upgrade to Unlimited'}
            </button>
          )}
        </article>
      </div>
      {tierError && <p className="login-error subscription-error" role="alert">We could not verify your plan with Stripe. The displayed tier may be out of date; reload the page to try again.</p>}
      {error && <p className="login-error subscription-error" role="alert">{error}</p>}
    </main>
  )
}
