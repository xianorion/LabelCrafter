import { supabase } from '../../lib/supabaseClient'

export async function getCurrentSession() {
  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  return data.session
}

export function subscribeToAuthState(callback) {
  const { data: { subscription } } = supabase.auth.onAuthStateChange(callback)
  return () => subscription.unsubscribe()
}

export async function getAccessToken() {
  const session = await getCurrentSession()
  if (!session?.access_token) throw new Error('Your sign-in session has expired. Please sign in again.')
  return session.access_token
}

export async function signInWithGoogle({ redirectTo = window.location.origin } = {}) {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  })
  if (error) throw error
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}
