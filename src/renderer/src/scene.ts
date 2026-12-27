import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Disc } from '../../shared/types'
import { discArt } from './art'
import type { Mechanism } from './player'
import { SLOTS } from './rack'

const PITCH = 1.38
const RADIUS = 0.6
const HOLE = 0.075
const DISC_Y = 0.32
const DISC_Z = 0.16
const BODY = { width: 8.9, height: 2.5, depth: 0.42 }
const slotX = (slot: number) => (slot - (SLOTS - 1) / 2) * PITCH
const TAU = Math.PI * 2
const FOV = 26
const LIFT = 0.12
const LED_ON = '#ff6a1f'
const LED_OFF = '#3a1d10'

export interface DisplayText {
  disc: string
  track: string
  time: string
  title: string
}

export interface Insets {
  top: number
  bottom: number
  right: number
}

interface Slot {
  group: THREE.Group
  spinner: THREE.Group
  face: THREE.MeshPhysicalMaterial
  led: THREE.MeshBasicMaterial
  uri: string | null
  cover: string | undefined
  angle: number
  settle: { from: number; to: number; start: number } | null
  swap: number | null
}

/** Tells pictures apart. Discs without a cover are printed with their title. */
const coverKey = (disc: Disc) => disc.imageUrl ?? disc.title
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const easeOut = (t: number) => 1 - (1 - t) ** 3
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))

function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

const brushed = () =>
  canvasTexture(1024, 256, (c) => {
    c.fillStyle = '#c9cac9'
    c.fillRect(0, 0, 1024, 256)
    for (let i = 0; i < 1500; i++) {
      c.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,.10)' : 'rgba(40,42,45,.07)'
      c.fillRect(Math.random() * 1024 - 200, Math.random() * 256, 200 + Math.random() * 700, 1)
    }
  })

