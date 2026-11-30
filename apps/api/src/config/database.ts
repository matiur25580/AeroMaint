import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectToDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5_000 });
}

export async function disconnectFromDatabase(): Promise<void> {
  await mongoose.disconnect();
}
