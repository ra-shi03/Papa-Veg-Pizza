import { customizationFor } from '../services/customization.service.js';
import { priceMenuForStore } from '../../orders/services/menu-store-pricing.service.js';
import { Product } from '../models/product.model.js';
import { Addon } from '../models/addon.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { CategoryProduct } from '../models/categoryProduct.model.js';
import mongoose from 'mongoose';
import { escapeRegex } from '../../../../utils/helpers.js';

export async function getProducts(req, res, next) {
    try {
        const { page, limit, search, category, status } = req.query;

        const filter = {};
        if (search && search.trim()) {
            filter.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
        }
        if (status && status !== 'All') {
            filter.status = status;
        }
        if (category && category !== 'All' && category !== 'All Categories') {
            if (mongoose.Types.ObjectId.isValid(category)) {
                filter.categoryId = category;
            } else {
                const matchingCats = await CategoryProduct.find({ 
                    $or: [
                        { label: { $regex: escapeRegex(category.trim()), $options: 'i' } },
                        { name: { $regex: escapeRegex(category.trim()), $options: 'i' } }
                    ]
                }).select('_id');
                if (matchingCats.length > 0) {
                    filter.categoryId = { $in: matchingCats.map(c => c._id) };
                }
            }
        }

        const pageNum = parseInt(page, 10);
        const limitNum = parseInt(limit, 10);

        if (pageNum && limitNum) {
            const totalCount = await Product.countDocuments(filter);
            const totalPages = Math.max(1, Math.ceil(totalCount / limitNum));
            const skip = (pageNum - 1) * limitNum;

            const products = await Product.find(filter)
                .populate('categoryId', 'label name badge icon sort customizable customizeTypes')
                .populate('toppings')
                .populate('crusts')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limitNum);

            return res.status(200).json({
                success: true,
                data: products,
                pagination: {
                    totalCount,
                    totalPages,
                    currentPage: pageNum,
                    limit: limitNum
                }
            });
        }

        const products = await Product.find(filter)
            .populate('categoryId', 'label name badge icon sort customizable customizeTypes')
            .populate('toppings')
            .populate('crusts')
            .sort({ createdAt: -1 });
            
        res.status(200).json({ success: true, data: products, totalCount: products.length });
    } catch (error) {
        next(error);
    }
}

export async function getProductStats(req, res, next) {
    try {
        const { search, category, status } = req.query;

        const filter = {};
        if (search && search.trim()) {
            filter.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
        }
        if (status && status !== 'All') {
            filter.status = status;
        }
        if (category && category !== 'All' && category !== 'All Categories') {
            if (mongoose.Types.ObjectId.isValid(category)) {
                filter.categoryId = category;
            } else {
                const matchingCats = await CategoryProduct.find({ 
                    $or: [
                        { label: { $regex: escapeRegex(category.trim()), $options: 'i' } },
                        { name: { $regex: escapeRegex(category.trim()), $options: 'i' } }
                    ]
                }).select('_id');
                if (matchingCats.length > 0) {
                    filter.categoryId = { $in: matchingCats.map(c => c._id) };
                }
            }
        }

        const totalProducts = await Product.countDocuments(filter);
        const activeProducts = await Product.countDocuments({ ...filter, status: { $regex: /^active$/i } });
        const draftProducts = await Product.countDocuments({ ...filter, status: { $regex: /^draft$/i } });
        const archivedProducts = await Product.countDocuments({ ...filter, status: { $regex: /^archived$/i } });
        const vegProducts = await Product.countDocuments({ ...filter, vegType: { $regex: /^veg/i } });
        const customizableProducts = await Product.countDocuments({
            ...filter,
            $or: [
                { 'sizes.1': { $exists: true } },
                { 'toppings.0': { $exists: true } },
                { isCustomizable: true }
            ]
        });
        const outOfStockProducts = await Product.countDocuments({
            ...filter,
            $or: [
                { availability: { $regex: /out of stock/i } },
                { status: { $regex: /out of stock/i } }
            ]
        });

        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        const addedThisMonth = await Product.countDocuments({ ...filter, createdAt: { $gte: startOfMonth } });

        res.status(200).json({
            success: true,
            data: {
                totalProducts,
                activeProducts,
                draftProducts,
                archivedProducts,
                vegProducts,
                customizableProducts,
                outOfStockProducts,
                addedThisMonth
            }
        });
    } catch (error) {
        next(error);
    }
}

/** Adds `customization` (which add-on ids the customer may pick) to each product of a public list. */
async function withCustomization(products) {
    const addons = await Addon.find({ status: { $ne: 'Inactive' } }).select('type status').lean();
    return products.map((p) => {
        const plain = typeof p.toObject === 'function' ? p.toObject() : p;
        const { customizable, crusts, extras } = customizationFor(plain, plain.categoryId, addons);
        const ids = (list) => list.map((a) => String(a._id));
        return { ...plain, customization: { customizable, crustIds: ids(crusts), addonIds: ids(extras) } };
    });
}

