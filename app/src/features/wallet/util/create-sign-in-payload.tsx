import { Account, type SignInPayload, type SolanaClusterId } from '@wallet-ui/react-native-kit'

import { WalletSignInSession } from '@/features/wallet/util/create-sign-in-session'

const API_BASE = (process.env.EXPO_PUBLIC_API_BASE_URL || 'https://called-it-api.vercel.app').replace(/\/+$/, '')
export const APP_URI = API_BASE
export const APP_DOMAIN = (() => {
  try {
    return new URL(API_BASE).host
  } catch {
    return 'called-it-api.vercel.app'
  }
})()
export const EXPIRES_AT_SECONDS = 60

export function createSignInPayload({
  account,
  cluster,
  session,
  statement,
}: {
  account: Account
  cluster: SolanaClusterId
  session: WalletSignInSession
  statement: string
}): SignInPayload {
  const issuedAt = session.issuedAt.toISOString()
  const uri = APP_URI

  return {
    address: account.address.toString(),
    chainId: cluster,
    domain: APP_DOMAIN,
    expirationTime: new Date(session.issuedAt.getTime() + EXPIRES_AT_SECONDS * 1000).toISOString(),
    issuedAt,
    nonce: session.nonce,
    notBefore: issuedAt,
    requestId: session.requestId,
    resources: [createAppResource('/settings'), createAppResource('/tools'), createAppResource('/wallet')].sort(),
    statement,
    uri,
    version: '1',
  }
}
function createAppResource(path: string) {
  return `${APP_URI.replace(/\/$/, '')}${path}`
}
