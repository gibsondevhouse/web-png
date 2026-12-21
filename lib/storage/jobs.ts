import { CaptureJobError, toJobFailure, type ErrorCode, type JobFailure } from '../capture/errors';
import { canTransitionJobState, isTerminalJobState } from '../capture/state-machine';
import {
  JOB_SCHEMA_VERSION,
  MIME_PNG,
  isJobId,
  isJobManifest,
  validateJobManifest,
  type CaptureExtent,
  type JobId,
  type JobManifest,
  type JobState,
  type PartDescriptor,
  type PixelDimensions,
} from '../capture/types';
import {
  BLOB_JOB_INDEX,
  BLOB_STORE,
  MANIFEST_STORE,
  isQuotaExceededError,
  openCaptureDatabase,
  requestToPromise,
  transactionDone,
} from './db';

/** Ready preview jobs expire after 24 hours. */
export const READY_JOB_TTL_MS = 24 * 60 * 60 * 1000;
/** Non-ready jobs expire 10 minutes after their last durable heartbeat or progress update. */
export const ORPHAN_JOB_TTL_MS = 10 * 60 * 1000;

export interface CreateJobInput {
  jobId: JobId;
  source: JobManifest['source'];
  now: number;
}

export interface JobDetailsPatch {
  extent?: CaptureExtent | null;
  pixelDimensions?: PixelDimensions | null;
  warnings?: string[];
}

export interface CommitReadyInput {
  blob: Blob;
  blobKey: string;
  now: number;
}

export interface BlobRecord {
  blobKey: string;
  jobId: JobId;
  mimeType: typeof MIME_PNG;
  byteSize: number;
  blob: Blob;
}

export interface ReadyCapture {
  manifest: JobManifest;
  blob: Blob;
}

function assertValidManifest(manifest: JobManifest): void {
  const validation = validateJobManifest(manifest);
  if (!validation.ok) throw new Error(`Invalid job manifest: ${validation.issues.join('; ')}`);
}

function decodeStoredManifest(record: unknown): JobManifest | null {
  if (record === undefined) return null;
  if (!isJobManifest(record)) throw new Error('Stored job manifest is invalid');
  return record;
}

/**
 * IndexedDB-backed store for job manifests and binary PNG blobs. It is the
 * authoritative record of M1 job state and never writes URLs, titles, or
 * pixels to logs.
 */
export class CaptureJobStore {
  readonly #factory: IDBFactory;
  #dbPromise: Promise<IDBDatabase> | null = null;

  constructor(factory: IDBFactory = indexedDB) {
    this.#factory = factory;
  }

  async close(): Promise<void> {
    const pending = this.#dbPromise;
    this.#dbPromise = null;
    if (pending) {
      try {
        (await pending).close();
      } catch {
        // The database never opened.
      }
    }
  }

