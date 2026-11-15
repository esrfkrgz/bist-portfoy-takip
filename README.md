<div align="center">
<img width="1280" alt="BIST Portföy Takip" src="assets/social-preview.png" />
</div>

# BIST Portföy Takip & Tarama Platformu

Borsa İstanbul (BIST) için geliştirilmiş modern, yapay zeka destekli portföy takip, piyasa analiz ve teknik tarama platformu.

## 🚀 Özellikler

### 📊 Canlı Piyasa & Temel / Teknik Veriler
- **TradingView Canlı Tarayıcı:** 649+ BIST hissesi için anlık fiyat, hacim, F/K, PD/DD, marjlar (Brüt, Faaliyet, Net, FAVÖK), bilanço ve çarpan verileri (1 dk önbellek).
- **Yahoo Finance OHLCV Geçmişi:** 2 yıllık günlük mum verileri üzerinden SMA50/200, EMA9/20/50, RSI14, MACD, Bollinger Bantları, ATR14 ve Stochastic indikatörleri.
- **XU100 Relatif Getiri & Beta:** Hisselerin BIST 100 endeksine göre 1H, 1A, 3A, 6A, YTD ve 1Y performans kıyaslaması.

### 🔍 Gelişmiş Tarama Motorları
- **Trend-Dönüş Taraması (Reversal Scanner):** RSI pozitif/negatif uyumsuzlukları (divergence), MACD kesişimleri, Supertrend yön dönüşü, hacimli EMA kırılımları ve piyasa yapı kırılımları (BOS / ChoCh) "3'lü teyit" puanlama mantığıyla taranır.
- **TD Sequential (Tom DeMark):** Price Flip, Setup 9 (Perfection/Intersection) ve Countdown 13 (Qualifier/Recycle) aşamalarıyla trend yorgunluğu ve dönüş sinyalleri.
- **Taramalar Merkezi (Scans Hub):** Dönüş taraması ve TD Sequential sinyallerini çapraz analiz edip ortak teyit ve çelişki puanlaması üretir.
- **Makro Varlıklar:** Altın (Gram/Ons), Gümüş, Dolar/TL, Euro/TL, Brent Petrol, Bitcoin ve Ethereum için canlı grafik ve aynı tarama motorlarıyla analiz.

### 💼 Portföy Yönetimi & Güvenli Depolama
- **Ağırlıklı Ortalama Maliyet:** Kademeli alış/satışlarda gerçekleşen ve gerçekleşmemiş kâr/zarar (TL ve %) hesaplamaları.
- **Tekil İşlem Düzenleme / Silme:** Alış/satış işlemlerini tek tek düzenleme, silme ve nakit bakiyeyle otomatik senkronizasyon.
- **IndexedDB Yerel Veritabanı:** Tarayıcı çerezleri silinse dahi verileri koruyan yerel veritabanı ve son 15 işleme ait otomatik anlık görüntü (snapshot) yedeklemesi.
- **JSON Yedekleme:** Portföyü ve hisse notlarını tek tıkla dışa aktarma / içe aktarma.

### 🤖 Yapay Zeka (Gemini AI) & Finansal Haberler
- **Google GenAI (Gemini 3.1 Flash-Lite):** Hisse fiyatı, bilanço, teknik indikatörler ve haberleri harmanlayarak destek/direnç, hedef fiyat aralıkları ve risk analizi raporu.
- **Haber Akışı & Duyarlılık:** Google News RSS ve TradingView üzerinden şirket ve makroekonomi haberleri sektörel etki analiziyle sunulur.

---

## 🛠️ Kurulum ve Çalıştırma

### Gereksinimler
- [Node.js](https://nodejs.org/) (v18 veya üzeri önerilir)

### Hızlı Başlatma (Windows)
Klasör içindeki **`bist-baslat.bat`** dosyasına veya **`BIST Portfoy Takip.lnk`** kısayoluna çift tıklayarak tek adımda çalıştırabilirsiniz (özel `3888` portu üzerinden açılır).

### Manuel Çalıştırma

1. Bağımlılıkları yükleyin:
   ```bash
   npm install
   ```

2. Ortam değişkenlerini ayarlayın (`.env`):
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   PORT=3888
   ```

3. Geliştirme sunucusunu başlatın:
   ```bash
   npm run dev
   ```

4. Üretim sürümünü derleyip çalıştırmak için:
   ```bash
   npm run build
   npm start
   ```

---

## 🔒 Gizlilik ve Veri Güvenliği
Tüm portföy işlemleriniz, notlarınız ve izleme listeniz **yalnızca kendi tarayıcınızda (IndexedDB & LocalStorage)** saklanır. Hiçbir finansal veriniz harici sunuculara gönderilmez.
