import { supabase } from '../../lib/supabaseClient'

export async function loadAccountData(userId) {
  const [tierResult, usageResult] = await Promise.all([
    supabase.from('user_tiers').select('tier').eq('user_id', userId).maybeSingle(),
    supabase.rpc('get_user_usage'),
  ])

  return {
    tierData: tierResult.data,
    tierError: tierResult.error,
    usageData: usageResult.data,
    usageError: usageResult.error,
  }
}