  #db(): Promise<IDBDatabase> {
    if (this.#dbPromise === null) {
      this.#dbPromise = openCaptureDatabase(this.#factory).catch((error: unknown) => {
        this.#dbPromise = null;
        throw error;
      });
    }
    return this.#dbPromise;
  }

  #handleWriteError(transaction: IDBTransaction, error: unknown): never {
    try {
      transaction.abort();
    } catch {
      // The transaction already finished or aborted.
    }
    if (isQuotaExceededError(error)) throw new CaptureJobError('STORAGE_FULL', { cause: error });
    throw error;
  }

  async createJob(input: CreateJobInput): Promise<JobManifest> {
    const manifest: JobManifest = {
      schemaVersion: JOB_SCHEMA_VERSION,
      jobId: input.jobId,
      source: { ...input.source },
      createdAt: input.now,
      updatedAt: input.now,
      heartbeatAt: input.now,
      expiresAt: input.now + ORPHAN_JOB_TTL_MS,
      state: 'preparing',
      extent: null,
      pixelDimensions: null,
      warnings: [],
      parts: [],
    };
    assertValidManifest(manifest);
    const db = await this.#db();
    const transaction = db.transaction(MANIFEST_STORE, 'readwrite');
    try {
      await requestToPromise(transaction.objectStore(MANIFEST_STORE).add(manifest));
      await transactionDone(transaction);
      return manifest;
    } catch (error) {
      this.#handleWriteError(transaction, error);
    }
  }

  async getJob(jobId: JobId): Promise<JobManifest | null> {
    if (!isJobId(jobId)) return null;
    const db = await this.#db();
    const transaction = db.transaction(MANIFEST_STORE, 'readonly');
    const record: unknown = await requestToPromise(
      transaction.objectStore(MANIFEST_STORE).get(jobId),
    );
    await transactionDone(transaction);
    return decodeStoredManifest(record);
  }

  async listJobs(): Promise<JobManifest[]> {
    const db = await this.#db();
    const transaction = db.transaction(MANIFEST_STORE, 'readonly');
    const records: unknown[] = await requestToPromise(
      transaction.objectStore(MANIFEST_STORE).getAll(),
    );
    await transactionDone(transaction);
    return records
      .map((record) => decodeStoredManifest(record))
      .filter((manifest): manifest is JobManifest => manifest !== null);
  }

  async #mutateJob(
    jobId: JobId,
    mutate: (manifest: JobManifest) => JobManifest,
  ): Promise<JobManifest> {
    const db = await this.#db();
    const transaction = db.transaction(MANIFEST_STORE, 'readwrite');
    try {
      const store = transaction.objectStore(MANIFEST_STORE);
      const current = decodeStoredManifest(await requestToPromise(store.get(jobId)));
      if (current === null) throw new Error(`Job not found: ${jobId}`);
      const next = mutate(current);
      assertValidManifest(next);
      await requestToPromise(store.put(next));
      await transactionDone(transaction);
      return next;
    } catch (error) {
      this.#handleWriteError(transaction, error);
    }
  }

  /** Update measured details and refresh the durable heartbeat/expiry. */
  async updateJobDetails(jobId: JobId, patch: JobDetailsPatch, now: number): Promise<JobManifest> {
    return this.#mutateJob(jobId, (current) => {
      if (isTerminalJobState(current.state)) {
        throw new Error(`Cannot update details of a terminal job: ${current.state}`);
      }
      return {
        ...current,
        ...patch,
        updatedAt: now,
        heartbeatAt: now,
        expiresAt: now + ORPHAN_JOB_TTL_MS,
      };
    });
  }

  async transitionJob(
    jobId: JobId,
    nextState: JobState,
    now: number,
    options: { failure?: JobFailure } = {},
  ): Promise<JobManifest> {
    return this.#mutateJob(jobId, (current) => {
      if (!canTransitionJobState(current.state, nextState)) {
        throw new Error(`Illegal job state transition: ${current.state} -> ${nextState}`);
      }
      if (nextState === 'failed' && options.failure === undefined) {
        throw new Error('Failed jobs require a failure payload');
      }
      if (nextState !== 'failed' && options.failure !== undefined) {
        throw new Error('Failure payload is only allowed for failed jobs');
      }
      const next: JobManifest = {
        ...current,
        state: nextState,
        updatedAt: now,
        heartbeatAt: now,
        expiresAt: now + (nextState === 'ready' ? READY_JOB_TTL_MS : ORPHAN_JOB_TTL_MS),
      };
      if (options.failure !== undefined) next.failure = options.failure;
      return next;
    });
  }

  /** Single-transaction mutation that returns null when the job does not exist. */
  async #mutateIfPresent(
    jobId: JobId,
    mutate: (manifest: JobManifest) => JobManifest,
  ): Promise<JobManifest | null> {
    const db = await this.#db();
    const transaction = db.transaction(MANIFEST_STORE, 'readwrite');
    try {
      const store = transaction.objectStore(MANIFEST_STORE);
      const current = decodeStoredManifest(await requestToPromise(store.get(jobId)));
      if (current === null) {
        await transactionDone(transaction);
        return null;
      }
      const next = mutate(current);
      if (next !== current) {
        assertValidManifest(next);
        await requestToPromise(store.put(next));
      }
      await transactionDone(transaction);
      return next;
    } catch (error) {
      this.#handleWriteError(transaction, error);
    }
  }

  /** Move an active job to failed. Terminal jobs are returned unchanged (idempotent). */
  async failJob(jobId: JobId, code: ErrorCode, now: number): Promise<JobManifest | null> {
    return this.#mutateIfPresent(jobId, (current) => {
      if (isTerminalJobState(current.state)) return current;
      return {
        ...current,
        state: 'failed',
        failure: toJobFailure(code),
        updatedAt: now,
        heartbeatAt: now,
        expiresAt: now + ORPHAN_JOB_TTL_MS,
      };
    });
  }

  /** Move an active job to canceled. Terminal jobs are returned unchanged (idempotent). */
  async cancelJob(jobId: JobId, now: number): Promise<JobManifest | null> {
    return this.#mutateIfPresent(jobId, (current) => {
      if (isTerminalJobState(current.state)) return current;
      return {
        ...current,
        state: 'canceled',
        updatedAt: now,
        heartbeatAt: now,
        expiresAt: now + ORPHAN_JOB_TTL_MS,
      };
    });
  }

  /** Mark an interrupted non-terminal job as an explicit failure after worker restart. */
  async reconcileInterruptedJob(jobId: JobId, now: number): Promise<JobManifest | null> {
    return this.#mutateIfPresent(jobId, (current) => {
      if (isTerminalJobState(current.state)) return current;
      return {
        ...current,
        state: 'failed',
        failure: toJobFailure('CANCELED'),
        updatedAt: now,
        heartbeatAt: now,
        expiresAt: now + ORPHAN_JOB_TTL_MS,
      };
    });
  }

  /**
   * Atomically persist the PNG blob and the ready manifest in one transaction.
   * Either both records commit or neither does.
   */
  async commitReadyJob(jobId: JobId, input: CommitReadyInput): Promise<JobManifest> {
    const db = await this.#db();
    const transaction = db.transaction([MANIFEST_STORE, BLOB_STORE], 'readwrite');
    try {
      const manifests = transaction.objectStore(MANIFEST_STORE);
      const current = decodeStoredManifest(await requestToPromise(manifests.get(jobId)));
      if (current === null) throw new Error(`Job not found: ${jobId}`);
      if (current.state !== 'composing' || !canTransitionJobState(current.state, 'ready')) {
        throw new Error(`Job must be composing before the ready commit: ${current.state}`);
      }
      const pixelDimensions = current.pixelDimensions;
      if (pixelDimensions === null) throw new Error('Composing jobs require pixelDimensions');
      if (input.blob.size <= 0) throw new CaptureJobError('ENCODE_FAILED');
      const descriptor: PartDescriptor = {
        index: 0,
        bounds: { x: 0, y: 0, width: pixelDimensions.width, height: pixelDimensions.height },
        mimeType: MIME_PNG,
        byteSize: input.blob.size,
        blobKey: input.blobKey,
      };
      const next: JobManifest = {
        ...current,
        state: 'ready',
        parts: [descriptor],
        updatedAt: input.now,
        heartbeatAt: input.now,
        expiresAt: input.now + READY_JOB_TTL_MS,
      };
      assertValidManifest(next);
      const record: BlobRecord = {
        blobKey: input.blobKey,
        jobId,
        mimeType: MIME_PNG,
        byteSize: input.blob.size,
        blob: input.blob,
      };
      await requestToPromise(transaction.objectStore(BLOB_STORE).put(record));
      await requestToPromise(manifests.put(next));
      await transactionDone(transaction);
      return next;
    } catch (error) {
      this.#handleWriteError(transaction, error);
    }
  }

  /** Read a capture only when it is ready with a stored blob; non-ready jobs fail closed. */
  async getReadyCapture(jobId: JobId): Promise<ReadyCapture | null> {
    if (!isJobId(jobId)) return null;
    const db = await this.#db();
    const transaction = db.transaction([MANIFEST_STORE, BLOB_STORE], 'readonly');
    const manifest = decodeStoredManifest(
      await requestToPromise(transaction.objectStore(MANIFEST_STORE).get(jobId)),
    );
    if (manifest === null || manifest.state !== 'ready' || manifest.parts.length === 0) {
      return null;
    }
    const part = manifest.parts[0];
    if (part === undefined) return null;
    const record = (await requestToPromise(
      transaction.objectStore(BLOB_STORE).get(part.blobKey),
    )) as BlobRecord | undefined;
    if (
      record === undefined ||
      record.jobId !== jobId ||
      record.byteSize !== part.byteSize ||
      !(record.blob instanceof Blob)
    ) {
      return null;
    }
    await transactionDone(transaction);
    return { manifest, blob: record.blob };
  }

  /** Delete a manifest and all of its blobs. */
  async deleteJob(jobId: JobId): Promise<void> {
    const db = await this.#db();
    const transaction = db.transaction([MANIFEST_STORE, BLOB_STORE], 'readwrite');
    try {
      const blobs = transaction.objectStore(BLOB_STORE);
      const keys = await requestToPromise(blobs.index(BLOB_JOB_INDEX).getAllKeys(jobId));
      for (const key of keys) await requestToPromise(blobs.delete(key));
      await requestToPromise(transaction.objectStore(MANIFEST_STORE).delete(jobId));
      await transactionDone(transaction);
    } catch (error) {
      this.#handleWriteError(transaction, error);
    }
  }
}
