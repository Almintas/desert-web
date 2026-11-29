/**
 * Cleanup of "orphan" Cloudinary images (the images:cleanup script). An orphan: a file
 * in the products folder that no product (active or archived) uses and that is
 * older than the grace period. These are left when an upload is interrupted or the form
 * is closed without attaching the image.
 *
 * All the logic here depends only on interfaces (CloudinaryAdminClient, ProductImageReferences),
 * so it is tested without a real Cloudinary.
 */
import type { Model } from 'mongoose';
import { z } from 'zod';
import type { Product } from '../products/product.schema';

/** All of the shop's folders are under this root (see CLOUDINARY_FOLDER in env.ts). */
export const SAFE_FOLDER_ROOT = 'desert-web/';
export const DEFAULT_GRACE_HOURS = 24;
export const MIN_GRACE_HOURS = 1;
/** Cloudinary Admin API limit for one delete_resources call. */
export const DELETE_BATCH_SIZE = 100;

const HOUR_MS = 3_600_000;

export interface CloudinaryImage {
  publicId: string;
  /** ISO date from Cloudinary (`created_at`). */
  createdAt: string;
  bytes: number;
}

export interface CloudinaryImagePage {
  images: CloudinaryImage[];
  nextCursor?: string;
}

/** Cloudinary result for each publicId: `deleted`, `not_found` or another error. */
export type CloudinaryDeleteResult = Record<string, string>;

/** Admin API actions needed for the cleanup (implemented by CloudinaryService). */
export interface CloudinaryAdminClient {
  /** One `resources` page: resource_type image, type upload, with the given prefix. */
  listImages(prefix: string, nextCursor?: string): Promise<CloudinaryImagePage>;
  /** One `delete_resources` call (up to DELETE_BATCH_SIZE publicIds). */
  deleteImages(publicIds: string[]): Promise<CloudinaryDeleteResult>;
}

/** Which images the products use (implemented by mongoImageReferences). */
export interface ProductImageReferences {
  /** All publicIds from all products, both active and archived. */
  allReferenced(): Promise<Set<string>>;
  /** How many products have at least one image (an independent check). */
  countProductsWithImages(): Promise<number>;
  /** Which of the given publicIds are in use now (checked before each delete batch). */
  referencedAmong(publicIds: string[]): Promise<Set<string>>;
}

export class CleanupSafetyError extends Error {}

/**
 * The folder prefix with a trailing "/" (so that `.../products` does not include `.../products-old`).
 * Throws if the folder is empty or not under `desert-web/`.
 */
export function folderPrefix(folder: string): string {
  const trimmed = folder.trim().replace(/\/+$/, '');
  if (trimmed === '') {
    throw new CleanupSafetyError('Cloudinary folder resolved to an empty string: aborting.');
  }
  if (!trimmed.startsWith(SAFE_FOLDER_ROOT) || trimmed.length <= SAFE_FOLDER_ROOT.length) {
    throw new CleanupSafetyError(
      `Cloudinary folder "${trimmed}" is not inside "${SAFE_FOLDER_ROOT}": aborting.`,
    );
  }
  if (trimmed.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    throw new CleanupSafetyError(`Cloudinary folder "${trimmed}" is not a plain path: aborting.`);
  }
  return `${trimmed}/`;
}

const graceHoursSchema = z.coerce
  .number({ error: '--older-than-hours must be a whole number' })
  .int('--older-than-hours must be a whole number')
  .min(MIN_GRACE_HOURS, `--older-than-hours must be at least ${MIN_GRACE_HOURS}`);

/** The `--older-than-hours` value; without it DEFAULT_GRACE_HOURS. */
export function parseOlderThanHours(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_GRACE_HOURS;
  const parsed = graceHoursSchema.safeParse(raw.trim() === '' ? Number.NaN : raw);
  if (!parsed.success) throw new CleanupSafetyError(parsed.error.issues[0]!.message);
  return parsed.data;
}

