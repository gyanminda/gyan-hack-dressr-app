# Dressr mobile

React Native + Expo (SDK 54) app built for iOS + Android via **EAS Build**. Expo Go is only for day-to-day development.

## Development

```bash
cd mobile
npm install
cp .env.example .env
# Fill in Firebase, API base URL, and (optionally) Google OAuth client IDs.
npx expo start -c
```

Scan the QR with Expo Go on a device on the same network, or press `i` / `a` to open an iOS simulator / Android emulator.

## Environment variables

All runtime values are exposed via `EXPO_PUBLIC_*` so Expo's build system can inline them. See `.env.example` for the full list. Notable:

| Var | Purpose |
|-----|---------|
| `EXPO_PUBLIC_APP_ENV` | `dev` / `staging` / `prod` — drives Sentry + feature flags |
| `EXPO_PUBLIC_API_BASE_URL` | Backend base, without `/v1`. `http://192.168.x.x:8088` for physical device. |
| `EXPO_PUBLIC_FIREBASE_*` | Web SDK config (see `docs/FIREBASE_SETUP.md`) |
| `EXPO_PUBLIC_GOOGLE_{WEB,IOS,ANDROID}_CLIENT_ID` | OAuth client IDs, per platform |
| `EXPO_PUBLIC_SENTRY_DSN` | Sentry DSN (blank in dev, required in prod) |

## EAS Build

### One-time setup

1. Install the CLI:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Link the project (only needed once; writes `projectId` into `app.json`):
   ```bash
   eas init
   ```
3. Configure native credentials on EAS servers (Apple Dev Program + Play Console signing key):
   ```bash
   eas credentials
   ```
4. Push environment secrets to EAS so production builds have the right values:
   ```bash
   eas env:create --environment production --name EXPO_PUBLIC_SENTRY_DSN
   eas env:create --environment production --name EXPO_PUBLIC_API_BASE_URL
   eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
   eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
   eas env:create --environment production --name EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID
   eas env:create --environment production --name EXPO_PUBLIC_FIREBASE_API_KEY
   eas env:create --environment production --name EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN
   eas env:create --environment production --name EXPO_PUBLIC_FIREBASE_PROJECT_ID
   eas env:create --environment production --name EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET
   eas env:create --environment production --name EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
   eas env:create --environment production --name EXPO_PUBLIC_FIREBASE_APP_ID
   ```
   Repeat with `--environment preview` for staging values.

### Build profiles (`eas.json`)

| Profile | Distribution | Purpose |
|---------|--------------|---------|
| `development` | internal (EAS) | Dev client with dev-mode bundler; install via the EAS "install" link or TestFlight internal |
| `preview` | internal | TestFlight + Play Internal Testing; production JS, staging backend |
| `production` | store | What ships to the App Store / Play Store |

### Commands

```bash
# Build a dev-client (one per platform, one per dev machine profile)
eas build --platform ios --profile development
eas build --platform android --profile development

# Build a staging preview for QA
eas build --platform all --profile preview

# Build a production release
eas build --platform all --profile production

# Upload production build to the stores
eas submit --platform ios --profile production --latest
eas submit --platform android --profile production --latest
```

### Native OAuth client IDs (replacing Expo Go's shared clients)

In production builds the Google sign-in prompt shows "Dressr" as the app name instead of "Expo" because each platform has its own OAuth client ID configured for our real bundle / package:

1. Go to https://console.cloud.google.com/apis/credentials?project=dressr-493608
2. Create an **iOS** OAuth client:
   - Bundle ID: `com.gyanmatrix.dressr`
3. Create an **Android** OAuth client:
   - Package name: `com.gyanmatrix.dressr`
   - SHA-1: `eas credentials --platform android` will print the keystore's SHA-1; paste that here (not the Expo Go SHA-1).
4. Add the two new client IDs to EAS env via `eas env:create` as above.

## Apple Developer Program (required for iOS submission)

1. Enrol at https://developer.apple.com/programs/ ($99/year). Expect 3–7 business days for approval.
2. Create an App Store Connect app record with bundle `com.gyanmatrix.dressr`.
3. Run `eas credentials --platform ios` once approved — EAS will generate the distribution certificate + provisioning profile and store them.
4. Fill in `eas.json` > `submit.production.ios` with your Apple ID, Team ID, and App Store Connect app ID.

## Google Play Console (required for Android submission)

1. Enrol at https://play.google.com/console/signup ($25 one-time).
2. Create a Play Console app with package `com.gyanmatrix.dressr`.
3. Enable Play App Signing (recommended) and let EAS hold the upload keystore.
4. Create a Google Cloud service account with access to the Play API, download the JSON key to `mobile/secrets/play-service-account.json` (gitignored), and reference it from `eas.json` > `submit.production.android`.

## CI integration

The GitHub Actions workflow at `.github/workflows/ci.yml` runs `tsc --noEmit` + lint on every PR. EAS builds are triggered manually (or via a `build-and-submit.yml` workflow we'll add in a later hardening pass).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `/loadConfig must be called with a non-null project identifier` | Run `eas init`. |
| Google sign-in prompts show "Expo" as the app name | You're running in Expo Go. Build a dev-client or a preview profile. |
| Prod build missing env vars | Push them via `eas env:create --environment production`; verify with `eas env:list`. |
| Apple rejection for 5.1.1 (camera permission) | Camera + photo library usage descriptions live in `app.json` > `ios.infoPlist`; keep them accurate to what the app actually does. |
| Sentry source maps not resolved | The `@sentry/react-native` config plugin runs automatically during EAS Build; confirm `EXPO_PUBLIC_SENTRY_DSN` is set for the active profile. |
