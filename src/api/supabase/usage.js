import { supabase } from '../../lib/supabaseClient'

export async function incrementUserUsage(addressCount) {
  const { data, error } = await supabase.rpc('increment_user_usage', { p_address_count: addressCount })
  if (error) throw error
  return data
}
