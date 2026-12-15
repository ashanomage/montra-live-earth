export interface Token {
  address: string
  symbol: string
  name: string
  image?: string
  url?: string
  price?: number
  marketCap?: number
  volume?: number
  liquidity?: number
  change?: number
  links?: { label: string; url: string }[]
  holders?: number
}
export interface Activity {
  id: string
  tradeId?: number
  token: Token
  kind: 'buy' | 'sell' | 'launch' | 'liquidity' | 'milestone'
  hash?: string
  time: number
  usd?: number
  hype?: number
  price?: number
  wallet?: string
  quote?: string
  amount?: number
}