export class PlayerScene implements Mechanism {
  onSlot: (slot: number) => void = () => undefined

  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
  private unit = new THREE.Group()
  private carriage = new THREE.Group()
  private arm = new THREE.Group()
  private lid = new THREE.Group()
  private slots: Slot[] = []
  private upright: THREE.Object3D[] = []
  private display: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }
  private displayText: DisplayText = { disc: '-', track: '--', time: '-:--', title: '' }
  private travel: { from: number; to: number; start: number; delay: number; duration: number; lift: number } | null = null
  private spinning = false
  private released = false
  private activeSlot: number | null = null
  private lidOpen = false
  private vertical = false
  private turn = 0
  private insets: Insets = { top: 0, bottom: 0, right: 0 }
  private view = { x: 0, y: 0, distance: 0 }
  private pointer = new THREE.Vector2()
  private raycaster = new THREE.Raycaster()
  private last = performance.now()
  private observer: ResizeObserver
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    host.appendChild(this.renderer.domElement)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture
    this.scene.environmentIntensity = 0.55
    pmrem.dispose()

    const displayCanvas = document.createElement('canvas')
    this.display = { canvas: displayCanvas, texture: new THREE.CanvasTexture(displayCanvas) }
    this.display.texture.colorSpace = THREE.SRGBColorSpace
    this.display.texture.anisotropy = 8

    this.buildRoom()
    this.buildBody()
    for (let slot = 0; slot < SLOTS; slot++) this.buildSlot(slot)
    this.buildCarriage()
    this.buildLid()
    this.scene.add(this.unit)
    this.drawDisplay()

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    this.resize()
    host.addEventListener('pointermove', this.onPointerMove)
    host.addEventListener('click', this.onClick)
    this.setDrawing(true)
  }

  /** Drawing pauses while the mini player covers the scene. */
  setDrawing(on: boolean): void {
    this.last = performance.now()
    this.renderer.setAnimationLoop(on ? () => this.render() : null)
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null)
    this.observer.disconnect()
    this.host.removeEventListener('pointermove', this.onPointerMove)
    this.host.removeEventListener('click', this.onClick)
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      for (const material of [object.material].flat() as THREE.MeshStandardMaterial[]) {
        material.map?.dispose()
        material.dispose()
      }
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  private buildRoom(): void {
    const wall = this.mesh(
      new THREE.PlaneGeometry(80, 60),
      new THREE.MeshStandardMaterial({ color: '#c4c1ba', roughness: 0.95, envMapIntensity: 0.6 }),
      this.scene,
      0,
      0,
      -0.75
    )
    wall.castShadow = false
    const key = new THREE.DirectionalLight('#fff4e4', 2)
    key.position.set(-5, 8, 11)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.radius = 7
    key.shadow.bias = -0.0004
    key.shadow.normalBias = 0.02
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 })
    this.scene.add(key)
  }

  private buildBody(): void {
    const { width, height, depth } = BODY
    const shell = new THREE.MeshPhysicalMaterial({ color: '#17181a', roughness: 0.38, metalness: 0.3, clearcoat: 0.4 })
    this.mesh(new RoundedBoxGeometry(width, height, depth, 5, 0.07), shell, this.unit, 0, 0, -depth / 2)

    const metal = new THREE.MeshStandardMaterial({ map: brushed(), metalness: 0.75, roughness: 0.42 })
    this.mesh(new RoundedBoxGeometry(width - 0.12, 0.5, 0.1, 4, 0.03), metal, this.unit, 0, -0.93, 0.03)

    const rail = new THREE.MeshStandardMaterial({ color: '#a9abad', metalness: 1, roughness: 0.25 })
    for (const y of [1.08, -0.62]) {
      const bar = this.mesh(new THREE.CylinderGeometry(0.018, 0.018, width - 0.3, 12), rail, this.unit, 0, y, 0.05)
      bar.rotation.z = Math.PI / 2
    }
  }

  private buildSlot(index: number): void {
    const x = slotX(index)
    const well = this.mesh(
      new THREE.RingGeometry(0.16, RADIUS + 0.025, 96),
      new THREE.MeshStandardMaterial({ color: '#0c0d0e', roughness: 0.85 }),
      this.unit,
      x,
      DISC_Y,
      0.004
    )
    well.userData.slot = index
    const spindle = this.mesh(
      new THREE.CylinderGeometry(0.065, 0.075, 0.2, 32),
      new THREE.MeshStandardMaterial({ color: '#8d9093', metalness: 0.9, roughness: 0.3 }),
      this.unit,
      x,
      DISC_Y,
      0.1
    )
    spindle.rotation.x = Math.PI / 2

    const group = new THREE.Group()
    group.position.set(x, DISC_Y, DISC_Z)
    group.visible = false
    const spinner = new THREE.Group()
    group.add(spinner)
    this.unit.add(group)

    const face = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.55,
      clearcoat: 0.3,
      clearcoatRoughness: 0.25,
      envMapIntensity: 0.6
    })
    const silver = new THREE.MeshPhysicalMaterial({
      color: '#d9dcdf',
      metalness: 1,
      roughness: 0.2,
      iridescence: 0.3,
      iridescenceIOR: 1.4
    })
    const label = this.mesh(new THREE.RingGeometry(0.2, RADIUS - 0.012, 128), face, spinner, 0, 0, 0.012)
    const base = this.mesh(new THREE.RingGeometry(HOLE, RADIUS, 128), silver, spinner, 0, 0, 0.01)
    const edge = this.mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 0.02, 128, 1, true), silver, spinner)
    edge.rotation.x = Math.PI / 2
    for (const part of [label, base, edge]) part.userData.slot = index

    const led = new THREE.MeshBasicMaterial({ color: LED_OFF, toneMapped: false })
    this.mesh(new THREE.CircleGeometry(0.022, 20), led, this.unit, x - 0.24, -0.93, 0.083).castShadow = false

    const button = this.mesh(
      new THREE.CylinderGeometry(0.135, 0.145, 0.05, 48),
      new THREE.MeshPhysicalMaterial({ color: '#1a1b1d', roughness: 0.35, clearcoat: 0.6 }),
      this.unit,
      x,
      -0.93,
      0.1
    )
    button.rotation.x = Math.PI / 2
    button.userData.slot = index
    const numeral = this.mesh(
      new THREE.PlaneGeometry(0.2, 0.2),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: canvasTexture(128, 128, (c) => {
          c.fillStyle = '#f2f1ee'
          c.font = '500 84px "Helvetica Neue", Arial, sans-serif'
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.fillText(String(index + 1), 64, 69)
        })
      }),
      this.unit,
      x,
      -0.93,
      0.128
    )
    numeral.castShadow = numeral.receiveShadow = false
    numeral.userData.slot = index
    this.upright.push(numeral)

    this.slots.push({ group, spinner, face, led, uri: null, cover: undefined, angle: 0, settle: null, swap: null })
  }

  private buildCarriage(): void {
    const dark = new THREE.MeshPhysicalMaterial({ color: '#202225', metalness: 0.55, roughness: 0.32, clearcoat: 0.5 })
    const bright = new THREE.MeshStandardMaterial({ color: '#d4d6d7', metalness: 0.95, roughness: 0.24 })
    this.mesh(new RoundedBoxGeometry(1.3, 0.32, 0.26, 5, 0.04), dark, this.carriage, 0, -0.48, 0.2)
    const screen = this.mesh(
      new THREE.PlaneGeometry(1.22, 0.25),
      new THREE.MeshBasicMaterial({ map: this.display.texture, toneMapped: false }),
      this.carriage,
      0,
      -0.48,
      0.332
    )
    screen.castShadow = screen.receiveShadow = false

    this.mesh(new RoundedBoxGeometry(0.15, 0.72, 0.06, 4, 0.025), bright, this.arm, 0, 0, 0.27)
    const cap = this.mesh(new THREE.CylinderGeometry(0.17, 0.185, 0.07, 64), bright, this.arm, 0, DISC_Y, 0.25)
    cap.rotation.x = Math.PI / 2
    const hub = this.mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 48), dark, this.arm, 0, DISC_Y, 0.31)
    hub.rotation.x = Math.PI / 2
    this.carriage.add(this.arm)
    this.carriage.position.x = slotX(0)
    this.unit.add(this.carriage)
  }

  private buildLid(): void {
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#dfe7ea',
      transparent: true,
      opacity: 0.035,
      roughness: 0.04,
      depthWrite: false
    })
    const width = BODY.width - 0.42
    const pane = this.mesh(new RoundedBoxGeometry(width, 1.82, 0.03, 3, 0.012), glass, this.lid, 0, -0.91, 0)
    const trim = this.mesh(
      new RoundedBoxGeometry(width, 0.035, 0.05, 3, 0.012),
      new THREE.MeshStandardMaterial({ color: '#c3c5c6', metalness: 0.9, roughness: 0.3 }),
      this.lid,
      0,
      -1.82,
      0
    )
    pane.castShadow = trim.castShadow = false
    this.lid.position.set(0, 1.18, 0.44)
    this.unit.add(this.lid)
  }

  // Mechanism

  setDiscs(discs: (Disc | null)[]): void {
    let order = 0
    discs.forEach((disc, index) => {
      const slot = this.slots[index]
      const uri = disc?.uri ?? null
      if (slot.uri === uri) return
      slot.uri = uri
      slot.cover = disc ? coverKey(disc) : undefined
      const start = performance.now() + order++ * 70
      slot.swap = start
      const art = disc ? discArt(disc) : null
      // The new face appears at the halfway point, while the disc is edge-on.
      window.setTimeout(async () => {
        const canvas = await art
        if (slot.uri !== uri) return
        slot.group.visible = canvas !== null
        if (canvas && disc && slot.cover === coverKey(disc)) this.paint(slot, canvas)
      }, start - performance.now() + 300)
    })
  }

  print(index: number, disc: Disc): void {
    const slot = this.slots[index]
    if (slot.uri !== disc.uri || slot.cover === coverKey(disc)) return
    slot.cover = coverKey(disc)
    void discArt(disc).then((canvas) => {
      if (slot.uri === disc.uri && slot.cover === coverKey(disc)) this.paint(slot, canvas)
    })
  }

  /** Ring UVs span the ring's own square, so the art fills the disc face. */
  private paint(slot: Slot, canvas: HTMLCanvasElement): void {
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    slot.face.map?.dispose()
    slot.face.map = texture
    slot.face.needsUpdate = true
  }

  moveTo(slot: number): Promise<void> {
    const turn = ++this.turn
    const from = this.carriage.position.x
    const to = slotX(slot)
    const distance = Math.abs(to - from) / PITCH
    // A disc comes to rest before the clamper lets go of it.
    const settling = this.slots.some(({ settle }) => settle !== null)
    const delay = this.calm ? 0 : settling ? 850 : 0
    const duration = this.calm ? 50 : distance < 0.01 ? 250 : 750 + distance * 130
    this.activeSlot = slot
    this.released = false
    this.travel = { from, to, start: performance.now(), delay, duration, lift: this.arm.position.z / LIFT }
    return new Promise((resolve) =>
      window.setTimeout(() => {
        if (turn === this.turn) {
          this.travel = null
          this.carriage.position.x = to
          this.arm.position.z = 0
        }
        resolve()
      }, delay + duration)
    )
  }

  spin(on: boolean): void {
    if (on === this.spinning) return
    this.spinning = on
    if (on) {
      this.slots.forEach((slot) => (slot.settle = null))
      return
    }
    const slot = this.activeSlot === null ? null : this.slots[this.activeSlot]
    // Every disc is returned upright, the way it was put in.
    if (slot) slot.settle = { from: slot.angle, to: Math.floor((slot.angle - 1.5) / TAU) * TAU, start: performance.now() }
  }

  release(): void {
    this.spin(false)
    this.turn++
    this.travel = null
    this.activeSlot = null
    this.released = true
  }

  // Appearance

  setDisplay(text: DisplayText): void {
    const old = this.displayText
    if (old.disc === text.disc && old.track === text.track && old.time === text.time && old.title === text.title) return
    this.displayText = text
    this.drawDisplay()
  }

  setVertical(vertical: boolean): void {
    this.vertical = vertical
    this.drawDisplay()
  }

  setLid(open: boolean): void {
    this.lidOpen = open
  }

  setInsets(insets: Insets): void {
    this.insets = insets
  }

  private drawDisplay(): void {
    const { canvas, texture } = this.display
    const width = 976
    const height = 200
    canvas.width = width
    canvas.height = height
    const c = canvas.getContext('2d')!
    c.fillStyle = '#0b0705'
    c.fillRect(0, 0, width, height)
    c.fillStyle = '#ff7a2b'
    c.shadowColor = 'rgba(255,100,20,.6)'
    c.shadowBlur = 10
    c.textBaseline = 'middle'
    const { disc, track, time, title } = this.displayText
    const font = (size: number) => `500 ${size}px "Helvetica Neue", Arial, sans-serif`
    if (this.vertical) {
      // The panel now stands on end, so the text turns to stay readable.
      c.translate(width / 2, height / 2)
      c.rotate(-Math.PI / 2)
      c.textAlign = 'center'
      c.font = font(92)
      c.fillText(disc, 0, -300)
      c.font = font(70)
      c.fillText(track, 0, 0)
      c.fillText(time, 0, 300)
    } else {
      c.font = font(72)
      c.textAlign = 'left'
      c.fillText(`${disc}  ·  ${track}`, 40, 64)
      c.textAlign = 'right'
      c.fillText(time, width - 40, 64)
      c.textAlign = 'left'
      c.font = font(56)
      let line = title
      while (line && c.measureText(line).width > width - 80) line = line.slice(0, -1)
      c.fillText(line === title ? line : `${line.slice(0, -1).trimEnd()}…`, 40, 146)
    }
    texture.dispose()
    texture.needsUpdate = true
  }

  // Input

  private slotAt(event: MouseEvent): number | null {
    const box = this.renderer.domElement.getBoundingClientRect()
    const point = new THREE.Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1
    )
    this.raycaster.setFromCamera(point, this.camera)
    for (const { object } of this.raycaster.intersectObject(this.unit, true)) {
      if (object.userData.slot !== undefined) return object.userData.slot
    }
    return null
  }

  private onPointerMove = (event: PointerEvent) => {
    this.pointer.set((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1)
    this.host.style.cursor = this.slotAt(event) === null ? '' : 'pointer'
  }

  private onClick = (event: MouseEvent) => {
    const slot = this.slotAt(event)
    if (slot !== null) this.onSlot(slot)
  }

  // Frame

  private resize(): void {
    const { clientWidth, clientHeight } = this.host
    if (!clientWidth || !clientHeight) return
    this.renderer.setSize(clientWidth, clientHeight)
    this.camera.aspect = clientWidth / clientHeight
    this.view.distance = 0
  }

  private placeCamera(dt: number): void {
    const width = this.host.clientWidth
    const height = this.host.clientHeight
    if (!width || !height) return
    const { top, bottom, right } = this.insets
    const angle = this.unit.rotation.z
    const cos = Math.abs(Math.cos(angle))
    const sin = Math.abs(Math.sin(angle))
    const w = cos * BODY.width + sin * BODY.height
    const h = cos * BODY.height + sin * BODY.width
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2
    const target = Math.max(
      (w * height) / (tan * Math.max(200, width - right - 90)),
      (h * height) / (tan * Math.max(200, height - top - bottom - 30))
    )
    const x = right / 2
    const y = (bottom - top) / 2
    const first = this.view.distance === 0
    const follow = first || this.calm ? 1 : 1 - Math.exp(-dt * 7)
    this.view.distance += (target - this.view.distance) * follow
    this.view.x += (x - this.view.x) * follow
    this.view.y += (y - this.view.y) * follow

    const sway = this.calm ? 0 : 0.035
    const d = this.view.distance
    const cx = this.pointer.x * d * sway
    const cy = -this.pointer.y * d * sway * 0.6 + d * 0.05
    this.camera.position.x += (cx - this.camera.position.x) * (first ? 1 : 1 - Math.exp(-dt * 4))
    this.camera.position.y += (cy - this.camera.position.y) * (first ? 1 : 1 - Math.exp(-dt * 4))
    this.camera.position.z = d
    this.camera.lookAt(0, 0, 0)
    this.camera.setViewOffset(width, height, this.view.x, this.view.y, width, height)
  }

  private render(): void {
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now

    const follow = this.calm ? 1 : 1 - Math.exp(-dt * 5)
    this.unit.rotation.z += ((this.vertical ? -Math.PI / 2 : 0) - this.unit.rotation.z) * follow
    const swapping = this.slots.some(({ swap }) => swap !== null)
    this.lid.rotation.x += ((this.lidOpen || swapping ? -1.95 : 0) - this.lid.rotation.x) * (this.calm ? 1 : 1 - Math.exp(-dt * 6))
    for (const object of this.upright) object.rotation.z = -this.unit.rotation.z

    if (this.travel) {
      const { from, to, start, delay, duration, lift } = this.travel
      const t = clamp01((now - start - delay) / duration)
      this.carriage.position.x = from + (to - from) * ease(clamp01((t - 0.18) / 0.64))
      this.arm.position.z =
        LIFT * (t < 0.5 ? lift + (1 - lift) * easeOut(clamp01(t / 0.18)) : 1 - ease(clamp01((t - 0.82) / 0.18)))
    } else if (this.released) {
      this.arm.position.z += (LIFT - this.arm.position.z) * follow
    }

    this.slots.forEach((slot, index) => {
      if (this.spinning && index === this.activeSlot) slot.angle -= dt * (this.calm ? 0.6 : 5.5)
      if (slot.settle) {
        const t = clamp01((now - slot.settle.start) / 850)
        slot.angle = slot.settle.from + (slot.settle.to - slot.settle.from) * easeOut(t)
        if (t === 1) {
          slot.settle = null
          slot.angle = 0
        }
      }
      slot.spinner.rotation.z = slot.angle - this.unit.rotation.z
      if (slot.swap !== null) {
        const t = clamp01((now - slot.swap) / 600)
        const away = Math.sin(t * Math.PI)
        slot.group.rotation.y = this.calm ? 0 : t < 0.5 ? ease(t * 2) * (Math.PI / 2) : (ease(t * 2 - 1) - 1) * (Math.PI / 2)
        slot.group.position.z = DISC_Z + away * 0.75
        if (t === 1) slot.swap = null
      }
      slot.led.color.set(index === this.activeSlot ? LED_ON : LED_OFF)
    })

    this.placeCamera(dt)
    this.renderer.render(this.scene, this.camera)
  }
}
