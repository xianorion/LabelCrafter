import dotenv from 'dotenv'
import express from 'express'
import { createClient } from '@supabase/supabase-js'
import Stripe from 'stripe'

dotenv.config({ path: '.env.local' })
dotenv.config({ path: '.env' })

const app = express()
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null
const appUrl = (process.env.APP_URL || process.env.DOMAIN || 'http://localhost:5173').replace(/\/$/, '')
const allowedPlans = {
  hobby: { priceId: process.env.STRIPE_HOBBY_PRICE_ID, tier: 'hobby' },
  unlimited: { priceId: process.env.STRIPE_UNLIMITED_PRICE_ID, tier: 'unlimited' },
}

const supabaseAdmin = process.env.SUPABASE_SECRET_KEY
  ? createClient(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null

app.use((request, response, next) => {
  response.setHeader('Access-Control-Allow-Origin', process.env.CLIENT_ORIGIN || appUrl)
  response.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  if (request.method === 'OPTIONS') return response.sendStatus(204)
  next()
})
app.use('/api/stripe-webhook', express.raw({ type: 'application/json' }))
app.use(express.json())

function requireConfiguration() {
  if (!stripe || !supabaseAdmin) throw new Error('Billing server configuration is incomplete')
}

async function authenticatedUser(request) {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await supabaseAdmin.auth.getUser(token)
  if (error) throw error
  return data.user
}

async function requireUser(request, response) {
  try {
    requireConfiguration()
  } catch (error) {
    console.error('Billing configuration is incomplete:', error.message)
    response.status(503).json({ error: 'Billing is not configured on the server.' })
    return null
  }

  try {
    const user = await authenticatedUser(request)
    if (!user) response.status(401).json({ error: 'Authentication required.' })
    return user
  } catch (error) {
    console.error('Authentication failed:', error.message)
    response.status(401).json({ error: 'Authentication required.' })
    return null
  }
}

async function getTierRecord(userId) {
  const { data, error } = await supabaseAdmin.from('user_tiers').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return data
}

async function ensureCustomer(user, tierRecord) {
  if (tierRecord?.stripe_customer_id) return tierRecord.stripe_customer_id
  const customer = await stripe.customers.create({
    email: user.email,
    name: user.user_metadata?.full_name || undefined,
    metadata: { supabase_user_id: user.id },
  })
  const query = tierRecord
    ? supabaseAdmin.from('user_tiers').update({ stripe_customer_id: customer.id }).eq('user_id', user.id)
    : supabaseAdmin.from('user_tiers').insert({ user_id: user.id, tier: 'free', stripe_customer_id: customer.id })
  const { error } = await query
  if (error) throw error
  return customer.id
}

async function writeTierRecord(userId, values) {
  const existing = await getTierRecord(userId)
  const payload = values
  const query = existing
    ? supabaseAdmin.from('user_tiers').update(payload).eq('user_id', userId)
    : supabaseAdmin.from('user_tiers').insert({ user_id: userId, tier: 'free', ...payload })
  const { error } = await query
  if (error) throw error
}

function subscriptionValues(subscription) {
  const priceId = subscription.items?.data?.[0]?.price?.id
  const plan = Object.values(allowedPlans).find((entry) => entry.priceId === priceId)
  const hasAccess = subscription.status === 'active' || subscription.status === 'trialing'
  return {
    tier: hasAccess && plan ? plan.tier : 'free',
    stripe_customer_id: typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id,
    stripe_subscription_id: subscription.id,
    subscription_status: subscription.status,
    current_period_start: subscription.current_period_start ? new Date(subscription.current_period_start * 1000).toISOString() : null,
    current_period_end: subscription.current_period_end ? new Date(subscription.current_period_end * 1000).toISOString() : null,
  }
}

async function findUserIdForSubscription(subscription) {
  const metadataUserId = subscription.metadata?.supabase_user_id
  if (metadataUserId) return metadataUserId
  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id
  const { data, error } = await supabaseAdmin.from('user_tiers').select('user_id').eq('stripe_customer_id', customerId).maybeSingle()
  if (error) throw error
  return data?.user_id
}

async function syncSubscription(subscription, expectedUserId) {
  const userId = await findUserIdForSubscription(subscription)
  if (!userId) {
    throw new Error(`Stripe subscription has no matching LabelCrafter user: ${subscription.id}`)
  }
  if (expectedUserId && userId !== expectedUserId) throw new Error('Stripe subscription does not belong to the authenticated user')
  await writeTierRecord(userId, subscriptionValues(subscription))
  return subscription
}

async function syncSubscriptionById(subscriptionId, expectedUserId) {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] })
  return syncSubscription(subscription, expectedUserId)
}

