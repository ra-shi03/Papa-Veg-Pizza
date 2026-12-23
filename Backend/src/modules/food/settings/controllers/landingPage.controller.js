import { FoodLandingPage } from '../models/landingPage.model.js';
import { validateLandingContent, withDefaults } from '../validators/landingPage.validator.js';
import { FoodStore } from '../../store/models/store.model.js';
import { Product } from '../../admin/models/product.model.js';
import { FoodCombo } from '../../admin/models/combo.model.js';
import { FeedbackExperience } from '../../admin/models/feedbackExperience.model.js';
import { sendResponse } from '../../../../utils/response.js';

const TTL_MS = 60 * 1000;
let cache = null; // { at, data }
const resetCache = () => { cache = null; };

/** Real numbers only. A figure that is zero is left out, so the page never shows an empty or invented number. */
async function liveStats() {
    const [stores, cities, products, combos, rating] = await Promise.all([
        FoodStore.countDocuments({ approvalStatus: 'Approved', isActive: { $ne: false } }),
        FoodStore.distinct('city', { approvalStatus: 'Approved', isActive: { $ne: false }, city: { $nin: ['', null] } }),
        Product.countDocuments({ status: 'Active' }),
        FoodCombo.countDocuments({ status: 'active' }),
        FeedbackExperience.aggregate([{ $match: { module: 'user' } }, { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }]),
    ]);
    const r = rating[0];
    return {
        stores,
        cities: cities.length,
        products,
        combos,
        rating: r && r.count >= 5 ? { average: Math.round(r.average * 10) / 10, count: r.count } : null,
    };
}

/** GET /settings/landing-page/public : what the page at "/" shows. */
export const getPublicLandingPage = async (req, res, next) => {
    try {
        if (cache && Date.now() - cache.at < TTL_MS) return sendResponse(res, 200, 'Landing page', cache.data);
        const [doc, live] = await Promise.all([FoodLandingPage.findOne().lean(), liveStats()]);
        const data = { content: withDefaults(doc?.content), live };
        cache = { at: Date.now(), data };
        return sendResponse(res, 200, 'Landing page', data);
    } catch (err) {
        next(err);
    }
};

/** GET /settings/landing-page (super admin): the saved content for the form, defaults filled in. */
export const getLandingPageAdmin = async (req, res, next) => {
    try {
        const doc = await FoodLandingPage.findOne().lean();
        return sendResponse(res, 200, 'Landing page', { content: withDefaults(doc?.content), updatedAt: doc?.updatedAt || null, updatedByName: doc?.updatedByName || '' });
    } catch (err) {
        next(err);
    }
};

/** PUT /settings/landing-page (super admin): saves the content. */
export const saveLandingPage = async (req, res, next) => {
    try {
        const content = validateLandingContent(req.body?.content ?? req.body);
        const doc = await FoodLandingPage.findOneAndUpdate(
            {},
            { $set: { content, updatedByName: String(req.user?.name || req.user?.email || 'super admin').slice(0, 100) } },
            { upsert: true, new: true, setDefaultsOnInsert: true },
        ).lean();
        resetCache();
        return sendResponse(res, 200, 'Landing page saved', { content: withDefaults(doc.content), updatedAt: doc.updatedAt, updatedByName: doc.updatedByName });
    } catch (err) {
        next(err);
    }
};

/** DELETE /settings/landing-page (super admin): back to the built-in text. */
export const resetLandingPage = async (req, res, next) => {
    try {
        await FoodLandingPage.deleteMany({});
        resetCache();
        return sendResponse(res, 200, 'Landing page reset', { content: withDefaults({}) });
    } catch (err) {
        next(err);
    }
};
