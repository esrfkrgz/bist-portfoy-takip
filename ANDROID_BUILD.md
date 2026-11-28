# Android Build Guide

## Gereksinimler
- Node.js 18+
- Android Studio (https://developer.android.com/studio)
- Java JDK 17+ (Android Studio ile gelir)

## 1. Backend Deploy (ZORUNLU)
Android uygulamasi backend'e (Express) baglanir. Backend'i bir cloud servise deploy edin:

### Render.com (ucretsiz)
1. https://render.com -> New -> Web Service
2. GitHub repo'nuzu baglayin
3. Build Command: `npm install && npm run build`
4. Start Command: `node dist/server.js`
5. Environment Variables: `GEMINI_API_KEY=your_key`, `PORT=10000`
6. Deploy -> URL'i not edin (orn. https://bist-portfoy.onrender.com)

### Railway.app (ucretsiz)
1. https://railway.app -> New Project -> Deploy from GitHub
2. Environment Variables: `GEMINI_API_KEY=your_key`
3. Deploy -> URL'i not edin

## 2. Frontend Build (Backend URL ile)
```bash
# Backend URL'ini ayarlayin
set VITE_API_BASE=https://your-backend-url.com
npm run build:android
```

## 3. APK Build
```bash
# Android Studio'yu acin
npm run open:android
```
Android Studio'da:
- Build -> Build Bundle(s) / APK(s) -> Build APK(s)
- APK: android/app/build/outputs/apk/debug/app-debug.apk

## 4. APK'yi telefona yukle
- APK dosyasini telefona kopyalayin
- "Bilinmeyen kaynaklardan yukleme" iznini verin
- APK'yi acin ve yukleyin

## Notlar
- Backend deploy edilmeden uygulama calismaz (API cagrilari basarisiz olur)
- GEMINI_API_KEY gecersiz ise AI analiz sekmesi kural tabanli degerlendirmeye duser
- VITE_API_BASE ayarlanmazsa uygulama localhost:3000'e baglanmaya calisir (gelistirme modu)
