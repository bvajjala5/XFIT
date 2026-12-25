import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'path'
import { VitePWA } from 'vite-plugin-pwa'

const { version } = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const appVersion = process.env.VITE_APP_VERSION || `v${version}`

export default defineConfig({
  // Give every bundle a real version bucket so analytics can separate web,
  // Android and iOS builds instead of reporting everything as "web".
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered from src/main.jsx after the window load event so the script
      // never sits on the critical rendering path.
      injectRegister: null,
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'Uttar Fitness',
        short_name: 'Uttar Fitness',
        description: 'AI-powered fitness tracker for workouts, weekly plans, nutrition, health metrics, and progress.',
        // Match index.html and the app's neutral wallpapers: near-black in
        // Dark mode, pure white in Light mode, with no colour cast.
        theme_color: '#141414',
        background_color: '#141414',
        display: 'standalone',
        start_url: '/',
        orientation: 'portrait',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: '/icons/icon-144.png', sizes: '144x144', type: 'image/png' },
        ],
        shortcuts: [
          { name: 'Workouts', url: '/workouts', description: 'Browse workouts' },
          { name: 'Health', url: '/health', description: 'Log health metrics' },
        ],
        categories: ['fitness', 'health', 'sports'],
      },
      workbox: {
        // Bumped to v4: laptop clients stuck on the old bundle kept the
        // clipped exercise sheet after the m-auto fix — abandon the v3
        // precache entirely so the next visit refetches everything.
        cacheId: 'xfit-pwa-v4',
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
        globIgnores: [
          // Large lazy chunks are cached on demand instead of downloaded at install time.
          '**/foods-*.js',
          '**/vendor-charts-*.js',
          '**/vendor-firestore-*.js',
          '**/vendor-zxing-*.js',
          '**/vendor-firebase-messaging-*.js',
          // Landing pull-up loop (3.5 MB): lazy-loaded media, never precached.
          '**/pullup-loop.webp',
          // Self-shot exercise demos: fetched on demand per exercise.
          '**/videos/**',
        ],
        maximumFileSizeToCacheInBytes: 800 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(foods|vendor-charts|vendor-firestore|vendor-zxing|vendor-firebase-messaging)-.*\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'lazy-code', expiration: { maxEntries: 4, maxAgeSeconds: 86400 * 30 } }
          },
          {
            urlPattern: /^https:\/\/images\.unsplash\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'image-cache', expiration: { maxEntries: 50, maxAgeSeconds: 86400 * 7 } }
          },
          {
            // Vital free-pack 480p clips: small and reusable across the exercise
            // browser, workout detail and player, so keep them on device.
            urlPattern: /\/vital-demos\/480\/.*\.mp4$/,
            handler: 'CacheFirst',
            options: { cacheName: 'vital-demos', expiration: { maxEntries: 12, maxAgeSeconds: 86400 * 30 } }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') }
  },
  build: {
    minify: 'terser',
    terserOptions: {
      compress: { passes: 2, drop_debugger: true },
      mangle: true,
      format: { comments: false },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          // Messaging is dynamically imported, so keep it out of the eager
          // auth/app bundle and let the browser fetch it only when needed.
          if (id.includes('/node_modules/@firebase/messaging/') || id.includes('/node_modules/firebase/messaging/')) {
            return 'vendor-firebase-messaging';
          }
          if (id.includes('/node_modules/@firebase/') || id.includes('/node_modules/firebase/')) {
            // Firestore is imported dynamically, so Rollup keeps this chunk async.
            if (id.includes('firestore')) return 'vendor-firestore';
            return 'vendor-firebase';
          }
          if (/\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) {
            return 'vendor-react';
          }
          // clsx/tailwind-merge are shared by the app shell (via `cn()`) and by
          // recharts (which depends on clsx). Left in the default chunk Rollup
          // merges them into vendor-charts, which then becomes a static import
          // of the entry and drags the whole ~380 KB charts bundle onto the
          // landing page. Give them their own tiny eager chunk instead.
          if (id.includes('/node_modules/clsx/') || id.includes('/node_modules/tailwind-merge/')) {
            return 'vendor-utils';
          }
          if (id.includes('/node_modules/recharts/') || id.includes('/node_modules/d3-') || id.includes('/node_modules/victory-vendor/')) {
            return 'vendor-charts';
          }
          if (id.includes('/node_modules/@zxing/')) return 'vendor-zxing';
          if (id.includes('/node_modules/framer-motion/') || id.includes('/node_modules/@tanstack/')) {
            return 'vendor-ui';
          }
        }
      }
    }
  }
})
