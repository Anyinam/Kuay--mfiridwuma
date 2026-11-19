"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  type Auth,
  type User
} from "firebase/auth";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

export function firebaseConfigured() {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

export function getFirebaseAuth(): Auth {
  if (!firebaseConfigured()) throw new Error("Firebase sign-in is not configured. Add the NEXT_PUBLIC_FIREBASE_* settings and rebuild.");
  const app: FirebaseApp = getApps().length ? getApps()[0] : initializeApp(config);
  return getAuth(app);
}

export async function getIdToken(user?: User | null) {
  const currentUser = user ?? getFirebaseAuth().currentUser;
  return currentUser ? currentUser.getIdToken() : undefined;
}
