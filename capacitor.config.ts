import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.superhexagon.app',
  appName: 'SUPER HEXAGON',
  webDir: 'dist',
  android: {
    backgroundColor: '#05070d',
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
