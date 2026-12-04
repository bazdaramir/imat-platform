import '@fontsource-variable/inter';
import 'katex/dist/katex.min.css';
import '@imat/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ApiError,
  ErrorBoundary,
  ME_KEY,
  ThemeProvider,
  ToastProvider,
  MascotImageProvider,
  initLocale,
  loadLocale,
} from '@imat/ui';
import { App } from './App';

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (err, query) => {
      // A 401/forced-change on any query re-runs the session gate.
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.code === 'PASSWORD_CHANGE_REQUIRED') &&
        query.queryKey[0] !== ME_KEY[0]
      ) {
        void queryClient.invalidateQueries({ queryKey: ME_KEY });
      }
    },
  }),
  defaultOptions: {
    queries: {
      retry: (count, err) =>
        !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

// The visitor's language (Persian is offered only while the team keeps that option on).
// The Persian font (styles.css) is served by the site itself and downloaded only when Persian text is shown.
initLocale();

void loadLocale().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider>
        <MascotImageProvider
          src="/assets/mascot/potato.webp"
          iconSrc="/assets/mascot/potato-icon.webp"
        >
          <ErrorBoundary>
            <QueryClientProvider client={queryClient}>
              <ToastProvider>
                <BrowserRouter>
                  <App />
                </BrowserRouter>
              </ToastProvider>
            </QueryClientProvider>
          </ErrorBoundary>
        </MascotImageProvider>
      </ThemeProvider>
    </StrictMode>,
  ),
);
