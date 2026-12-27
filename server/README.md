# Samofon group server

A Cloudflare Worker with a D1 database. It holds groups, their members' names and the
covers people chose to share. Invite codes and sign-ins are stored only as hashes.

## Run it on your own computer

No Cloudflare account needed. Data stays in `server/.wrangler`.

```bash
npm --prefix server ci
npm run server
```

Samofon uses the online server unless told otherwise:

```bash
MAIN_VITE_GROUP_SERVER=http://127.0.0.1:8787 npm run dev
```

## Put changes online

It runs on Cloudflare's free plan, which stops at its limits instead of charging.

```bash
cd server
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

## Test it

```bash
npm --prefix server test
```
