import { defineConfig, loadEnv, type PreviewServer, type ViteDevServer } from "vite";
import type { IncomingMessage, ServerResponse } from "http";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Apply CSP headers to all routes for comprehensive XSS protection
// This includes all application routes to prevent script injection attacks
const shouldApplyCSP = (pathname: string): boolean => {
  // Exclude static assets and API routes from CSP
  // Apply CSP to all HTML pages and application routes
  const excludedPaths = [
    "/@vite",           // Vite dev server internal
    "/@react-refresh",  // React refresh
    "/@id",             // Vite module resolution
    "/node_modules",    // Node modules
    ".js",              // JavaScript files
    ".css",             // CSS files
    ".json",            // JSON files
    ".png",             // Images
    ".jpg",
    ".jpeg",
    ".gif",
    ".svg",
    ".ico",
    ".woff",
    ".woff2",
    ".ttf",
    ".eot",
  ];
  
  // Check if path is an excluded static asset
  const isExcluded = excludedPaths.some((excluded) => 
    pathname.includes(excluded) || pathname.endsWith(excluded)
  );
  
  // Apply CSP to all HTML pages and application routes
  return !isExcluded;
};

// Generate CSP policy based on environment and Supabase URL
// Policy balances security (blocks injection) with functionality (allows app features)
const generateCSPPolicy = (isDev: boolean, supabaseUrl: string): string => {
  // Extract domain from Supabase URL (e.g., https://xxx.supabase.co -> *.supabase.co)
  const supabaseDomain = supabaseUrl.replace(/^https?:\/\/([^/]+).*$/, "$1");
  const supabaseWildcard = supabaseDomain.includes("supabase.co") 
    ? "https://*.supabase.co" 
    : supabaseUrl;
  const supabaseWss = supabaseDomain.includes("supabase.co") 
    ? "wss://*.supabase.co"
    : supabaseUrl.replace(/^https:/, "wss:");

  // Base directives shared between dev and prod
  // img-src restricted to specific trusted domains instead of wildcard https:
  // Fonts are self-hosted via @fontsource-variable, no external font CDNs needed
  const baseDirectives = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src 'self' data: blob: ${supabaseWildcard} https://*.tiles.mapbox.com https://api.mapbox.com https://storage.googleapis.com https://clinicalhours.org https://www.clinicalhours.org https://*.r2.dev https://img.logo.dev https://www.google.com https://*.gstatic.com`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (isDev) {
    // Development policy - more permissive for Vite HMR
    // Note: CSP doesn't support wildcard ports, so we allow localhost with common ports
    const localhostPorts = [
      "http://localhost:8080",
      "http://localhost:5173",
      "http://localhost:5174",
      "ws://localhost:8080",
      "ws://localhost:5173",
      "ws://localhost:5174",
      "wss://localhost:8080",
      "wss://localhost:5173",
      "wss://localhost:5174",
    ].join(" ");
    
    return [
      ...baseDirectives,
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'", // unsafe-eval needed for Vite HMR
      `connect-src 'self' ${supabaseWildcard} ${supabaseWss} https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com https://nominatim.openstreetmap.org ${localhostPorts}`,
    ].join("; ");
  } else {
    // Production policy - tighter, but allows unsafe-inline for React bundled apps
    // Note: Removing unsafe-inline requires CSP nonces which need server-side rendering
    return [
      ...baseDirectives,
      "script-src 'self' 'unsafe-inline'", // unsafe-inline needed for React; no unsafe-eval
      `connect-src 'self' ${supabaseWildcard} ${supabaseWss} https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com https://nominatim.openstreetmap.org`,
      "upgrade-insecure-requests",
    ].join("; ");
  }
};

// Generate Permissions Policy header
// Explicitly disallows unused permissions while allowing necessary ones
// Note: geolocation is allowed as the app uses it for sorting opportunities by distance
const generatePermissionsPolicy = (): string => {
  return [
    "camera=()",
    "microphone=()",
    "geolocation=(self)", // Allowed: app uses navigator.geolocation for distance sorting
    "magnetometer=()",
    "gyroscope=()",
    "accelerometer=()",
    "payment=()",
    "autoplay=(self)",
    "fullscreen=(self)",
  ].join(", ");
};

const EMBED_PATH = /^\/embed(\.html)?$/;

