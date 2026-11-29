import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ collection: 'adminSessions', timestamps: { createdAt: true, updatedAt: false } })
export class AdminSession {
  _id!: Types.ObjectId;

  /** SHA-256 (hex) of the session token. The token itself is never stored. */
  @Prop({ required: true })
  tokenHash!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, ref: 'Admin' })
  adminId!: Types.ObjectId;

  /** A TTL index deletes expired sessions (not immediately, so it is also checked on the request). */
  @Prop({ required: true })
  expiresAt!: Date;

  createdAt!: Date;
}

export const AdminSessionSchema = SchemaFactory.createForClass(AdminSession);

AdminSessionSchema.index({ tokenHash: 1 }, { unique: true });
AdminSessionSchema.index({ adminId: 1 });
AdminSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
