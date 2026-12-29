import { FoodCoupon } from '../models/foodCoupon.model.js';
import { couponToOffer, couponStoreFromQuery, liveCouponsForStore, publicCouponView } from '../services/couponOffer.service.js';
import { couponAnalytics, couponUsages, withoutUsage, withUsage } from '../services/couponUsage.service.js';

export const getAllCoupons = async (req, res) => {
    try {
        const coupons = await FoodCoupon.find().sort({ createdAt: -1 }).lean();   // as stored: a schema default must not invent an audience
        res.status(200).json({ success: true, data: await withUsage(coupons) });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /settings/coupons/public[?storeId= | ?lat=&lng=] : the same live list as /food/offers/public (one rule for
// every customer screen), in the offer shape the home page and Coupons screen read.
export const getActivePublicCoupons = async (req, res) => {
    try {
        const storeId = await couponStoreFromQuery(req.query);
        const data = (await liveCouponsForStore(storeId)).map(publicCouponView);
        res.set('Cache-Control', 'no-store');
        res.status(200).json({ success: true, data });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const getCouponById = async (req, res) => {
    try {
        const coupon = await FoodCoupon.findById(req.params.id).lean();
        if (!coupon) return res.status(404).json({ success: false, message: 'Coupon not found' });
        res.status(200).json({ success: true, data: (await withUsage([coupon]))[0] });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

export const createCoupon = async (req, res) => {
    try {
        const coupon = await FoodCoupon.create(withoutUsage(req.body));
        res.status(201).json({ success: true, data: coupon });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ success: false, message: 'Coupon code already exists' });
        }
        res.status(400).json({ success: false, message: error.message });
    }
};

export const updateCoupon = async (req, res) => {
    try {
        const coupon = await FoodCoupon.findByIdAndUpdate(req.params.id, withoutUsage(req.body), { new: true, runValidators: true });
        if (!coupon) return res.status(404).json({ success: false, message: 'Coupon not found' });
        res.status(200).json({ success: true, data: coupon });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ success: false, message: 'Coupon code already exists' });
        }
        res.status(400).json({ success: false, message: error.message });
    }
};

export const deleteCoupon = async (req, res) => {
    try {
        const coupon = await FoodCoupon.findByIdAndDelete(req.params.id);
        if (!coupon) return res.status(404).json({ success: false, message: 'Coupon not found' });
        res.status(200).json({ success: true, message: 'Coupon deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /settings/coupons/analytics[?days=7|30|90]
export const getCouponAnalytics = async (req, res, next) => {
    try {
        res.status(200).json({ success: true, data: await couponAnalytics({ days: req.query.days }) });
    } catch (error) {
        next(error);
    }
};

// GET /settings/coupons/:id/usages?page=&limit=
export const getCouponUsages = async (req, res, next) => {
    try {
        const data = await couponUsages(req.params.id, req.query);
        if (!data) return res.status(404).json({ success: false, message: 'Coupon not found' });
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};