// Plugin to add security headers including CSP
const securityHeadersPlugin = (isDev: boolean, supabaseUrl: string) => ({
  name: "security-headers",
  configureServer(server: ViteDevServer) {
    server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const pathname = req.url?.split("?")[0] || "/";
      // The embeddable widget is framed by other sites: no framing headers (mirrors the /embed rule in vercel.json).
      if (EMBED_PATH.test(pathname)) {
        res.setHeader("X-Content-Type-Options", "nosniff");
        return next();
      }
      
      // Always set basic security headers
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("X-XSS-Protection", "1; mode=block");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      // HSTS - enforce HTTPS (1 year, include subdomains, allow preload)
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
      
      // Add Permissions Policy header to restrict device feature access
      res.setHeader("Permissions-Policy", generatePermissionsPolicy());
      
      // Add CSP header to all application routes for comprehensive XSS protection
      if (shouldApplyCSP(pathname)) {
        const cspPolicy = generateCSPPolicy(isDev, supabaseUrl);
        res.setHeader("Content-Security-Policy", cspPolicy);
      }
      
      next();
    });
  },
  configurePreviewServer(server: PreviewServer) {
    // Also apply headers in preview mode (production build testing)
    server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const pathname = req.url?.split("?")[0] || "/";
      // The embeddable widget is framed by other sites: no framing headers (mirrors the /embed rule in vercel.json).
      if (EMBED_PATH.test(pathname)) {
        res.setHeader("X-Content-Type-Options", "nosniff");
        return next();
      }
      
      // Always set basic security headers
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("X-XSS-Protection", "1; mode=block");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      // HSTS - enforce HTTPS (1 year, include subdomains, allow preload)
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
      
      // Add Permissions Policy header to restrict device feature access
      res.setHeader("Permissions-Policy", generatePermissionsPolicy());
      
      // Add CSP header to all application routes (production policy in preview)
      if (shouldApplyCSP(pathname)) {
        const cspPolicy = generateCSPPolicy(false, supabaseUrl);
        res.setHeader("Content-Security-Policy", cspPolicy);
      }
      
      next();
    });
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // In this environment, VITE_ vars may be provided via runtime env injection rather than a local .env file.
  // We read from BOTH loadEnv + process.env and then define them explicitly so `import.meta.env.*` is never undefined.
  const env = loadEnv(mode, process.cwd(), "VITE_");

  // Dev-only fallbacks point at the LIVE project (txtzthvqbmcfciujrbpk) so `npm run dev`
  // works without a local .env. These are public (anon / publishable) values.
  // Production builds must provide real env vars: a build without them fails loudly
  // instead of silently shipping a bundle wired to the wrong backend.
  const isProd = mode === "production";
  const DEV_SUPABASE_URL = "https://txtzthvqbmcfciujrbpk.supabase.co";
  const DEV_SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR4dHp0aHZxYm1jZmNpdWpyYnBrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4OTQ0NzAsImV4cCI6MjExMTQ3MDQ3MH0.qMyWZQEDrieuyzsG_NcN2SLIp6PEI_Rk3CLDw7A4Zu8";
  const DEV_MAPBOX_PUBLIC_TOKEN =
    "pk.eyJ1IjoicmFnaGF2dDIwMDciLCJhIjoiY21rYTl4dGhoMGNqNjNlcHpoNG9mMDEzdSJ9.P6bq2u6zmsWVA2rWL6hYOw";

  const fromEnv = (key: string): string | undefined =>
    env[key] || (process.env[key] as string | undefined) || undefined;

  const envSupabaseUrl = fromEnv("VITE_SUPABASE_URL");
  const envSupabaseKey = fromEnv("VITE_SUPABASE_PUBLISHABLE_KEY");
  const envMapboxToken = fromEnv("VITE_MAPBOX_PUBLIC_TOKEN");

  if (isProd && (!envSupabaseUrl || !envSupabaseKey)) {
    const missing = [
      !envSupabaseUrl && "VITE_SUPABASE_URL",
      !envSupabaseKey && "VITE_SUPABASE_PUBLISHABLE_KEY",
    ].filter(Boolean);
    throw new Error(
      `[vite] Production build is missing ${missing.join(", ")}. ` +
        `Set them in the environment (Vercel project env or a local .env) — ` +
        `expected the live project https://txtzthvqbmcfciujrbpk.supabase.co.`,
    );
  }
  if (isProd && !envMapboxToken) {
    console.warn("[vite] VITE_MAPBOX_PUBLIC_TOKEN is not set; using the built-in public (pk.*) Mapbox token.");
  }

  const VITE_SUPABASE_URL = envSupabaseUrl ?? DEV_SUPABASE_URL;
  const VITE_SUPABASE_PUBLISHABLE_KEY = envSupabaseKey ?? DEV_SUPABASE_ANON_KEY;
  // Publishable pk.* token: safe to ship, and keeps map tiles working if the env var is missing.
  const VITE_MAPBOX_PUBLIC_TOKEN = envMapboxToken ?? DEV_MAPBOX_PUBLIC_TOKEN;

  return {
  server: {
    host: "localhost",
    port: 8080,
    strictPort: false,
    open: false,
  },
    plugins: [
      react(),
      securityHeadersPlugin(mode === "development", VITE_SUPABASE_URL),
    ].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(VITE_SUPABASE_URL),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        VITE_SUPABASE_PUBLISHABLE_KEY
      ),
      "import.meta.env.VITE_MAPBOX_PUBLIC_TOKEN": JSON.stringify(
        VITE_MAPBOX_PUBLIC_TOKEN
      ),
    },
    build: {
      // Optimize chunk splitting
      rollupOptions: {
        output: {
          manualChunks: {
            // Vendor chunks
            "react-vendor": ["react", "react-dom", "react-router-dom"],
            "ui-vendor": [
              "@radix-ui/react-dialog",
              "@radix-ui/react-dropdown-menu",
              "@radix-ui/react-select",
            ],
            "query-vendor": ["@tanstack/react-query"],
            // mapbox-gl is intentionally NOT listed: it must stay in the lazily-loaded
            // MapView chunk so it is never modulepreloaded on the landing page.
          },
        },
      },
      // Enable minification
      minify: "esbuild",
      // Increase chunk size warning limit
      chunkSizeWarningLimit: 1000,
      // Optimize asset handling
      assetsInlineLimit: 4096, // Inline small assets (< 4kb) as base64
    },
    // Optimize dependencies
    optimizeDeps: {
      include: ["react", "react-dom", "react-router-dom"],
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test-setup.ts',
      include: ['src/**/*.{test,spec}.{ts,tsx}', 'scripts/*.test.ts'],
    },
  };
});