export interface OrphanSelection {
  orphans: CloudinaryImage[];
  referenced: number;
  /** Newer than the grace period (or without a valid date): may be uploading right now. */
  tooNew: number;
  /** Not in this folder (the Cloudinary prefix search should not return these; left alone). */
  outsideFolder: number;
}

/**
 * Pure orphan selection. An orphan: in the folder, unused and created strictly earlier
 * than `now - olderThanHours`. Doubtful cases (a bad date, another folder) are left alone.
 */
export function selectOrphans(input: {
  images: readonly CloudinaryImage[];
  referenced: ReadonlySet<string>;
  folder: string;
  now: Date;
  olderThanHours: number;
}): OrphanSelection {
  const prefix = folderPrefix(input.folder);
  if (!Number.isFinite(input.olderThanHours) || input.olderThanHours < MIN_GRACE_HOURS) {
    throw new CleanupSafetyError(`Grace period must be at least ${MIN_GRACE_HOURS} h.`);
  }
  const cutoff = input.now.getTime() - input.olderThanHours * HOUR_MS;
  const result: OrphanSelection = { orphans: [], referenced: 0, tooNew: 0, outsideFolder: 0 };
  for (const image of input.images) {
    if (!image.publicId.startsWith(prefix) || image.publicId.length <= prefix.length) {
      result.outsideFolder += 1;
    } else if (input.referenced.has(image.publicId)) {
      result.referenced += 1;
    } else {
      const created = Date.parse(image.createdAt);
      if (Number.isNaN(created) || created >= cutoff) result.tooNew += 1;
      else result.orphans.push(image);
    }
  }
  return result;
}

/**
 * If the DB returned zero used images although there are products with images, the query or
 * the connection is broken: continuing would delete everything.
 */
export function assertReferencesLoaded(referencedCount: number, productsWithImages: number): void {
  if (referencedCount === 0 && productsWithImages > 0) {
    throw new CleanupSafetyError(
      `DB returned 0 referenced images, but ${productsWithImages} product(s) have images: ` +
        'something is wrong with the query or the connection. Aborting.',
    );
  }
}

