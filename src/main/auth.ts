import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { app, safeStorage, shell } from 'electron'

/** Public by design: sign-in uses PKCE, so there is no secret to protect. */
const BUILT_IN_CLIENT_ID = '299d2dd179204d84a19f5d645f3900d8'
const PORT = 8888
export const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`
const TOKEN_URL = 'https://accounts.spotify.com/api/token'
const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-library-read',
  'playlist-read-private',
  'playlist-read-collaborative'
].join(' ')
const LOGIN_TIMEOUT_MS = 5 * 60_000

interface Tokens {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

interface TokenResponse {
  access_token: string
  refresh_token?: string
  expires_in: number
}

const configPath = () => join(app.getPath('userData'), 'spotify.json')
const tokenPath = () => join(app.getPath('userData'), 'spotify-session.bin')

let tokens: Tokens | null | undefined
let refreshing: Promise<string> | null = null
let cancelLogin: (() => void) | null = null

export function customClientId(): string {
  try {
    return JSON.parse(readFileSync(configPath(), 'utf8')).clientId ?? ''
  } catch {
    return ''
  }
}

const activeClientId = () => customClientId() || BUILT_IN_CLIENT_ID

function loadTokens(): Tokens | null {
  if (tokens !== undefined) return tokens
  try {
    tokens = existsSync(tokenPath())
      ? (JSON.parse(safeStorage.decryptString(readFileSync(tokenPath()))) as Tokens)
      : null
  } catch {
    tokens = null
  }
  return tokens
}

function saveTokens(response: TokenResponse, previousRefresh = ''): Tokens {
  tokens = {
    accessToken: response.access_token,
    refreshToken: response.refresh_token ?? previousRefresh,
    expiresAt: Date.now() + response.expires_in * 1000
  }
  // Without OS encryption the session is kept in memory only.
  if (safeStorage.isEncryptionAvailable()) {
    writeFileSync(tokenPath(), safeStorage.encryptString(JSON.stringify(tokens)), { mode: 0o600 })
  }
  return tokens
}

export const isConnected = () => loadTokens() !== null

export function disconnect(): void {
  tokens = null
  rmSync(tokenPath(), { force: true })
}

async function requestTokens(body: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams(body) })
  if (!response.ok) {
    const detail = (await response.json().catch(() => ({}))) as { error?: string }
    if (detail.error === 'invalid_grant') {
      disconnect()
      throw new Error('Your Spotify sign-in has expired. Connect again.')
    }
    throw new Error(`Spotify refused the sign-in (${detail.error ?? response.status}).`)
  }
  return (await response.json()) as TokenResponse
}

export async function accessToken(forceRefresh = false): Promise<string> {
  const current = loadTokens()
  if (!current) throw new Error('Connect Spotify first.')
  if (!forceRefresh && current.expiresAt - Date.now() > 60_000) return current.accessToken
  refreshing ??= requestTokens({
    grant_type: 'refresh_token',
    refresh_token: current.refreshToken,
    client_id: activeClientId()
  })
    .then((response) => saveTokens(response, current.refreshToken).accessToken)
    .finally(() => (refreshing = null))
  return refreshing
}

/** Waits for Spotify to send the browser back to the loopback address. */
function waitForCode(state: string, onListening: () => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      clearTimeout(timer)
      cancelLogin = null
      server.close()
      settle()
    }
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', REDIRECT_URI)
      if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) {
        response.writeHead(404).end()
        return
      }
      const code = url.searchParams.get('code')
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' })
      response.end(
        `<title>Samofon</title><body style="font:18px Helvetica,Arial,sans-serif;margin:20vh auto;max-width:26em">${
          code ? 'Spotify is connected. You can close this tab.' : 'Spotify was not connected. You can close this tab.'
        }`
      )
      finish(() => (code ? resolve(code) : reject(new Error('Spotify access was declined.'))))
    })
    const timer = setTimeout(
      () => finish(() => reject(new Error('The Spotify sign-in timed out. Try again.'))),
      LOGIN_TIMEOUT_MS
    )
    cancelLogin = () => finish(() => reject(new Error('A newer sign-in replaced this one.')))
    server.once('error', () =>
      finish(() => reject(new Error(`Port ${PORT} is in use by another app. Close it and try again.`)))
    )
    server.listen(PORT, '127.0.0.1', onListening)
  })
}

export async function connect(customId: string): Promise<void> {
  const clientId = customId || BUILT_IN_CLIENT_ID
  if (!/^[0-9a-f]{32}$/i.test(clientId)) {
    throw new Error('That is not a Client ID. It should be 32 letters and numbers.')
  }
  cancelLogin?.()
  const verifier = randomBytes(48).toString('base64url')
  const state = randomBytes(16).toString('base64url')
  const query = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    scope: SCOPES,
    state
  })
  const code = await waitForCode(state, () => {
    void shell.openExternal(`https://accounts.spotify.com/authorize?${query}`)
  })
  const response = await requestTokens({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier
  })
  if (clientId === BUILT_IN_CLIENT_ID) rmSync(configPath(), { force: true })
  else writeFileSync(configPath(), JSON.stringify({ clientId }))
  saveTokens(response)
}
