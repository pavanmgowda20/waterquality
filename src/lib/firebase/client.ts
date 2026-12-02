"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getDatabase, type Database } from "firebase/database";

/**
 * Firebase web config is safe to expose in the browser (it identifies the
 * project, it does not grant access by itself). Every value can be overridden
 * with a NEXT_PUBLIC_FIREBASE_* environment variable.
 */
export const firebaseConfig = {
  apiKey:
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyAlsr-PScoSAd44MYJCYD-edAwRHxqn_CA",
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "esp32-iot-ce372.firebaseapp.com",
  databaseURL:
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ||
    "https://esp32-iot-ce372-default-rtdb.firebaseio.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "esp32-iot-ce372",
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "esp32-iot-ce372.firebasestorage.app",
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "1013192482285",
  appId:
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
    "1:1013192482285:web:dbf10f1bccd8f913fcdbe4",
};

/** Realtime Database path the ESP32 writes to. */
export const FIREBASE_LATEST_PATH =
  process.env.NEXT_PUBLIC_FIREBASE_LATEST_PATH || "waterQuality/latest";

/** Every received sample is appended here so the dashboard keeps a history. */
export const FIREBASE_HISTORY_PATH =
  process.env.NEXT_PUBLIC_FIREBASE_HISTORY_PATH || "waterQuality/history";

let app: FirebaseApp | null = null;
let database: Database | null = null;

export function getFirebaseDatabase(): Database {
  if (!app) {
    app = getApps()[0] ?? initializeApp(firebaseConfig);
  }
  if (!database) {
    database = getDatabase(app);
  }
  return database;
}
