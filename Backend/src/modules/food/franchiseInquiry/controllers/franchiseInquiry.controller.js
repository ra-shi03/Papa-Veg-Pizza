import { FranchiseInquiry } from '../models/franchiseInquiry.model.js';
import { validateFranchiseInquiry, validateFranchiseInquiryUpdate } from '../validators/franchiseInquiry.validator.js';
import { sendResponse } from '../../../../utils/response.js';

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const newReference = () => `FR-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

/** Public: a visitor asks to buy a franchise. */
export async function createFranchiseInquiry(req, res, next) {
    try {
        const data = validateFranchiseInquiry(req.body);
        const doc = await FranchiseInquiry.create({ ...data, reference: newReference() });
        return sendResponse(res, 201, 'Thank you. Our franchise team will contact you soon.', { reference: doc.reference });
    } catch (err) {
        next(err);
    }
}

/** Super admin: list with a status filter, search and paging, plus a count per status. */
export async function listFranchiseInquiries(req, res, next) {
    try {
        const { status, search } = req.query;
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
        const filter = {};
        if (typeof status === 'string' && status && status !== 'all') filter.status = status;
        if (typeof search === 'string' && search.trim()) {
            const rx = new RegExp(escapeRegex(search.trim().slice(0, 60)), 'i');
            filter.$or = [{ name: rx }, { phone: rx }, { email: rx }, { city: rx }, { state: rx }, { reference: rx }];
        }
        const [items, total, counts] = await Promise.all([
            FranchiseInquiry.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
            FranchiseInquiry.countDocuments(filter),
            FranchiseInquiry.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
        ]);
        const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.n]));
        return sendResponse(res, 200, 'Franchise requests fetched', { items, total, page, pages: Math.ceil(total / limit) || 1, byStatus });
    } catch (err) {
        next(err);
    }
}

export async function updateFranchiseInquiry(req, res, next) {
    try {
        const patch = validateFranchiseInquiryUpdate(req.body);
        const set = { ...patch, handledAt: new Date(), handledByName: req.user?.name || req.user?.email || 'Super admin' };
        const doc = await FranchiseInquiry.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }).lean().catch(() => null);
        if (!doc) return res.status(404).json({ success: false, message: 'Request not found' });
        return sendResponse(res, 200, 'Request updated', doc);
    } catch (err) {
        next(err);
    }
}

export async function deleteFranchiseInquiry(req, res, next) {
    try {
        const doc = await FranchiseInquiry.findByIdAndDelete(req.params.id).lean().catch(() => null);
        if (!doc) return res.status(404).json({ success: false, message: 'Request not found' });
        return sendResponse(res, 200, 'Request deleted', { id: req.params.id });
    } catch (err) {
        next(err);
    }
}
