import { Platform } from "react-native";
import { getApps, initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, type User } from "firebase/auth";

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID
};

function getWebAuth() {
  return getAuth(getAgentWebApp());
}

export function getAgentWebApp() {
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    throw new Error("Firebase sign-in is not configured. Set the EXPO_PUBLIC_FIREBASE_* variables and rebuild.");
  }
  return getApps().length ? getApps()[0] : initializeApp(config);
}

export function agentFirebaseConfigured() {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

export type AgentUser = {
  uid: string;
  email?: string | null;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  getIdTokenResult: (forceRefresh?: boolean) => Promise<{ claims: Record<string, unknown> }>;
  updatePassword: (password: string) => Promise<void>;
};

export async function signInAgent(email: string, password: string): Promise<AgentUser> {
  if (Platform.OS === "web") {
    const { signInWithEmailAndPassword } = await import("firebase/auth");
    const result = await signInWithEmailAndPassword(getWebAuth(), email.trim(), password);
    return result.user as unknown as AgentUser;
  }
  const { default: nativeAuth } = await import("@react-native-firebase/auth");
  const result = await nativeAuth().signInWithEmailAndPassword(email.trim(), password);
  return result.user as unknown as AgentUser;
}

export async function getCurrentAgent(): Promise<AgentUser | null> {
  if (Platform.OS === "web") {
    if (!config.apiKey) return null;
    return getWebAuth().currentUser as unknown as AgentUser | null;
  }
  const { default: nativeAuth } = await import("@react-native-firebase/auth");
  return nativeAuth().currentUser as unknown as AgentUser | null;
}

export function observeAgentAuth(callback: (user: AgentUser | null) => void): () => void {
  if (Platform.OS === "web") {
    if (!agentFirebaseConfigured()) {
      callback(null);
      return () => {};
    }
    try {
      return onAuthStateChanged(getWebAuth(), (user) => callback(user as unknown as AgentUser | null));
    } catch (error) {
      console.error("Could not initialize Firebase web Auth", error);
      callback(null);
      return () => {};
    }
  }
  let unsubscribe: (() => void) | undefined;
  void import("@react-native-firebase/auth").then(({ default: nativeAuth }) => {
    unsubscribe = nativeAuth().onAuthStateChanged((user) => callback(user as unknown as AgentUser | null));
  }).catch((error: unknown) => {
    console.error("Could not initialize native Firebase Auth", error);
    callback(null);
  });
  return () => unsubscribe?.();
}

export async function getAgentToken() {
  const user = await getCurrentAgent();
  return user?.getIdToken();
}

export async function updateAgentPassword(user: AgentUser, password: string) {
  if (Platform.OS === "web") {
    const { updatePassword } = await import("firebase/auth");
    await updatePassword(user as unknown as User, password);
    return;
  }
  await user.updatePassword(password);
}

export async function signOutAgent() {
  if (Platform.OS === "web") return getWebAuth().signOut();
  const { default: nativeAuth } = await import("@react-native-firebase/auth");
  return nativeAuth().signOut();
}
