import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from '@/App';
import '@/index.css';
import '@/i18n';

import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/contexts/AuthContext';
import AppErrorBoundary from '@/components/AppErrorBoundary';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { MiniRoomProvider } from "@/contexts/MiniRoomContext";
import ServiceRecovery from '@/components/ServiceRecovery';

import { setupGlobalErrorHandlers } from '@/lib/globalErrorLogger';


// Initialize global error handlers immediately
setupGlobalErrorHandlers();

// Rendering must never depend on backend availability.
const LoadingFallback = () => <ServiceRecovery />;

function bootstrap() {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    console.error('[System] Root element #root not found.');
    return;
  }

  console.log('[System] Bootstrapping App...');

  ReactDOM.createRoot(rootEl).render(
    <Suspense fallback={<LoadingFallback />}>
      <AppErrorBoundary>
        <BrowserRouter>
          <AuthProvider>
            <LanguageProvider>
              <MiniRoomProvider>
                <ThemeProvider>
                  <App />
                </ThemeProvider>
              </MiniRoomProvider>
            </LanguageProvider>
          </AuthProvider>
        </BrowserRouter>
      </AppErrorBoundary>
    </Suspense>
  );
}

bootstrap();