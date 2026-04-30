import Stock from '../models/Stock';

export class StockService {
  static async checkAndDecreaseStock(productId: string, quantity: number) {
    const stock = await Stock.findOne({ productId });

    if (!stock) {
      console.log(`❌ Product ${productId} not found in stock`);
      return { success: false, reason: 'PRODUCT_NOT_FOUND' };
    }

    if (stock.quantity < quantity) {
      console.log(`❌ Insufficient stock for ${productId}. Available: ${stock.quantity}, Requested: ${quantity}`);
      return { success: false, reason: 'INSUFFICIENT_STOCK' };
    }

    stock.quantity -= quantity;
    await stock.save();

    console.log(`✅ Stock decreased for ${productId}. New quantity: ${stock.quantity}`);
    return { success: true };
  }

  static async addStock(productId: string, quantity: number) {
    return Stock.findOneAndUpdate(
      { productId },
      { $inc: { quantity } },
      { upsert: true, new: true }
    );
  }
}
