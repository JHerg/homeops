import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function injectKioskEnvPlugin(supabaseUrl: string, supabaseAnonKey: string): Plugin {
  const configured = Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('YOUR-PROJECT-REF') &&
      !supabaseAnonKey.includes('YOUR-SUPABASE-ANON-KEY')
  );

  return {
    name: 'homeops-kiosk-env',
    apply: 'build',
    closeBundle() {
      if (!configured) return;
      const distKioskPath = path.resolve(process.cwd(), 'dist', 'kiosk.html');
      if (!fs.existsSync(distKioskPath)) return;

      const html = fs.readFileSync(distKioskPath, 'utf8');
      const safeJson = (val: string) => JSON.stringify(val).replace(/</g, '\\u003c');
      // Pure ES5 inline config (no const/let/arrow/template literals, iOS 12.5.8 safe)
      const snippet =
        'window.HOMEOPS_KIOSK_CONFIG = window.HOMEOPS_KIOSK_CONFIG || {' +
        ' supabaseUrl: ' +
        safeJson(supabaseUrl) +
        ', supabaseAnonKey: ' +
        safeJson(supabaseAnonKey) +
        ' };\n    ';

      const marker = '(function () {';
      if (html.includes(marker) && !html.includes('window.HOMEOPS_KIOSK_CONFIG = window.HOMEOPS_KIOSK_CONFIG')) {
        fs.writeFileSync(distKioskPath, html.replace(marker, snippet + marker), 'utf8');
      }
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const supabaseUrl = (env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();

  return {
    // Relative asset paths so dist/ works under any GitHub Pages repo subpath (https://<user>.github.io/<repo>/)
    base: './',
    plugins: [react(), injectKioskEnvPlugin(supabaseUrl, supabaseAnonKey)],
    publicDir: 'public',
    build: {
      outDir: 'dist',
      emptyOutDir: true
    },
    server: {
      port: 5173,
      host: true
    }
  };
});
