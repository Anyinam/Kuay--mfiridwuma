import { Platform } from "react-native";

const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL || "http://localhost:4000";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let token: string | undefined;
  if (Platform.OS === "web") {
    try {
      const { getAuth } = await import("firebase/auth");
      token = await getAuth().currentUser?.getIdToken();
    } catch { token = undefined; }
  } else {
    try {
      const { default: nativeAuth } = await import("@react-native-firebase/auth");
      token = await nativeAuth().currentUser?.getIdToken();
    } catch { token = undefined; }
  }
  const response = await fetch(`${API_BASE}/api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}
