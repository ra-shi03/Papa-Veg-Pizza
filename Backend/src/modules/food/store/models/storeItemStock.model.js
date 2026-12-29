import mongoose from 'mongoose';

// A product that is out of stock at one store (Menu Stock page, or an item switched off on the store's Pet Pooja).
// A row means "off"; no row means it can be ordered. With `backAt` the product is on again from that time: every read
// compares the time (menuStock.service.js), so nothing has to run at that moment, and the index only clears old rows.

const storeItemStockSchema = new mongoose.Schema(
    {
        storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodStore', required: true },
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
        offAt: { type: Date, default: Date.now },
        backAt: { type: Date, default: null }, // null = until someone switches it on
        by: { type: String, default: '' } // the store manager's name, or 'Pet Pooja'
    },
    { collection: 'food_store_item_stock', timestamps: true }
);

storeItemStockSchema.index({ storeId: 1, productId: 1 }, { unique: true });
storeItemStockSchema.index({ backAt: 1 }, { expireAfterSeconds: 0 });

export const StoreItemStock = mongoose.model('StoreItemStock', storeItemStockSchema);
