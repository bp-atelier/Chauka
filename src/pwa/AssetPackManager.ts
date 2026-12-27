import { loadCachedPacks, saveCachedPacks } from './storage';

export const PACKS_CACHE_NAME = 'chauka-packs-v1';

/**
 * Always precached & built-in procedural assets.
 */
export const ALWAYS_READY_PACKS: readonly string[] = [
  'park',
  'indian_classical',
];

/**
 * Procedural PBR locations and synthesized music tracks are available
 * offline out-of-the-box without requiring remote downloads.
 */
export const PROCEDURAL_PACK_IDS: readonly string[] = [
  'park',
  'cafe',
  'living_room',
  'conference_hall',
  'stadium',
  'indian_classical',
  'serene',
  'country',
  'rock',
  'edm',
  'jazz',
  'hip_hop',
  'lofi',
  'none',
];

function isCacheApiAvailable(): boolean {
  return typeof caches !== 'undefined';
}

export class AssetPackManager {
  private cachedPackIds: Set<string> = new Set(ALWAYS_READY_PACKS);
  private initialized = false;

  async init(): Promise<string[]> {
    if (this.initialized) {
      return this.getCachedPackIds();
    }
    const stored = await loadCachedPacks();
    for (const id of ALWAYS_READY_PACKS) {
      this.cachedPackIds.add(id);
    }
    for (const id of stored) {
      this.cachedPackIds.add(id);
    }
    this.initialized = true;
    return this.getCachedPackIds();
  }

  getCachedPackIds(): string[] {
    return Array.from(this.cachedPackIds);
  }

  /**
   * Built-in procedural locations and music tracks are always ready offline.
   * External custom pack IDs are checked against the cached pack registry.
   */
  isPackReady(id: string): boolean {
    if (ALWAYS_READY_PACKS.includes(id) || PROCEDURAL_PACK_IDS.includes(id)) {
      return true;
    }
    return this.cachedPackIds.has(id);
  }

  /**
   * Downloads optional external pack URLs into Cache API with ReadableStream progress.
   */
  async downloadPack(
    id: string,
    urls: string[],
    onProgress?: (progress: number) => void,
  ): Promise<void> {
    if (!urls.length) {
      this.cachedPackIds.add(id);
      await saveCachedPacks(this.getCachedPackIds());
      onProgress?.(1);
      return;
    }

    if (!isCacheApiAvailable()) {
      throw new Error('Offline cache storage is not available in this browser.');
    }

    const cache = await caches.open(PACKS_CACHE_NAME);
    const totalFiles = urls.length;
    let completedFiles = 0;

    for (const url of urls) {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to download pack "${id}" asset: ${response.status}`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;

      if (response.body && totalBytes > 0) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let receivedBytes = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          if (value) {
            chunks.push(value);
            receivedBytes += value.byteLength;
            const fileFraction = Math.min(1, receivedBytes / totalBytes);
            onProgress?.((completedFiles + fileFraction) / totalFiles);
          }
        }

        const totalLength = chunks.reduce((acc, chunk) => acc + chunk.byteLength, 0);
        const merged = new Uint8Array(totalLength);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }

        const reconstructed = new Response(merged, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        });
        await cache.put(url, reconstructed);
      } else {
        await cache.put(url, response.clone());
      }

      completedFiles += 1;
      onProgress?.(completedFiles / totalFiles);
    }

    this.cachedPackIds.add(id);
    await saveCachedPacks(this.getCachedPackIds());
  }

  /**
   * Returns approximate bytes used by optional cached theme/audio packs.
   */
  async getStorageUsageBytes(): Promise<number> {
    let bytes = 0;

    if (isCacheApiAvailable()) {
      try {
        const hasCache = await caches.has(PACKS_CACHE_NAME);
        if (hasCache) {
          const cache = await caches.open(PACKS_CACHE_NAME);
          const keys = await cache.keys();
          for (const request of keys) {
            const response = await cache.match(request);
            if (!response) {
              continue;
            }
            const lenHeader = response.headers.get('content-length');
            if (lenHeader) {
              const parsed = Number(lenHeader);
              if (Number.isFinite(parsed) && parsed > 0) {
                bytes += parsed;
                continue;
              }
            }
            const blob = await response.blob();
            bytes += blob.size;
          }
        }
      } catch {
        // Fall through to storage estimate if cache inspection fails.
      }
    }

    return bytes;
  }

  /**
   * Removes optional downloaded theme/audio packs from Cache API.
   * Built-in procedural packs (`park`, `indian_classical`) remain available.
   */
  async clearCachedThemes(): Promise<void> {
    if (isCacheApiAvailable()) {
      try {
        await caches.delete(PACKS_CACHE_NAME);
      } catch {
        // Ignore deletion errors.
      }
    }
    this.cachedPackIds = new Set(ALWAYS_READY_PACKS);
    await saveCachedPacks(this.getCachedPackIds());
  }
}

export const assetPackManager = new AssetPackManager();
