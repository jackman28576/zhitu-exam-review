import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo'
import './styles/noto-sans-sc.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/landing.css'
import './styles/workspace.css'
import './styles/list.css'
import './styles/drawer.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
