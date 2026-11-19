import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { useCallback, useEffect, useRef, useState } from "react";
import { getAgentToken } from "../auth";

const QUEUE_KEY = "circular-offline-sync-queue";
const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL || "http://localhost:4000";

export type QueuedMutation = {
  id: string;
  path: string;
  body: object;
  createdAt: string;
};

async function readQueue(): Promise<QueuedMutation[]> {
  const value = await AsyncStorage.getItem(QUEUE_KEY);
  return value ? JSON.parse(value) as QueuedMutation[] : [];
}

export function useOfflineSync() {
  const [queue, setQueue] = useState<QueuedMutation[]>([]);
  const [online, setOnline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const running = useRef(false);

  const refreshQueue = useCallback(async () => {
    setQueue(await readQueue());
  }, []);

  useEffect(() => {
    void refreshQueue();
    const unsubscribe = NetInfo.addEventListener((state) => {
      setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    });
    return unsubscribe;
  }, [refreshQueue]);

  const enqueue = useCallback(async (path: string, body: object) => {
    const next = [...await readQueue(), {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      path,
      body,
      createdAt: new Date().toISOString()
    }];
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(next));
    setQueue(next);
  }, []);

  const sync = useCallback(async () => {
    if (!online || running.current) return;
    running.current = true;
    setSyncing(true);
    setSyncError("");
    try {
      const pending = await readQueue();
      const remaining = [...pending];
      while (remaining.length) {
        const mutation = remaining[0];
        const token = await getAgentToken();
        if (!token) throw new Error("Sign in as an agent to sync queued records. Your records are still saved on this device.");
        const response = await fetch(`${API_BASE}/api${mutation.path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(mutation.body)
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.error || `Sync failed (${response.status}); queued data was kept.`);
        }
        remaining.shift();
        await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
        setQueue([...remaining]);
      }
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Sync failed. Queued records were kept.");
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, [online]);

  useEffect(() => {
    if (online && queue.length) void sync();
  }, [online, queue.length, sync]);

  return { queue, queued: queue.length, online, syncing, syncError, enqueue, sync, refreshQueue };
}
