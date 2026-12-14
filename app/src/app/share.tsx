import { Redirect, useLocalSearchParams } from 'expo-router'

export default function ShareRedirectScreen() {
  const params = useLocalSearchParams<{ text?: string; shareText?: string }>()
  const raw = params.shareText ?? params.text ?? ''
  return <Redirect href={raw ? { pathname: '/', params: { shareText: raw } } : '/'} />
}
