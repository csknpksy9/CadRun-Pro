# Katkı rehberi

*[English below](#contributing)*

CADRUN'a katkı için kod yazmanız gerekmez. En çok işe yarayanlar:

- **Kendi parçanızla deneyin.** Açılmayan bir dosya, yanlış çıkan bir ölçü ya da anlaşılmayan bir menü gördüyseniz [hata bildirin](https://github.com/csknpksy9/CadRun-Pro/issues/new?template=hata.yml).
- **Sonuçları karşılaştırın.** Bir analizi, makine elemanı hesabını ya da G-kodunu bildiğiniz bir sonuçla karşılaştırdıysanız, tutsa da tutmasa da yazın. Programın en çok buna ihtiyacı var.
- **Eksik olanı söyleyin.** Her gün kullandığınız ama burada bulamadığınız komutu [öneri olarak yazın](https://github.com/csknpksy9/CadRun-Pro/issues/new?template=oneri.yml).

Buraya yazılan her şey herkese açıktır. Firmanıza ya da müşterinize ait, paylaşma izniniz olmayan dosyaları eklemeyin; sorunu gösteren basit bir örnek parça yeterlidir.

## Kod göndermek

1. Büyük bir değişikliğe başlamadan önce bir konu açıp anlatın.
2. Programı [kaynak koddan çalıştırın](docs/GELISTIRME.md).
3. Değişikliğinizi ayrı bir dalda yapın ve davranışı gösteren bir test ekleyin.
4. Testleri çalıştırın:

   ```bash
   cd frontend && yarn lint && CI=true yarn test
   cd backend && ../.venv/bin/python -m pytest     # sunucu 8001 portunda açıkken
   ```

5. `main` dalına bir birleştirme isteği (pull request) açın.

Dikkat edilecekler:

- Arayüz metinleri kodda Türkçe yazılır, İngilizce ve Almanca karşılıkları `frontend/src/i18n` içindedir. Yeni metnin çevirisini de ekleyin: [nasıl yapılır](docs/GELISTIRME.md).
- Program dışarıya veri göndermez. Sayfaya dış adres, yazı tipi, ölçüm ya da izleme kodu eklenmez; bunu bir test denetler.
- Hesaplar ve standart değerler için kaynağını yazın. Telifli tablo, metin ya da resim kopyalamayın.
- Yeni bir paket ekliyorsanız lisansı GPL-3.0 ile uyumlu olmalıdır.

Gönderdiğiniz kod, programın lisansıyla (GPL-3.0 veya sonrası) dağıtılır. Birbirimize saygılı davranırız; yeni başlayanların soruları da hoş karşılanır.

## Contributing

You do not need to write code to help. Try CADRUN with your own part and [report](https://github.com/csknpksy9/CadRun-Pro/issues/new/choose) what fails, or compare a result (analysis, machine element, G-code) with one you know and tell us either way. English and Turkish are both fine. Everything posted here is public, so do not attach files you may not share.

For code: open an issue before a large change, work on a separate branch, add a test, run the tests shown above and open a pull request against `main`. Interface texts are written in Turkish in the code; add their English and German translations in `frontend/src/i18n` (`node scripts/texts.mjs` in `frontend` lists what is missing). No telemetry or outside addresses, name the source of formulas, and add only GPL-3.0 compatible packages. Your contribution is distributed under GPL-3.0-or-later.
