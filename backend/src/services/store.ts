import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { HarvestBatch, Order } from "@circular/shared";
import { allocatedQuantity, reservedQuantityForBatch } from "./orderRules.js";

type RecordData = Record<string, unknown>;
type Collection = "farmers" | "plots" | "batches" | "prices" | "orders" | "fertilizerOrders" | "agentVisits" | "advisories" | "buyers" | "system";
type Database = Record<Collection, RecordData[]>;

const emptyDatabase = (): Database => ({
  farmers: [],
  plots: [],
  batches: [],
  prices: [],
  orders: [],
  fertilizerOrders: [],
  agentVisits: [],
  advisories: [],
  buyers: [],
  system: []
});

const filePath = process.env.DATA_FILE || path.resolve(process.cwd(), "data/store.json");
let writeQueue: Promise<void> = Promise.resolve();

async function firestore() {
  const driver = process.env.STORAGE_DRIVER || "json";
  if (driver === "json") return undefined;
  if (driver !== "firestore") throw new Error(`Unsupported STORAGE_DRIVER: ${driver}`);
  const { db } = await import("../config/firebase.js");
  return db;
}

function documentId(record: object): string {
  const value = record as { id?: unknown; batchId?: unknown };
  const id = typeof value.id === "string" ? value.id : value.batchId;
  if (typeof id !== "string" || !id) throw new Error("Stored records must have an id or batchId.");
  return id;
}

async function load(): Promise<Database> {
  try {
    const data = JSON.parse(await readFile(filePath, "utf8")) as Partial<Database>;
    return { ...emptyDatabase(), ...data };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return emptyDatabase();
  }
}

async function save(database: Database): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(database, null, 2), "utf8");
  await rename(temporaryPath, filePath);
}

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(operation);
  writeQueue = result.then(() => undefined, () => undefined);
  return result;
}

export async function listRecords<T extends object>(collection: Collection): Promise<T[]> {
  const db = await firestore();
  if (db) {
    const snapshot = await db.collection(collection).get();
    return snapshot.docs.map((document) => document.data() as T);
  }
  await writeQueue;
  const database = await load();
  return database[collection] as unknown as T[];
}

export async function findRecord<T extends object>(
  collection: Collection,
  id: string
): Promise<T | undefined> {
  const records = await listRecords<T>(collection);
  return records.find((record) => (record as { id?: string }).id === id);
}

export function recordAdminBootstrap(record: { id: string; uid: string; createdAt: string }): Promise<boolean> {
  return serialized(async () => {
    const db = await firestore();
    if (db) {
      return db.runTransaction(async (transaction) => {
        const reference = db.collection("system").doc(record.id);
        const existing = await transaction.get(reference);
        if (existing.exists) return existing.data()?.uid === record.uid;
        transaction.create(reference, record);
        return true;
      });
    }

    const database = await load();
    const existing = database.system.find((setting) => setting.id === record.id);
    if (existing) return existing.uid === record.uid;
    database.system.push(record);
    await save(database);
    return true;
  });
}

export function insertRecord<T extends object>(
  collection: Collection,
  record: T
): Promise<T> {
  return serialized(async () => {
    const db = await firestore();
    if (db) {
      await db.collection(collection).doc(documentId(record)).create(record);
      return record;
    }
    const database = await load();
    const id = documentId(record);
    if (database[collection].some((item) => documentId(item) === id)) {
      throw new Error(`A record with ID ${id} already exists in ${collection}.`);
    }
    database[collection].push(record as RecordData);
    await save(database);
    return record;
  });
}

export function upsertRecord<T extends object>(
  collection: Collection,
  predicate: (record: T) => boolean,
  record: T
): Promise<T> {
  return serialized(async () => {
    const db = await firestore();
    if (db) {
      const current = await listRecords<T>(collection);
      const existing = current.find(predicate);
      await db.collection(collection).doc(documentId(existing || record)).set(record);
      return record;
    }
    const database = await load();
    const records = database[collection] as unknown as T[];
    const index = records.findIndex(predicate);
    if (index === -1) records.push(record);
    else records[index] = record;
    await save(database);
    return record;
  });
}