/** All files in the folder (Cloudinary pagination via next_cursor). */
export async function listAllImages(
  client: CloudinaryAdminClient,
  prefix: string,
): Promise<CloudinaryImage[]> {
  const images: CloudinaryImage[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await client.listImages(prefix, cursor);
    images.push(...page.images);
    cursor = page.nextCursor || undefined;
    if (cursor !== undefined) {
      if (seenCursors.has(cursor)) throw new Error('Cloudinary returned a repeated next_cursor');
      seenCursors.add(cursor);
    }
  } while (cursor !== undefined);
  return images;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const sumBytes = (images: readonly CloudinaryImage[]) =>
  images.reduce((sum, i) => sum + (Number.isFinite(i.bytes) ? i.bytes : 0), 0);

export interface CleanupOptions {
  folder: string;
  olderThanHours: number;
  apply: boolean;
  now?: Date;
  log?: (line: string) => void;
}

export interface CleanupReport {
  scanned: number;
  selection: OrphanSelection;
  /** Deleted (including `not_found`: they were already gone). Dry run: 0. */
  deleted: number;
  /** Attached to a product at the last moment: not deleted. */
  skippedNowReferenced: number;
  failed: string[];
}

/**
 * Full cleanup. A dry run (the default) only lists the orphans; with `apply` it deletes in batches
 * of DELETE_BATCH_SIZE, logs errors and continues (they are returned in `failed`).
 */
export async function runImageCleanup(
  client: CloudinaryAdminClient,
  references: ProductImageReferences,
  options: CleanupOptions,
): Promise<CleanupReport> {
  const log = options.log ?? ((line: string) => console.log(line));
  const now = options.now ?? new Date();
  const prefix = folderPrefix(options.folder);

  const images = await listAllImages(client, prefix);
  const referenced = await references.allReferenced();
  assertReferencesLoaded(referenced.size, await references.countProductsWithImages());

  const selection = selectOrphans({
    images,
    referenced,
    folder: options.folder,
    now,
    olderThanHours: options.olderThanHours,
  });
  const report: CleanupReport = {
    scanned: images.length,
    selection,
    deleted: 0,
    skippedNowReferenced: 0,
    failed: [],
  };

  log(`Folder: ${prefix} (resource_type=image, type=upload)`);
  log(
    `Scanned ${images.length} file(s): ${selection.referenced} referenced by products, ` +
      `${selection.tooNew} newer than ${options.olderThanHours} h, ` +
      `${selection.outsideFolder} outside the folder, ${selection.orphans.length} orphan(s).`,
  );
  if (selection.orphans.length === 0) {
    log('Nothing to delete.');
    return report;
  }

  const orphans = [...selection.orphans].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const o of orphans) log(`  ${o.publicId}  ${o.createdAt}  ${formatBytes(o.bytes)}`);
  log(`Total: ${orphans.length} orphan(s), ${formatBytes(sumBytes(orphans))}.`);

  if (!options.apply) {
    log('Dry run: nothing deleted. Re-run with --apply to delete these files.');
    return report;
  }

  const batches = Math.ceil(orphans.length / DELETE_BATCH_SIZE);
  for (let b = 0; b < batches; b++) {
    const label = `Batch ${b + 1}/${batches}`;
    let ids = orphans
      .slice(b * DELETE_BATCH_SIZE, (b + 1) * DELETE_BATCH_SIZE)
      .map((o) => o.publicId);
    try {
      // The image may have been attached after the first DB read (e.g. a form left open for a long time).
      const nowReferenced = await references.referencedAmong(ids);
      if (nowReferenced.size > 0) {
        report.skippedNowReferenced += nowReferenced.size;
        log(`${label}: skipping ${nowReferenced.size} file(s) attached in the meantime`);
        ids = ids.filter((id) => !nowReferenced.has(id));
      }
      if (ids.length === 0) continue;

      const result = await client.deleteImages(ids);
      const failed = ids.filter((id) => result[id] !== 'deleted' && result[id] !== 'not_found');
      const notFound = ids.filter((id) => result[id] === 'not_found').length;
      report.deleted += ids.length - failed.length;
      report.failed.push(...failed);
      log(
        `${label}: deleted ${ids.length - failed.length - notFound}, ` +
          `already gone ${notFound}, failed ${failed.length}`,
      );
      for (const id of failed) log(`  failed: ${id} (${result[id] ?? 'no result'})`);
    } catch (error) {
      const message = error instanceof Error ? error.message : JSON.stringify(error);
      report.failed.push(...ids);
      log(`${label}: failed (${ids.length} file(s)): ${message}`);
    }
  }
  log(
    `Done: ${report.deleted} deleted, ${report.failed.length} failed` +
      (report.skippedNowReferenced > 0 ? `, ${report.skippedNowReferenced} skipped` : '') +
      '.',
  );
  return report;
}

/** ProductImageReferences via Mongoose: no isActive filter, because archived products keep their images. */
export function mongoImageReferences(productModel: Model<Product>): ProductImageReferences {
  const distinctIds = async (filter: Record<string, unknown>) =>
    (await productModel.distinct('images.publicId', filter).exec()).filter(
      (id): id is string => typeof id === 'string' && id !== '',
    );
  return {
    allReferenced: async () => new Set(await distinctIds({})),
    countProductsWithImages: () =>
      productModel.countDocuments({ 'images.0': { $exists: true } }).exec(),
    referencedAmong: async (publicIds) => {
      // distinct returns all publicIds of the matched products, so we narrow it down to the requested ones.
      const wanted = new Set(publicIds);
      const found = await distinctIds({ 'images.publicId': { $in: publicIds } });
      return new Set(found.filter((id) => wanted.has(id)));
    },
  };
}
