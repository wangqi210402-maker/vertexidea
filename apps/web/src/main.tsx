import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@vertexidea/ui/styles.css'
import { App } from './App'
import { AuthProvider } from './auth/AuthContext'
import { enableMocking } from './mocks/browser'
import './styles/app.css'

async function boot() {
  await enableMocking()

  const root = document.getElementById('root')
  if (!root) throw new Error('#root missing')

  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  )
}

void boot()
