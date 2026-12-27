import { readFile, stat, writeFile } from 'node:fs/promises'
import { app, dialog, shell } from 'electron'
import { GIFT_EXTENSION, GIFT_MAX_BYTES, giftPage, readGift, writeGift, type Gift } from '../shared/gift'
import type { Result } from '../shared/types'
import { mainWindow } from './window'

/** A gift opened before the window was ready to show it. */
let waiting: Result<Gift> | null = null
let ready = false

const filters = [{ name: 'Samofon disc', extensions: [GIFT_EXTENSION] }]
const isGiftPath = (path: string) => path.toLowerCase().endsWith(`.${GIFT_EXTENSION}`)

async function load(path: string): Promise<Result<Gift>> {
  try {
    if ((await stat(path)).size > GIFT_MAX_BYTES) throw new Error('That file is too big to be a Samofon disc.')
    return { ok: true, value: readGift(await readFile(path, 'utf8')) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'That disc could not be opened.' }
  }
}

async function receive(path: string): Promise<void> {
  const gift = await load(path)
  const window = mainWindow()
  if (ready && window) window.webContents.send('gift:opened', gift)
  else waiting = gift
}

/** Finds a disc file among the arguments Windows starts the app with. */
export function receiveFromArguments(args: string[]): void {
  const path = args.slice(1).find((arg) => !arg.startsWith('-') && isGiftPath(arg))
  if (path) void receive(path)
}

export function takeWaiting(): Result<Gift> | null {
  ready = true
  const gift = waiting
  waiting = null
  return gift
}

export const windowGone = () => (ready = false)

export async function choose(): Promise<Gift | null> {
  const { canceled, filePaths } = await dialog.showOpenDialog({ filters, properties: ['openFile'] })
  if (canceled) return null
  const gift = await load(filePaths[0])
  if (!gift.ok) throw new Error(gift.error)
  return gift.value
}

export async function save(unchecked: unknown, as: unknown): Promise<boolean> {
  // The same checks a friend's copy will apply, so a bad disc never leaves here.
  const gift = readGift(writeGift(unchecked as Gift))
  const page = as === 'page'
  const name = gift.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/^\.+/, '').trim() || 'Mix'
  const { canceled, filePath } = await dialog.showSaveDialog({
    defaultPath: `${app.getPath('desktop')}/${name}.${page ? 'html' : GIFT_EXTENSION}`,
    filters: page ? [{ name: 'Web page', extensions: ['html'] }] : filters
  })
  if (canceled || !filePath) return false
  await writeFile(filePath, page ? giftPage(gift) : writeGift(gift))
  shell.showItemInFolder(filePath)
  return true
}

export function listenForFiles(onOpen: () => void): void {
  app.on('open-file', (event, path) => {
    event.preventDefault()
    if (!isGiftPath(path)) return
    void receive(path).then(() => app.isReady() && onOpen())
  })
}
