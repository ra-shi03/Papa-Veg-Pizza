// A real FCM registration token is one long string of letters, digits and - _ : . (about 140-200 characters).
// Placeholder text such as "<device FCM token>" must never be stored: Firebase rejects it on every push.
export const isPlausibleFcmToken = (value) => {
    const token = String(value ?? '').trim();
    return token.length >= 40 && token.length <= 4096 && /^[A-Za-z0-9_\-:.]+$/.test(token);
};

// First and last few characters only, for logs and API responses.
export const maskFcmToken = (value) => {
    const token = String(value ?? '');
    return token.length > 16 ? `${token.slice(0, 8)}...${token.slice(-6)}` : '***';
};
