import Dashboard from './pages/Dashboard';
import ProjectShell from './components/ProjectShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useHashRoute } from './router';

export default function App() {
  const segments = useHashRoute();

  if (segments[0] === 'p' && segments[1]) {
    return (
      <ErrorBoundary>
        <ProjectShell projectId={segments[1]} page={segments[2] || 'overview'} param={segments[3]} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <Dashboard />
    </ErrorBoundary>
  );
}
