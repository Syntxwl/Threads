import React from 'react';
import { AppProviders } from './providers/AppProviders';
import { AppRouter } from './router/AppRouter';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';

export const AppRoot: React.FC = () => (
  <ErrorBoundary>
    <AppProviders>
      <AppRouter />
    </AppProviders>
  </ErrorBoundary>
);

export default AppRoot;
