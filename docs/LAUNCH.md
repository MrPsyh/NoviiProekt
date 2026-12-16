# Запуск Lesi: адмінка, підписки, реліз

## 1. Адмінка (промокоди, книги, статистика)

1. Встанови Node.js 20+ (https://nodejs.org).
2. У папці проєкту: `npm install`, потім `npm run admin`.
3. Відкрий http://localhost:4000. Пароль друкується в консолі при першому запуску
   (або задай свій: `ADMIN_PASSWORD=мійпароль npm run admin`).
4. З телефона: телефон і ПК в одній Wi‑Fi → у браузері телефона `http://<IP-компа>:4000`
   (IP: `ipconfig` на Windows / `ifconfig` на Mac).

У адмінці: створення/відкликання промокодів, завантаження ліцензованих EPUB (з ліцензіаром,
номером договору, терміном і країнами‑винятками), посилання на статистику (Play Console, AdMob, Firebase).
Після змін — `npx cap sync` і нова збірка, щоб книги/коди потрапили в застосунок.

## 2. Підписки (напряму Google Play / App Store, без сторонніх сервісів)

Код оплати вже в застосунку. Потрібно лише створити підписку в магазині:

1. Google Play Console → Lesi → **Монетизація → Продукти → Підписки → Створити**.
   - ID продукту: `lesi_premium`
   - Базовий план 1: ID `monthly`, автопоновлення щомісяця, 3,99 €
   - Базовий план 2: ID `yearly`, автопоновлення щороку, 29,99 €
   - Активувати обидва плани.
2. Готово: застосунок сам підхопить ціни з Play у валюті покупця. Поки підписку не створено,
   кнопка «Оформити» показує «оплата скоро», промокоди та «реклама за годину Premium» працюють.
3. Тест без грошей: Play Console → Налаштування → **Тестування ліцензій** → додай свою пошту.

iPhone (App Store Connect → Subscriptions): група «Lesi Premium», продукти
`lesi_premium_monthly` і `lesi_premium_yearly`.

## 3. Акаунти (пошта, Google, Apple) і ліги

Див. `docs/ACCOUNTS.md`: Firebase‑проєкт → Authentication (Email, Google, Apple) → Firestore.
Ключі в `app/js/config.js` → `AUTH`. Ліги вмикаються автоматично, щойно заповнено
`firebaseApiKey` і `firebaseProjectId`. Правила Firestore для ліг — у `docs/ACCOUNTS.md`.
У лігах лише справжні гравці, без ботів.

## 4. Помічник Лесі (ШІ)

Без сервера Лесі відповідає офлайн (граматика, слова зі словника). Для повноцінних відповідей:

```
ant auth login        # або: export ANTHROPIC_API_KEY=...
node server/assistant-proxy.js
```

Розгорни його на будь‑якому хостингу (Render, Fly.io, VPS) і впиши URL в `ASSISTANT_URL`
(`app/js/config.js`). Ключ лишається тільки на сервері. Модель — Claude Opus 5.5 з резервними
моделями на боці сервера (якщо основна відмовить у відповіді). Ліміт — `ASSISTANT_DAILY_LIMIT` запитів/день з IP.

## 5. Реклама (AdMob)

Зараз стоять тестові ID Google. Перед релізом: AdMob → застосунок → рекламні блоки
(Rewarded, Interstitial) → підстав ID у `config.js` → `ADS`, `testing: false`,
і App ID в `AndroidManifest.xml` / `Info.plist`.

## 6. Релізна збірка

Android:
```
npx cap sync android
cd android && ./gradlew bundleRelease     # потрібен свій keystore (Android Studio → Generate Signed Bundle)
```
Завантаж `.aab` у Play Console → Внутрішнє тестування → Продакшн. Заповни Data safety
(акаунт, покупки, реклама) та посилання на політику конфіденційності.

iOS: потрібен Mac з Xcode: `npm run ios` → Product → Archive → App Store Connect.
