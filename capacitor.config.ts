import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'space.maoouj.app',
  appName: 'موج لايف',
  webDir: 'dist',
  backgroundColor: '#090A0F',
  server: {
    androidScheme: 'https',
    // Points the Android shell straight at your live production app & APIs (/api/*, Stripe, Supabase)
    // Remove `url` only when bundling completely offline static assets.
    url: 'https://www.maoouj.space',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
