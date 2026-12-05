import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { loadAccountData } from '../api/supabase/account'
import { getCurrentSession, signInWithGoogle, signOut, subscribeToAuthState } from '../api/supabase/auth'
import { syncSubscription } from '../api/stripe'
import { getTierConfig, TIER_CONFIG } from '../config/tierConfig'

const AuthContext = createContext(undefined)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [user, setUser] = useState(null)
  const [userMetadata, setUserMetadata] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tier, setTier] = useState('free')
  const [tierLoading, setTierLoading] = useState(false)
  const [tierError, setTierError] = useState(null)
  const [addressesProcessed, setAddressesProcessed] = useState(null)
  const [addressesRemaining, setAddressesRemaining] = useState(null)
  const [addressLimit, setAddressLimit] = useState(null)
  const [lastResetDate, setLastResetDate] = useState(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [accountRefreshKey, setAccountRefreshKey] = useState(0)

  useEffect(() => {
    let mounted = true

    const updateAuthState = (nextSession) => {
      if (!mounted) {
        return
      }

      const nextUser = nextSession?.user || null
      setSession(nextSession)
      setUser(nextUser)
      setUserMetadata(nextUser?.user_metadata || null)
      setTierLoading(Boolean(nextUser))
      setUsageLoading(Boolean(nextUser))
      setLoading(false)
    }

    getCurrentSession().then(updateAuthState)

    const unsubscribe = subscribeToAuthState((_event, nextSession) => {
      updateAuthState(nextSession)
    })

    return () => {
      mounted = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    let mounted = true

    const loadAccountDetails = async (reconcileSubscription = false) => {
      if (!user) {
        setTier('free')
        setTierError(null)
        setTierLoading(false)
        setAddressesProcessed(null)
        setAddressesRemaining(null)
        setAddressLimit(null)
        setLastResetDate(null)
        setUsageLoading(false)
        return
      }

      setTierLoading(true)
      setUsageLoading(true)
      let tierData
      let nextTierError
      let usageData
      let usageError
      let subscriptionSyncError

      if (reconcileSubscription) {
        try {
          await syncSubscription()
        } catch (error) {
          subscriptionSyncError = error
        }
      }

      try {
        const accountData = await loadAccountData(user.id)
        tierData = accountData.tierData
        nextTierError = accountData.tierError
        usageData = accountData.usageData
        usageError = accountData.usageError
      } catch (accountError) {
        tierData = null
        nextTierError = accountError
        usageData = null
        usageError = accountError
      }

      if (!mounted) {
        return
      }

      const usageRecord = Array.isArray(usageData) ? usageData[0] : usageData
      const usageTier = usageRecord?.tier
      const nextTier = TIER_CONFIG[usageTier] ? usageTier : TIER_CONFIG[tierData?.tier] ? tierData.tier : 'free'
      setTier(nextTier)
      setTierError(subscriptionSyncError || nextTierError || usageError || (usageTier && !TIER_CONFIG[usageTier] ? new Error('Invalid tier') : null))
      setAddressesProcessed(usageError ? null : usageRecord?.addresses_processed ?? 0)
      setAddressesRemaining(usageError ? null : usageRecord?.addresses_remaining ?? null)
      setAddressLimit(usageError ? null : usageRecord?.address_limit ?? null)
      setLastResetDate(usageError ? null : usageRecord?.last_reset_date ?? null)
      setTierLoading(false)
      setUsageLoading(false)
    }

    loadAccountDetails(true)
    const handleUsageUpdated = () => loadAccountDetails()
    window.addEventListener('usage-updated', handleUsageUpdated)

    return () => {
      mounted = false
      window.removeEventListener('usage-updated', handleUsageUpdated)
    }
  }, [accountRefreshKey, user])

  const refreshAccount = useCallback(() => setAccountRefreshKey((current) => current + 1), [])

  const value = useMemo(() => ({
    session,
    user,
    userMetadata,
    loading,
    signInWithGoogle,
    signOut,
    refreshAccount,
    tier,
    tierConfig: getTierConfig(tier),
    tierLoading,
    tierError,
    addressesProcessed,
    addressesRemaining,
    addressLimit,
    lastResetDate,
    usageLoading,
  }), [addressLimit, addressesProcessed, addressesRemaining, lastResetDate, loading, refreshAccount, session, tier, tierError, tierLoading, usageLoading, user, userMetadata])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }

  return context
}
