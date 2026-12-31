import tailwindcss from '@tailwindcss/vite'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxtjs/i18n'],
  components: [{ path: '~/components/widgets', pathPrefix: false }, '~/components'],
  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss()] },
  app: {
    head: {
      title: 'Study Planner',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }]
    }
  },
  // The page where a student gives ChatGPT access may not be shown inside another site.
  routeRules: {
    '/connect': { headers: { 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY' } }
  },
  i18n: {
    locales: [
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' },
      { code: 'nl', language: 'nl-NL', name: 'Nederlands', file: 'nl.json' }
    ],
    defaultLocale: 'nl',
    strategy: 'no_prefix',
    langDir: 'locales',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'val_locale',
      fallbackLocale: 'nl'
    }
  },
  // Server-only secrets. Set via NUXT_DATABASE_URL etc.; server/utils/config.ts also falls back
  // to DATABASE_URL / GEMINI_API_KEY / SESSION_SECRET (what Vercel's Neon integration provides).
  runtimeConfig: {
    databaseUrl: '',
    geminiApiKey: '',
    sessionSecret: '',
    public: {
      agentEnabled: true,
      // Which version is live, for Admin > System. Filled in when Vercel builds; empty commit = built on this computer.
      build: {
        commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7),
        branch: process.env.VERCEL_GIT_COMMIT_REF ?? '',
        time: new Date().toISOString()
      }
    }
  }
})
