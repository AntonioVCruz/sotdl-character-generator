import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react'
import { app } from '../app'
import { AppHeader, PageFooter } from './AppHeader'
import { ErrorBoundary } from './ErrorBoundary'
import { useRoute } from './router'
import { About } from './screens/About'
import { Home } from './screens/Home'

// NFR-PERF-001: a Home não carrega o construtor; ele vem sob demanda.
const Builder = lazy(() => import('./screens/Builder'))

/**
 * DEF-022 (technical-design da FEAT-007, §3.4 e D12; ui-design, Builder frame, "Saída com gravação pendente"): enquanto
 * houver gravação de sessão, em qualquer tela, fechar ou recarregar a página pede a confirmação do navegador, sem texto
 * próprio. Pelo valor observado (C2); o ouvinte só fica registrado enquanto houver gravação.
 */
function useAskBeforeLeavingWhileSaving() {
  const saving = useSyncExternalStore(app.pendingSaves.subscribe, app.pendingSaves.getSnapshot) > 0
  useEffect(() => {
    if (!saving) return
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true // motores que ainda pedem o valor legado
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [saving])
}

export function App() {
  const route = useRoute()
  useAskBeforeLeavingWhileSaving()
  // O construtor monta a própria moldura: header, nav, main e aside irmãos (design.md §5).
  if (route.name === 'builder') {
    return (
      <ErrorBoundary key={route.id}>
        <Suspense fallback={<p className="typography-body" aria-busy="true">Loading…</p>}>
          <Builder route={route} />
        </Suspense>
      </ErrorBoundary>
    )
  }
  return (
    <>
      <AppHeader />
      <main className="app-main">
        <ErrorBoundary key={route.name}>
          {route.name === 'home' && <Home />}
          {route.name === 'about' && <About />}
        </ErrorBoundary>
      </main>
      <PageFooter />
    </>
  )
}