function stripeObjectId(value) {
  return typeof value === 'string' ? value : value?.id
}

async function reconcileUserSubscription(userId) {
  const tierRecord = await getTierRecord(userId)
  const customerId = tierRecord?.stripe_customer_id

  if (!customerId) {
    if (tierRecord?.stripe_subscription_id) {
      const subscription = await syncSubscriptionById(tierRecord.stripe_subscription_id, userId)
      return { tier: subscriptionValues(subscription).tier, subscriptionStatus: subscription.status }
    }
    if (tierRecord) {
      await writeTierRecord(userId, {
        tier: 'free',
        stripe_customer_id: null,
        stripe_subscription_id: null,
        subscription_status: null,
        current_period_start: null,
        current_period_end: null,
      })
    }
    return { tier: 'free', subscriptionStatus: null }
  }

  const subscriptionList = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 })
  const subscriptions = [...subscriptionList.data]
  let hasMore = subscriptionList.has_more
  let startingAfter = subscriptions.at(-1)?.id

  while (hasMore && startingAfter) {
    const nextPage = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100, starting_after: startingAfter })
    subscriptions.push(...nextPage.data)
    hasMore = nextPage.has_more
    startingAfter = nextPage.data.at(-1)?.id
  }

  const entitledSubscriptions = subscriptions.filter((subscription) => ['active', 'trialing'].includes(subscription.status))
  const candidates = entitledSubscriptions.length ? entitledSubscriptions : subscriptions
  const currentSubscription = candidates.sort((left, right) => right.created - left.created)[0]

  if (!currentSubscription) {
    await writeTierRecord(userId, {
      tier: 'free',
      stripe_customer_id: customerId,
      stripe_subscription_id: null,
      subscription_status: null,
      current_period_start: null,
      current_period_end: null,
    })
    return { tier: 'free', subscriptionStatus: null }
  }

  const subscription = await syncSubscriptionById(currentSubscription.id, userId)
  const values = subscriptionValues(subscription)
  return { tier: values.tier, subscriptionStatus: values.subscription_status }
}

async function processWebhook(event) {
  const eventRow = { event_id: event.id, event_type: event.type, processed_at: new Date().toISOString() }
  const { data: existing, error: lookupError } = await supabaseAdmin.from('stripe_webhook_events').select('event_id').eq('event_id', event.id).maybeSingle()
  if (lookupError) throw lookupError
  if (existing) return

  const object = event.data.object
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const subscriptionId = stripeObjectId(object.subscription)
    if (subscriptionId) await syncSubscriptionById(subscriptionId)
  } else if (event.type.startsWith('customer.subscription.')) {
    await syncSubscriptionById(object.id)
  } else if (event.type === 'invoice.payment_failed' || event.type === 'invoice.payment_succeeded') {
    const subscriptionId = stripeObjectId(object.subscription || object.parent?.subscription_details?.subscription)
    if (subscriptionId) await syncSubscriptionById(subscriptionId)
  }

  const { error } = await supabaseAdmin.from('stripe_webhook_events').insert(eventRow)
  if (error && error.code !== '23505') throw error
}

