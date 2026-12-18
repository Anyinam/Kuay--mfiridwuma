import { Platform } from "react-native";
import { getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithPhoneNumber,
} from "firebase/auth";

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID
};

let webRecaptchaVerifier: RecaptchaVerifier | null = null;

export function getWebFirebaseApp() {
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    throw new Error("Firebase sign-in is not configured. Set the EXPO_PUBLIC_FIREBASE_* variables and rebuild.");
  }
  return getApps().length ? getApps()[0] : initializeApp(config);
}

function getWebAuth() {
  return getAuth(getWebFirebaseApp());
}

export function farmerFirebaseConfigured() {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

type NativeUser = { uid: string; phoneNumber?: string | null; getIdToken: (forceRefresh?: boolean) => Promise<string>; getIdTokenResult: (forceRefresh?: boolean) => Promise<{ claims: Record<string, unknown> }> };
export type PhoneChallenge = { confirm: (code: string) => Promise<NativeUser> };

export async function requestPhoneCode(phoneNumber: string): Promise<PhoneChallenge> {
  if (Platform.OS === "web") {
    const auth = getWebAuth();
    webRecaptchaVerifier ??= new RecaptchaVerifier(auth, "farmer-recaptcha", { size: "invisible" });
    const confirmation = await signInWithPhoneNumber(auth, phoneNumber, webRecaptchaVerifier);
    return { confirm: async (code) => (await confirmation.confirm(code)).user as unknown as NativeUser };
  }
  const { default: nativeAuth } = await import("@react-native-firebase/auth");
  const confirmation = await nativeAuth().signInWithPhoneNumber(phoneNumber);
  return { confirm: async (code) => (await confirmation.confirm(code)).user as unknown as NativeUser };
}

export function observeFarmerAuth(callback: (user: NativeUser | null) => void): () => void {
  if (Platform.OS === "web") {
    if (!farmerFirebaseConfigured()) {
      callback(null);
      return () => {};
    }
    try {
      return onAuthStateChanged(getWebAuth(), (user) => callback(user as unknown as NativeUser | null));
    } catch (error) {
      console.error("Could not initialize Firebase web Auth", error);
      callback(null);
      return () => {};
    }
  }
  let unsubscribe: (() => void) | undefined;
  void import("@react-native-firebase/auth").then(({ default: nativeAuth }) => {
    unsubscribe = nativeAuth().onAuthStateChanged((user) => callback(user as unknown as NativeUser | null));
  }).catch((error: unknown) => {
    console.error("Could not initialize native Firebase Auth", error);
    callback(null);
  });
  return () => unsubscribe?.();
}

export async function signOutFarmer() {
  if (Platform.OS === "web") return getWebAuth().signOut();
  const { default: nativeAuth } = await import("@react-native-firebase/auth");
  return nativeAuth().signOut();
}

export async function verifyFarmerOtp(challenge: PhoneChallenge, code: string) {
  return challenge.confirm(code);
}
