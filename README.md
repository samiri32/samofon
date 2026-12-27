# Samofon

![Samofon in the silver finish, playing the second of six discs](docs/samofon.png)

A desktop disc player for Mac and Windows that controls Spotify. Each disc is an
album, a playlist or your own mix. The rack holds as many as you like, six on show at a
time.

## Run it

To just use Samofon, download it from the
[releases page](https://github.com/samiri32/samofon/releases). To run the code, you need
Node.js 22.12 or newer.

```bash
npm install
npx install-electron
npm run dev
```

The demo discs animate but make no sound. For music, choose **Open rack**, then
**Add discs**, then **Connect Spotify**. You need Spotify Premium and the
Spotify app, which is where the sound comes from.

The built-in Client ID works only for its owner and up to five accounts added
under User Management in the Spotify developer dashboard. Anyone else can enter
their own under **Use your own Client ID**.

A disc can also be a mix of songs you pick: **Open rack**, then **New mix disc**.
Mixes are saved on that computer only.

## Extras

- **Songs** lists what is on the disc. Click one to jump to it.
- **Cover**, beside a disc in the rack or a song under **Songs**, lets you choose or draw
  your own cover. A song's cover shows on the disc while it plays. Covers stay on
  that computer unless you share them.
- **Friends** starts a group or joins one with an invite code. **Share design**, under a
  cover you made, shows it to the group. Click a friend's cover to use it.
- Drag discs in the rack to reorder them, or use Alt with the up and down keys.
- **Options** has the finishes, the wall colour, the sounds and the sleep timer.

## Give someone a disc

Open a mix disc, choose or draw a cover, then **Give this disc**. Save it as a
`.samofon` file for friends with Samofon, or as a web page for everyone else. The
file holds the title, cover, note, your name and the list of songs, not the
music itself.

## Mini player

The **Mini player** button shrinks Samofon to a small window that stays on top of
other apps: the current disc with its keys under it. Hover over it and the rack's
discs roll out beside it. Click one to play it. Drag the player anywhere, and the
discs tuck away while you do. It reopens where you left it.

Samofon also lives in the menu bar (the system tray on Windows). Click its icon
to show or hide the mini player, or right-click it for controls and Quit. On a
Mac, closing the window leaves Samofon running there. Quitting pauses its music.

## Keys

| Key | Action |
| --- | --- |
| 1 to 6 | Play that disc |
| Space | Play or pause |
| Left, Right | Previous or next track |
| Up, Down | Flip through the rack, six discs at a time. In the mini player, change disc |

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
- `server`: the Cloudflare Worker and database behind groups.
- `src/renderer/src/player.ts`: what is playing and what happens next.
- `src/renderer/src/scene.ts`: the 3D player.