export function updateRecordBy<T extends object>(
  collection: Collection,
  predicate: (record: T) => boolean,
  changes: Partial<T>
): Promise<T | undefined> {
  return serialized(async () => {
    const db = await firestore();
    if (db) {
      const records = await listRecords<T>(collection);
      const current = records.find(predicate);
      if (!current) return undefined;
      const updated = { ...current, ...changes };
      await db.collection(collection).doc(documentId(current)).set(updated);
      return updated;
    }
    const database = await load();
    const records = database[collection] as unknown as T[];
    const index = records.findIndex(predicate);
    if (index === -1) return undefined;
    const updated = { ...records[index], ...changes };
    records[index] = updated;
    await save(database);
    return updated;
  });
}

export type OrderTransitionResult =
  | { order: Order }
  | { error: "not_found" | "invalid_transition" | "insufficient_supply"; batchId?: string };

function transitionAllowed(current: Order["fulfillmentStatus"], next: Order["fulfillmentStatus"]): boolean {
  return (current === "Requested" && (next === "Accepted" || next === "Rejected")) ||
    (current === "Accepted" && next === "Cancelled");
}

export function transitionOrder(
  orderId: string,
  nextStatus: Order["fulfillmentStatus"],
  cancellationReason?: string
): Promise<OrderTransitionResult> {
  return serialized(async () => {
    const db = await firestore();
    if (db) {
      return db.runTransaction(async (transaction) => {
        const orderRef = db.collection("orders").doc(orderId);
        const orderSnapshot = await transaction.get(orderRef);
        if (!orderSnapshot.exists) return { error: "not_found" as const };

        const order = orderSnapshot.data() as Order;
        if (!transitionAllowed(order.fulfillmentStatus, nextStatus)) {
          return { error: "invalid_transition" as const };
        }

        if (nextStatus === "Accepted") {
          const batchSnapshots = await Promise.all(order.batchIds.map((batchId) =>
            transaction.get(db.collection("batches").doc(batchId))
          ));
          const reservationSnapshots = await Promise.all(order.batchIds.map((batchId) =>
            transaction.get(db.collection("orders").where("batchIds", "array-contains", batchId))
          ));

          for (let index = 0; index < order.batchIds.length; index += 1) {
            const batchId = order.batchIds[index];
            const batchSnapshot = batchSnapshots[index];
            if (!batchSnapshot.exists) return { error: "insufficient_supply" as const, batchId };
            const batch = batchSnapshot.data() as HarvestBatch;
            const reservedOrders = reservationSnapshots[index].docs.map((document) => document.data() as Order);
            const reservedKg = reservedQuantityForBatch(batchId, batch.weightKg, reservedOrders, orderId);
            const requestedKg = allocatedQuantity(order, batchId, batch.weightKg);
            if (reservedKg + requestedKg > batch.weightKg) {
              return { error: "insufficient_supply" as const, batchId };
            }
          }
        }

        const updated = {
          ...order,
          fulfillmentStatus: nextStatus,
          ...(nextStatus === "Cancelled" ? { cancellationReason } : {})
        };
        transaction.set(orderRef, updated);
        return { order: updated };
      });
    }

    const database = await load();
    const orders = database.orders as unknown as Order[];
    const order = orders.find((item) => item.id === orderId);
    if (!order) return { error: "not_found" as const };
    if (!transitionAllowed(order.fulfillmentStatus, nextStatus)) {
      return { error: "invalid_transition" as const };
    }

    if (nextStatus === "Accepted") {
      const batches = database.batches as unknown as HarvestBatch[];
      for (const batchId of order.batchIds) {
        const batch = batches.find((item) => item.batchId === batchId);
        if (!batch) return { error: "insufficient_supply" as const, batchId };
        const reservedKg = reservedQuantityForBatch(batchId, batch.weightKg, orders, orderId);
        const requestedKg = allocatedQuantity(order, batchId, batch.weightKg);
        if (reservedKg + requestedKg > batch.weightKg) {
          return { error: "insufficient_supply" as const, batchId };
        }
      }
    }

    const updated = {
      ...order,
      fulfillmentStatus: nextStatus,
      ...(nextStatus === "Cancelled" ? { cancellationReason } : {})
    };
    const index = orders.findIndex((item) => item.id === orderId);
    orders[index] = updated;
    await save(database);
    return { order: updated };
  });
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}
