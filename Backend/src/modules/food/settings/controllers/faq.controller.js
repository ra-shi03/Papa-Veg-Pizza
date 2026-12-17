import mongoose from 'mongoose';
import { FoodFaq } from '../models/faq.model.js';
import { sendResponse } from '../../../../utils/response.js';
import { ValidationError, NotFoundError } from '../../../../core/auth/errors.js';

// Help Center FAQs: the super admin writes them (Settings > FAQs), the user app's FAQ and Help pages show the active ones.
// Support phone, email and hours are not here: they are Business Setup.

const clean = (value, label, { max, required }) => {
    const text = String(value ?? '').trim();
    if (required && !text) throw new ValidationError(`${label} is required`);
    if (text.length > max) throw new ValidationError(`${label} is too long (max ${max} characters)`);
    if (/[<>]/.test(text)) throw new ValidationError(`${label} cannot contain HTML`);
    return text;
};

/** Only the fields that were sent, checked. `partial` is for updates. */
function readBody(body = {}, partial) {
    const out = {};
    if (!partial || body.title !== undefined) out.title = clean(body.title, 'Question', { max: 200, required: true });
    if (!partial || body.content !== undefined) out.content = clean(body.content, 'Answer', { max: 2000, required: true });
    if (body.category !== undefined || !partial) out.category = clean(body.category || 'General', 'Category', { max: 60, required: true });
    if (body.order !== undefined) {
        const order = Number(body.order);
        if (!Number.isInteger(order) || order < 0 || order > 10000) throw new ValidationError('Order must be a whole number');
        out.order = order;
    }
    if (body.isActive !== undefined) {
        if (typeof body.isActive !== 'boolean') throw new ValidationError('Active must be on or off');
        out.isActive = body.isActive;
    }
    return out;
}

const findOr404 = async (id) => {
    if (!mongoose.isValidObjectId(id)) throw new NotFoundError('FAQ not found');
    const faq = await FoodFaq.findById(id);
    if (!faq) throw new NotFoundError('FAQ not found');
    return faq;
};

export const getPublicFaqs = async (req, res, next) => {
    try {
        const faqs = await FoodFaq.find({ isActive: true }).sort({ category: 1, order: 1, createdAt: -1 }).lean();
        return sendResponse(res, 200, 'FAQs retrieved successfully', faqs);
    } catch (err) { next(err); }
};

export const getAdminFaqs = async (req, res, next) => {
    try {
        const faqs = await FoodFaq.find().sort({ category: 1, order: 1, createdAt: -1 }).lean();
        return sendResponse(res, 200, 'FAQs retrieved successfully', faqs);
    } catch (err) { next(err); }
};

export const createFaq = async (req, res, next) => {
    try {
        const faq = await FoodFaq.create({ isActive: true, ...readBody(req.body, false) });
        return sendResponse(res, 201, 'FAQ created successfully', faq);
    } catch (err) { next(err); }
};

export const updateFaq = async (req, res, next) => {
    try {
        const faq = await findOr404(req.params.id);
        faq.set(readBody(req.body, true));
        await faq.save();
        return sendResponse(res, 200, 'FAQ updated successfully', faq);
    } catch (err) { next(err); }
};

export const deleteFaq = async (req, res, next) => {
    try {
        const faq = await findOr404(req.params.id);
        await faq.deleteOne();
        return sendResponse(res, 200, 'FAQ deleted successfully');
    } catch (err) { next(err); }
};

export const toggleFaqStatus = async (req, res, next) => {
    try {
        const faq = await findOr404(req.params.id);
        faq.isActive = !faq.isActive;
        await faq.save();
        return sendResponse(res, 200, `FAQ ${faq.isActive ? 'activated' : 'deactivated'} successfully`, faq);
    } catch (err) { next(err); }
};
