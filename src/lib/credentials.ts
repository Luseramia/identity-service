const DATABASE = "identity-console";
const STORE = "device-credentials";

export type DeviceCredential = {
  id: string;
  label: string;
  createdAt: string;
  publicKey: string;
  keyPair: CryptoKeyPair;
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Cannot open the device key store"));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Device key store operation failed"));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => reject(transaction.error || new Error("Device key store operation failed"));
  });
}

function base64(bytes: ArrayBuffer) {
  const values = new Uint8Array(bytes);
  let output = "";
  for (const value of values) output += String.fromCharCode(value);
  return btoa(output);
}

function base64url(bytes: ArrayBuffer) {
  return base64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function listCredentials(): Promise<DeviceCredential[]> {
  const credentials = await run<DeviceCredential[]>("readonly", (store) => store.getAll());
  return credentials.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createDeviceCredential(label: string): Promise<DeviceCredential> {
  if (!window.isSecureContext || !crypto.subtle) {
    throw new Error("Device keys require a secure context (HTTPS or localhost).");
  }
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const publicKey = base64(await crypto.subtle.exportKey("spki", keyPair.publicKey));
  return {
    id: crypto.randomUUID(),
    label: label.trim() || "อุปกรณ์ของฉัน",
    createdAt: new Date().toISOString(),
    publicKey,
    keyPair,
  };
}

export const saveCredential = (credential: DeviceCredential) =>
  run<IDBValidKey>("readwrite", (store) => store.put(credential));

export const deleteCredential = (id: string) =>
  run<undefined>("readwrite", (store) => store.delete(id));

export async function signMessage(credential: DeviceCredential, message: string) {
  const bytes = new TextEncoder().encode(message);
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    credential.keyPair.privateKey,
    bytes,
  );
  return base64url(signature);
}
