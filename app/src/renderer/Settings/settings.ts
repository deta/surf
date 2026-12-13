import '../assets/style.css'
import '../assets/fonts/Bayshore.woff2'
import '../assets/fonts/Bayshore.woff'
import '../assets/fonts/Gambarino-Regular.woff'
import '../assets/fonts/Gambarino-Regular.woff2'
import '@deta/ui/src/output.css'
import '@deta/ui/src/app.css'
import '../assets/nitorel-theme.css'
import Settings from './Settings.svelte'
import { mount } from 'svelte'

// Nitorel look (paper, ink, peach); see assets/nitorel-theme.css.
document.documentElement.dataset.nitorel = ''

const app = mount(Settings, {
  target: document.getElementById('app')
})

export default app
