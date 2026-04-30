import mongoose, { Schema, Document } from 'mongoose';

export interface IStock extends Document {
  productId: string;
  quantity: number;
  updatedAt: Date;
}

const StockSchema: Schema = new Schema({
  productId: { type: String, required: true, unique: true },
  quantity: { type: Number, required: true, default: 0 },
}, { timestamps: true });

export default mongoose.model<IStock>('Stock', StockSchema);
