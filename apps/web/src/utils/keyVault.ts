import type { BYOKProvider } from '@resume-alterer/shared-schemas';

export interface StoredBYOKCredentials {
  provider: BYOKProvider;
  apiKey: string;
  model: string;
  customBaseUrl?: string;
  availableModels?: string[];
}

const DB_NAME = 'resume-alterer-vault';
const STORE_NAME = 'keys';
const KEY_ID = 'aes-gcm-master';
const STORAGE_KEY = 'ra_byok_vault_v1';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getOrCreateMasterKey(): Promise<CryptoKey> {
  const db = await openVaultDb();
  const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(KEY_ID);
    req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
    req.onerror = () => reject(req.error);
  });
  if (existing) return existing;

  // Generate non-extractable AES-GCM 256-bit key scoped to this origin
  const created = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(created, KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return created;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function saveEncryptedCredentials(creds: StoredBYOKCredentials): Promise<void> {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof indexedDB === 'undefined') {
    return;
  }
  const key = await getOrCreateMasterKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(creds));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded)
  );
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ iv: toBase64(iv), data: toBase64(cipher) })
  );
}

export async function loadEncryptedCredentials(): Promise<StoredBYOKCredentials | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle || typeof indexedDB === 'undefined') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { iv?: string; data?: string };
    if (!parsed.iv || !parsed.data) return null;

    const key = await getOrCreateMasterKey();
    const iv = fromBase64(parsed.iv);
    const cipher = fromBase64(parsed.data);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      cipher.buffer as ArrayBuffer
    );
    const creds = JSON.parse(new TextDecoder().decode(plain)) as StoredBYOKCredentials;
    return creds?.apiKey ? creds : null;
  } catch {
    return null;
  }
}

export async function clearEncryptedCredentials(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem('ra_byok_key');
    if (typeof indexedDB !== 'undefined') {
      const db = await openVaultDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(KEY_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // ignore cleanup errors
  }
}
