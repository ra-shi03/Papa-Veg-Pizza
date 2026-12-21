import mongoose from 'mongoose';

// The public landing page at "/" (papavegpizza.com). One document: the super admin edits the words, pictures, links and
// which sections show. Menu, combos, categories, FAQs, store counts and ratings are never stored here; the page reads
// them live from the app's own data.
const landingPageSchema = new mongoose.Schema(
    {
        content: { type: mongoose.Schema.Types.Mixed, default: {} },
        updatedByName: { type: String, default: '', trim: true },
    },
    { collection: 'food_landing_pages', timestamps: true }
);

export const FoodLandingPage = mongoose.models.FoodLandingPage || mongoose.model('FoodLandingPage', landingPageSchema);
