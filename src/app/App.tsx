import React, { Suspense, lazy, useEffect, useCallback } from 'react';
import { HashRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, CssBaseline, Box, CircularProgress } from '@mui/material';
import { getTheme, ThemeMode, AccentColor } from '../theme';
import {
  safeGetThemeMode,
  safeSetThemeMode,
  safeGetAccentColor,
  safeSetAccentColor,
} from '../utils/security';

// Lazy load features for performance (Code Splitting)
const LandingPage = lazy(() =>
  import('../features/landing/components/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const ShortcutsPage = lazy(() =>
  import('../features/shortcuts/components/ShortcutsPage').then((m) => ({ default: m.ShortcutsPage })),
);
const EditorView = lazy(() =>
  import('../features/editor/components/EditorView').then((m) => ({ default: m.EditorView })),
);

export const App: React.FC = () => {
  const [mode, setMode] = React.useState<ThemeMode>(() => safeGetThemeMode());
  const [accent, setAccent] = React.useState<AccentColor>(() => safeGetAccentColor());

  const theme = React.useMemo(() => getTheme(mode, accent), [mode, accent]);

  useEffect(() => {
    safeSetThemeMode(mode);
  }, [mode]);

  useEffect(() => {
    safeSetAccentColor(accent);
  }, [accent]);

  const handleModeChange = useCallback((m: ThemeMode) => setMode(m), []);
  const handleAccentChange = useCallback((a: AccentColor) => setAccent(a), []);

  const themeProps = React.useMemo(
    () => ({ mode, accent, onModeChange: handleModeChange, onAccentChange: handleAccentChange }),
    [mode, accent, handleModeChange, handleAccentChange],
  );

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <Suspense
          fallback={
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
              <CircularProgress color="primary" />
            </Box>
          }
        >
          <Routes>
            <Route path="/" element={<LandingPage {...themeProps} />} />
            <Route path="/shortcuts" element={<ShortcutsPage {...themeProps} />} />
            <Route path="/:slug" element={<EditorView {...themeProps} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Router>
    </ThemeProvider>
  );
};
