import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.esrfk.bistportfoy',
  appName: 'BIST Portfoy Takip',
  webDir: 'dist',
  // Android build icin backend URL'i buraya veya VITE_API_BASE env ile ayarlayin.
  // Ornek: server: { url: 'https://your-backend.onrender.com' }
  server: {
    androidScheme: 'https',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#020617',
    },
  },
};

export default config;
