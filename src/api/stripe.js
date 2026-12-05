import { getAccessToken } from './supabase/auth'

async function postBillingRequest(endpoint, body = {}) {
  const accessToken = await getAccessToken()
  const response = await fetch(`/api/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Billing request failed.')
  return result
}

export function createCheckoutSession(plan) {
  return postBillingRequest('create-checkout-session', { plan })
}

export function createBillingPortalSession() {
  return postBillingRequest('create-portal-session')
}

export function confirmCheckoutSession(sessionId) {
  return postBillingRequest('confirm-checkout-session', { sessionId })
}

export function syncSubscription() {
  return postBillingRequest('sync-subscription')
}
