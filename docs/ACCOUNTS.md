# Акаунти Lesi: вхід через Google, Apple і пошту

Екран входу вже є в застосунку (після навчання й у Профілі). Щоб він запрацював, потрібен безкоштовний
сервер акаунтів **Firebase Authentication** (до 50 000 активних користувачів на місяць безкоштовно).
Поки ключів немає, застосунок працює в гостьовому режимі й нічого не ламається.

## 1. Firebase (≈5 хв)
1. console.firebase.google.com → *Add project* → «Lesi».
2. *Build → Authentication → Get started* → *Sign-in method*: увімкнути **Email/Password**, **Google**, (для iPhone) **Apple**.
3. *Project settings → General* → скопіювати **Web API Key** → `app/js/config.js` → `AUTH.firebaseApiKey`.

## 2. Вхід через Google на Android
1. console.cloud.google.com (той самий проєкт, що створив Firebase) → *APIs & Services → Credentials*.
2. *Create credentials → OAuth client ID → Web application* → скопіювати Client ID → `AUTH.googleWebClientId`.
   (Цей самий ID вставте в Firebase → Authentication → Google → *Web SDK configuration*.)
3. *Create credentials → OAuth client ID → Android*: пакет `app.lesi.reader`, SHA-1 ключа підпису:
   - для тестового APK: `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`
   - для Google Play: Play Console → *Setup → App signing* → SHA-1.

## 3. iPhone (Google + Apple)
- *OAuth client ID → iOS* (bundle `app.lesi.reader`) → `AUTH.googleIosClientId`; у `ios/App/App/Info.plist` додати URL scheme =
  «reversed client ID» (вказаний на сторінці клієнта).
- Apple вимагає «Увійти з Apple», якщо є вхід через Google (правило App Store 4.8): Xcode → *Signing & Capabilities* →
  **Sign in with Apple**; у Firebase увімкнути провайдер Apple.

## 4. Зібрати
`npm run sync` → Android Studio / Xcode.

## Що далі можна зробити на акаунтах
- Синхронізація прогресу, словника й підписки між пристроями (Firestore).
- Видалення акаунта вже є в Профілі (обов’язково для Google Play і App Store).
