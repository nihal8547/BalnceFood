import type { ExpoConfig } from "expo/config";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Name, bundle id and server address live here so the brand can change in one place.
const APP_NAME = process.env.APP_NAME ?? "Daraj";
const APP_ID = process.env.APP_ID ?? "com.balncefood.daraj";
// Plain http is only for trying the app against a server on the same Wi-Fi. Turn it off for the store build.
const ALLOW_HTTP = process.env.ALLOW_HTTP === "1";

// From the Firebase project. Push messages on Android need it; the app builds and runs without it.
const GOOGLE = process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json";

const config: ExpoConfig = {
  name: APP_NAME,
  slug: "daraj",
  scheme: "daraj",
  version: "1.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  backgroundColor: "#F5F2F6",
  ios: {
    bundleIdentifier: APP_ID,
    supportsTablet: false,
    buildNumber: "2",
    infoPlist: { CFBundleLocalizations: ["en", "ar"], CFBundleAllowMixedLocalizations: true },
  },
  android: {
    package: APP_ID,
    versionCode: 2,
    ...(existsSync(join(__dirname, GOOGLE)) || existsSync(GOOGLE) ? { googleServicesFile: GOOGLE } : {}),
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#2E0F2B" },
    permissions: ["android.permission.CAMERA", "android.permission.ACCESS_COARSE_LOCATION", "android.permission.ACCESS_FINE_LOCATION"],
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW"],
  },
  web: { bundler: "metro", output: "single", favicon: "./assets/icon.png" },
  plugins: [
    "expo-router",
    "expo-font",
    "expo-secure-store",
    "expo-localization",
    "expo-status-bar",
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 160, backgroundColor: "#2E0F2B" }],
    ["expo-notifications", { icon: "./assets/notification.png", color: "#5B1A54", defaultChannel: "news", mode: "production" }],
    ["expo-camera", { cameraPermission: "Scan the customer's pickup code.", recordAudioAndroid: false }],
    ["expo-location", { locationWhenInUsePermission: "Show shops that are easy for you to reach." }],
    ["expo-image-picker", { photosPermission: "Add a photo of your shop or of a problem with an order.", cameraPermission: "Take a photo of your shop or of a problem with an order.", microphonePermission: false }],
    ["expo-build-properties", { android: { usesCleartextTraffic: ALLOW_HTTP, enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true } }],
  ],
  // The app mirrors its own layout so the language can switch without a restart.
  extra: { supportsRTL: false, apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "" },
};
export default config;
