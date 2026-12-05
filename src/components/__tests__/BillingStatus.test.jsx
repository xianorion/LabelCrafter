import { render, screen, waitFor } from '@testing-library/react'
import BillingStatus from '../Auth/BillingStatus'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabaseClient'

jest.mock('../../context/AuthContext', () => ({
  useAuth: jest.fn(),
}))

jest.mock('../../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
    },
  },
}))

describe('BillingStatus', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/billing/success?session_id=cs_test_123')
    useAuth.mockReturnValue({ refreshAccount: jest.fn() })
    supabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'access-token' } },
      error: null,
    })
    window.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ tier: 'hobby', subscriptionStatus: 'active' }),
    })
  })

  afterEach(() => {
    jest.clearAllMocks()
    delete window.fetch
  })

  it('confirms the checkout session and refreshes the account plan', async () => {
    const refreshAccount = jest.fn()
    useAuth.mockReturnValue({ refreshAccount })

    render(<BillingStatus />)

    expect(await screen.findByText('Your account plan has been updated.')).toBeInTheDocument()
    expect(window.fetch).toHaveBeenCalledWith('/api/confirm-checkout-session', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ sessionId: 'cs_test_123' }),
    }))
    await waitFor(() => expect(refreshAccount).toHaveBeenCalled())
  })
})