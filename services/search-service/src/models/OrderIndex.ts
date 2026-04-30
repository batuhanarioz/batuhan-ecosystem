import mongoose, { Schema, Document } from 'mongoose';

export interface IOrderIndex extends Document {
  orderId: string;
  productId: string;
  userId: string;
  quantity: number;
  status: string;
  createdAt: Date;
}

const OrderIndexSchema: Schema = new Schema({
  orderId: { type: String, required: true, unique: true },
  productId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  quantity: { type: Number },
  status: { type: String, default: 'PENDING' },
}, { timestamps: true });

// Full-text search support (though we'll use partial matches for simplicity)
OrderIndexSchema.index({ productId: 'text', orderId: 'text' });

export default mongoose.model<IOrderIndex>('OrderIndex', OrderIndexSchema);
