import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@vertexidea/ui/styles.css'
import { App } from './App'
import { AuthProvider } from './auth/AuthContext'
import { RouteErrorBoundary } from './shell/RouteErrorBoundary'
import './styles/app.css'

function boot() {
  const root = document.getElementById('root')
  if (!root) throw new Error('#root missing')

  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <RouteErrorBoundary label="app">
            <App />
          </RouteErrorBoundary>
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  )
}

boot()
