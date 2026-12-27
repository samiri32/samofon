# Samofon

![Samofon playing the third of six discs](docs/samofon.png)

A desktop disc player for Mac and Windows that controls Spotify. Each disc is a
whole album or playlist. The rack holds as many as you like, six on show at a
time.

## Run it

Needs Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

The demo discs animate but make no sound. For music, choose **Open rack**, then
**Add from Spotify**, and follow the steps there. You need Spotify Premium and
the Spotify app, which is where the sound comes from.

## Keys

| Key | Action |
| --- | --- |
| 1 to 6 | Play that disc |
| Space | Play or pause |
| Left, Right | Previous or next track |

## Build an app

```bash
npm run dist:mac
npm run dist:win
```

Builds are unsigned, so macOS and Windows will warn before opening them on
another computer.

## How it fits together

- `src/main`: the window, Spotify sign-in (PKCE) and all network requests.
  Tokens are encrypted by the operating system and never reach the interface.
- `src/renderer/src/player.ts`: what is playing and what happens next.
- `src/renderer/src/scene.ts`: the 3D player.
