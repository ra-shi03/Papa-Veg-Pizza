import mongoose from 'mongoose';

// One "Continue with Truecaller" attempt. The browser starts it (we make the nonce), Truecaller's server later posts to
// our callback, and the browser then collects the login by polling with the nonce. Only a phone number that Truecaller's
// own profile server confirmed is ever stored here, and an attempt can be collected once. Deleted after 10 minutes.
const truecallerRequestSchema = new mongoose.Schema({
    nonce: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['pending', 'verified', 'failed', 'used'], default: 'pending' },
    mobile: { type: String, default: '' },
    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    failReason: { type: String, default: '' },
    invokedAt: { type: Date, default: null }, // Truecaller's first call ("flow_invoked"): the sheet opened on the phone
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

export const TruecallerRequest = mongoose.models.TruecallerRequest || mongoose.model('TruecallerRequest', truecallerRequestSchema);
