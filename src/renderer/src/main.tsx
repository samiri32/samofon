import { createRoot } from 'react-dom/client'
import './styles.css'

const root = createRoot(document.getElementById('root')!)

// The rack's small window needs none of the big player, least of all its 3D scene.
if (window.appWindow.isRack) {
  document.documentElement.classList.add('rack-window')
  if (window.spotify.platform === 'darwin') document.documentElement.classList.add('mac')
  void import('./MiniRack').then(({ MiniRack }) => root.render(<MiniRack />))
} else {
  void import('./App').then(({ App }) => root.render(<App />))
}
