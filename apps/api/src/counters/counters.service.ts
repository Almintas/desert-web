import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { Counter } from './counter.schema';

@Injectable()
export class CountersService {
  constructor(@InjectModel(Counter.name) private readonly counterModel: Model<Counter>) {}

  /**
   * Atomically increments the counter and returns the new value.
   * Pass a session so the number is "burned" only if the transaction succeeds.
   *
   * The first order of a year creates the document via upsert. When two such upserts run
   * in concurrent transactions (e.g. in different windows), the server returns to the losing one
   * a WriteConflict with the TransientTransactionError label (not E11000), so
   * withTransaction retries the transaction and the second time the upsert finds the document.
   * Verified with MongoDB 7.0, 8.0 and 8.2. The test "counter upsert conflict in a
   * transaction" (test/orders.concurrency.spec.ts) pins this, so we do not add a separate
   * retry for 11000 here. Without a session the server retries such an upsert itself.
   */
  async next(key: string, session?: ClientSession): Promise<number> {
    const counter = await this.counterModel
      .findOneAndUpdate(
        { _id: key },
        { $inc: { seq: 1 } },
        { upsert: true, new: true, session, lean: true },
      )
      .exec();
    return counter!.seq;
  }
}
