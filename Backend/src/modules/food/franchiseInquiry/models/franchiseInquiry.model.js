import mongoose from 'mongoose';

// "Buy a franchise" requests sent from the public website (Contact page). Only the super admin reads and handles them.
export const FRANCHISE_INQUIRY_STATUSES = ['new', 'contacted', 'in_discussion', 'converted', 'rejected'];

const franchiseInquirySchema = new mongoose.Schema(
    {
        reference: { type: String, unique: true, index: true },
        name: { type: String, required: true, trim: true, maxlength: 80 },
        phone: { type: String, required: true, trim: true, maxlength: 20 },
        email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
        city: { type: String, required: true, trim: true, maxlength: 80 },
        state: { type: String, trim: true, default: '', maxlength: 80 },
        investmentRange: { type: String, trim: true, default: '', maxlength: 60 },
        hasSpace: { type: String, enum: ['yes', 'no', 'looking', ''], default: '' },
        experience: { type: String, trim: true, default: '', maxlength: 200 },
        message: { type: String, trim: true, default: '', maxlength: 1500 },
        status: { type: String, enum: FRANCHISE_INQUIRY_STATUSES, default: 'new', index: true },
        adminNotes: { type: String, trim: true, default: '', maxlength: 2000 },
        handledByName: { type: String, default: '' },
        handledAt: { type: Date, default: null },
    },
    { collection: 'food_franchise_inquiries', timestamps: true }
);
franchiseInquirySchema.index({ createdAt: -1 });

export const FranchiseInquiry = mongoose.models.FranchiseInquiry || mongoose.model('FranchiseInquiry', franchiseInquirySchema);