export async function getPublicProducts(req, res, next) {
    try {
        const { category, search } = req.query;

        const filter = { status: { $regex: /^active$/i } };
        if (search && search.trim()) {
            filter.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
        }
        if (category && category !== 'All' && category !== 'All Categories') {
            if (mongoose.Types.ObjectId.isValid(category)) {
                filter.categoryId = category;
            } else {
                const matchingCats = await CategoryProduct.find({ 
                    $or: [
                        { label: { $regex: escapeRegex(category.trim()), $options: 'i' } },
                        { name: { $regex: escapeRegex(category.trim()), $options: 'i' } }
                    ]
                }).select('_id');
                if (matchingCats.length > 0) {
                    filter.categoryId = { $in: matchingCats.map(c => c._id) };
                }
            }
        }

        const products = await Product.find(filter)
            .populate('categoryId', 'label name badge icon sort customizable customizeTypes')
            .populate('toppings')
            .populate('crusts')
            .sort({ createdAt: -1 });

        const priced = await withCustomization(await priceMenuForStore(products, req.query));
        res.status(200).json({ success: true, data: priced, totalCount: priced.length });
    } catch (error) {
        next(error);
    }
}

// Display fields only: what the customer's product page shows. No store/franchise lists, no audit fields.
const toPublicAddon = (a) => (a && typeof a === 'object' && a.name
    ? { _id: String(a._id), name: a.name, type: a.type || '', image: a.image || '', prices: (a.prices || []).map((p) => ({ size: p.size, price: Number(p.price) || 0 })) }
    : null);

export function toPublicProduct(p) {
    const category = p.categoryId && typeof p.categoryId === 'object' ? p.categoryId : null;
    return {
        _id: String(p._id),
        id: String(p._id),
        name: p.name,
        shortDescription: p.shortDescription || '',
        description: p.description || '',
        image: p.image || '',
        badge: p.badge || '',
        price: Number(p.price) || 0,
        originalPrice: Number(p.originalPrice) || 0,
        discount: Number(p.discount) || 0,
        discountType: p.discountType || 'percentage',
        saveAmount: Number(p.saveAmount) || 0,
        vegType: p.vegType || 'veg',
        availability: p.availability || 'In Stock',
        inStock: p.inStock !== false,
        category: category ? { _id: String(category._id), label: category.label || category.name || '' } : null,
        sizes: (p.sizes || []).map((s) => ({
            size: s.size, price: Number(s.price) || 0, originalPrice: Number(s.originalPrice) || 0, description: s.description || '',
        })),
        defaultCrust: p.defaultCrust || '',
        showCrust: p.showCrust !== false,
        toppings: (p.toppings || []).map(toPublicAddon).filter(Boolean),
        crusts: (p.crusts || []).map(toPublicAddon).filter(Boolean),
        customization: p.customization,
    };
}

/**
 * GET /v1/food/products/public/:id : one active product for the customer's product page (home banners link here).
 * Priced for the customer's store exactly like the menu (?storeId= or ?lat=&lng=), so the page, the cart and the
 * order agree. Draft, archived or unknown ids, and products the store hides, are 404.
 */
export async function getPublicProductById(req, res, next) {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(404).json({ success: false, message: 'Product not found' });
        }
        const product = await Product.findOne({ _id: id, status: { $regex: /^active$/i } })
            .populate('categoryId', 'label name customizable customizeTypes')
            .populate({ path: 'toppings', match: { status: { $ne: 'Inactive' } }, select: 'name type image prices' })
            .populate({ path: 'crusts', match: { status: { $ne: 'Inactive' } }, select: 'name type image prices' });
        if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
        const [priced] = await priceMenuForStore([product], req.query);
        if (!priced) return res.status(404).json({ success: false, message: 'Product not found' });
        return res.status(200).json({ success: true, message: 'Product', data: toPublicProduct((await withCustomization([priced]))[0]) });
    } catch (error) {
        next(error);
    }
}

export async function getPublicMenu(req, res, next) {
    try {
        const categories = await CategoryProduct.find({ status: { $ne: 'Inactive' } }).sort({ sort: 1, createdAt: 1 });
        const products = await Product.find({ status: { $regex: /^active$/i } })
            .populate('categoryId', 'label name badge icon sort customizable customizeTypes')
            .populate('toppings')
            .populate('crusts')
            .sort({ createdAt: -1 });

        res.status(200).json({ 
            success: true, 
            data: {
                categories,
                products: await withCustomization(await priceMenuForStore(products, req.query))
            } 
        });
    } catch (error) {
        next(error);
    }
}

export async function getProductById(req, res, next) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(404).json({ success: false, error: 'Invalid Product ID' });
        }
        const product = await Product.findById(req.params.id)
            .populate('categoryId', 'label')
            .populate('toppings')
            .populate('crusts')
            .populate('franchiseIds', 'companyName name franchiseName')
            .populate('storeIds', 'name storeName');
        if (!product) {
            return res.status(404).json({ success: false, error: 'Product not found' });
        }
        res.status(200).json({ success: true, data: product });
    } catch (error) {
        next(error);
    }
}

export async function createProduct(req, res, next) {
    try {
        const product = new Product(req.body);
        await product.save();
        res.status(201).json({ success: true, message: 'Product created successfully', data: product });
    } catch (error) {
        next(error);
    }
}

export async function updateProduct(req, res, next) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(404).json({ success: false, error: 'Invalid Product ID' });
        }
        const updated = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!updated) {
            return res.status(404).json({ success: false, error: 'Product not found' });
        }
        res.status(200).json({ success: true, message: 'Product updated successfully', data: updated });
    } catch (error) {
        next(error);
    }
}

export async function deleteProduct(req, res, next) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(404).json({ success: false, error: 'Invalid Product ID' });
        }
        const deleted = await Product.findByIdAndDelete(req.params.id);
        if (!deleted) {
            return res.status(404).json({ success: false, error: 'Product not found' });
        }
        res.status(200).json({ success: true, message: 'Product deleted successfully' });
    } catch (error) {
        next(error);
    }
}
