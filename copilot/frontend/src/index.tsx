import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource/pixelify-sans/600.css'
import './index.css'
import App from './App'
import { GlobalStateProvider } from './store/provider'

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
root.render(
  <GlobalStateProvider>
    <App />
  </GlobalStateProvider>
)
