import type { Connection } from 'mongoose';

export interface CreatedIndexesReport {
  model: string;
  collection: string;
  /** Indexes that did not exist before. */
  created: string[];
}

async function indexNames(connection: Connection, collection: string): Promise<Set<string>> {
  try {
    const indexes = await connection.db!.collection(collection).indexes();
    return new Set(indexes.map((i) => String(i.name)));
  } catch {
    // The collection does not exist yet.
    return new Set();
  }
}

/**
 * Creates all indexes defined in the schemas for all models of the connection.
 * Uses createIndexes, NOT syncIndexes: existing indexes are never dropped.
 */
export async function createAllIndexes(connection: Connection): Promise<CreatedIndexesReport[]> {
  const report: CreatedIndexesReport[] = [];
  for (const model of Object.values(connection.models)) {
    const collection = model.collection.collectionName;
    const before = await indexNames(connection, collection);
    await model.createIndexes();
    const after = await indexNames(connection, collection);
    report.push({
      model: model.modelName,
      collection,
      created: [...after].filter((name) => name !== '_id_' && !before.has(name)),
    });
  }
  return report;
}