app.post('/api/create-checkout-session', async (request, response) => {
  const user = await requireUser(request, response)
  if (!user) return
  const plan = allowedPlans[request.body?.plan]
  if (!plan?.priceId) return response.status(400).json({ error: 'This plan is not configured.' })

  try {
    const tierRecord = await getTierRecord(user.id)
    const existingSubscription = tierRecord?.stripe_subscription_id
      ? await stripe.subscriptions.retrieve(tierRecord.stripe_subscription_id).catch(() => null)
      : null
    if (existingSubscription && ['active', 'trialing', 'past_due', 'unpaid', 'incomplete'].includes(existingSubscription.status)) {
      return response.status(409).json({ error: 'You already have a subscription. Manage it from your billing settings.' })
    }

    const customerId = await ensureCustomer(user, tierRecord)
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: plan.priceId, quantity: 1 }],
      client_reference_id: user.id,
      subscription_data: { metadata: { supabase_user_id: user.id } },
      success_url: `${appUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/billing/canceled`,
    })
    response.json({ url: session.url })
  } catch (error) {
    console.error('Checkout session creation failed:', error.message)
    response.status(500).json({ error: 'Unable to start checkout.' })
  }
})

app.post('/api/create-portal-session', async (request, response) => {
  const user = await requireUser(request, response)
  if (!user) return
  try {
    const tierRecord = await getTierRecord(user.id)
    if (!tierRecord?.stripe_customer_id) return response.status(409).json({ error: 'No billing account exists yet.' })
    const session = await stripe.billingPortal.sessions.create({ customer: tierRecord.stripe_customer_id, return_url: `${appUrl}/?route=pricing` })
    response.json({ url: session.url })
  } catch (error) {
    console.error('Billing portal session creation failed:', error.message)
    response.status(500).json({ error: 'Unable to open billing settings.' })
  }
})

app.post('/api/sync-subscription', async (request, response) => {
  const user = await requireUser(request, response)
  if (!user) return
  try {
    response.json(await reconcileUserSubscription(user.id))
  } catch (error) {
    console.error('Subscription reconciliation failed:', error.message)
    response.status(500).json({ error: 'Unable to verify your subscription with Stripe.' })
  }
})

app.post('/api/confirm-checkout-session', async (request, response) => {
  const user = await requireUser(request, response)
  if (!user) return
  const sessionId = request.body?.sessionId
  if (typeof sessionId !== 'string' || !sessionId) return response.status(400).json({ error: 'A checkout session ID is required.' })

  try {
    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId)
    if (checkoutSession.client_reference_id !== user.id) return response.status(403).json({ error: 'This checkout session does not belong to this account.' })
    if (checkoutSession.mode !== 'subscription' || checkoutSession.status !== 'complete') {
      return response.status(409).json({ error: 'The checkout session is not complete yet.' })
    }

    const subscriptionId = stripeObjectId(checkoutSession.subscription)
    if (!subscriptionId) return response.status(409).json({ error: 'The checkout session has no subscription yet.' })
    const subscription = await syncSubscriptionById(subscriptionId, user.id)
    response.json({ tier: subscriptionValues(subscription).tier, subscriptionStatus: subscription.status })
  } catch (error) {
    console.error('Checkout session confirmation failed:', error.message)
    response.status(500).json({ error: 'Unable to confirm your subscription yet.' })
  }
})

app.post('/api/stripe-webhook', async (request, response) => {
  if (!stripe || !supabaseAdmin || !process.env.STRIPE_WEBHOOK_SECRET) return response.sendStatus(500)
  let event
  try {
    event = stripe.webhooks.constructEvent(request.body, request.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET)
  } catch (error) {
    console.error('Stripe webhook signature verification failed:', error.message)
    return response.sendStatus(400)
  }
  try {
    await processWebhook(event)
    response.json({ received: true })
  } catch (error) {
    console.error('Stripe webhook processing failed:', error.message)
    response.sendStatus(500)
  }
})

export default app

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT || 4242)
  app.listen(port, () => console.log(`Billing server running on port ${port}`))
}
