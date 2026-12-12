import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Inject strict CSP only in production builds so Vite dev server HMR inline scripts are unaffected
const productionCspPlugin = (): Plugin => ({
  name: 'inject-production-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const csp = [
      "default-src 'self'",
      // Allow reCAPTCHA v3 / Enterprise scripts required by Firebase App Check
      "script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.recaptcha.net/recaptcha/",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' https: data: blob:",
      "frame-src 'self' https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://www.recaptcha.net/recaptcha/",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://www.google.com/recaptcha/ https://www.recaptcha.net/recaptcha/",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');

    return html.replace(
      '<meta name="referrer"',
      `<meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer"`,
    );
  },
});

export default defineConfig({
  plugins: [react(), productionCspPlugin()],
  base: './',
  server: {
    port: 3000,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('firebase') || id.includes('@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('@mui') || id.includes('@emotion')) {
              return 'vendor-mui';
            }
            if (
              /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|react-is|use-sync-external-store)[\\/]/.test(
                id,
              )
            ) {
              return 'vendor-react';
            }
          }
        },
      },
    },
  },
});
