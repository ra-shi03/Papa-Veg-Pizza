import { z } from 'zod';
import { ValidationError } from '../../../../core/auth/errors.js';

export const INGREDIENTS = ['basil', 'tomato', 'capsicum', 'olive', 'onion', 'pepper', 'paneer', 'corn'];
const text = (max, def = '') => z.string().trim().max(max).optional().default(def);
const bool = (def = true) => z.boolean().optional().default(def);
const image = z.string().trim().max(1000).refine((v) => v === '' || /^https:\/\/\S+$/i.test(v), 'Image must be an https URL (upload it first)').optional().default('');
const link = z.string().trim().max(300).refine((v) => v === '' || /^#[A-Za-z][\w-]*$/.test(v) || /^\/(?!\/)[A-Za-z0-9/_\-?=&%.#]*$/.test(v) || /^https:\/\/\S+$/i.test(v), 'Link must be an app path like /welcome, a #section or an https URL').optional().default('');
const url = z.string().trim().max(300).refine((v) => v === '' || /^https:\/\/\S+$/i.test(v), 'Must be an https URL').optional().default('');

export const DEFAULT_LANDING = {
    seo: { title: 'Papa Veg Pizza | 100% Vegetarian Pizza, Fresh and Hot', description: 'Handcrafted 100% vegetarian pizzas, meal combos and sides, delivered hot to your door. Order online from Papa Veg Pizza.', ogImage: '' },
    nav: { logo: '', ctaText: 'Order Now', appCtaText: 'Download App' },
    hero: {
        badge: '100% Vegetarian',
        titleBefore: 'Fresh. Hot.',
        titleHighlight: 'Pure veg',
        titleAfter: 'pizza joy',
        subtitle: 'Hand-stretched dough, rich sauces and generous toppings. Pick a pizza or a meal combo and we bring it to your door.',
        primaryCtaText: 'Order Now',
        primaryCtaLink: '/welcome',
        secondaryCtaText: 'See the menu',
        secondaryCtaLink: '#menu',
        image: '',
        stickerText: '100% veg',
        showIngredients: true,
        ingredients: ['basil', 'tomato', 'capsicum', 'olive', 'onion', 'pepper', 'paneer', 'corn'],
    },
    marquee: { enabled: true, items: ['100% Vegetarian', 'Fresh dough', 'Hot to your door', 'Meal combos', 'Cheesy rewards'] },
    stats: { enabled: true },
    showcase: { enabled: true, title: 'Hot from the oven', limit: 5 },
    categories: { enabled: true, title: 'Pick your craving', subtitle: 'Everything on our menu, grouped the way you order it.' },
    menu: { enabled: true, title: 'Fresh from the menu', subtitle: 'Pulled live from our menu, so what you see is what you can order.', limit: 8, ctaText: 'See full menu', ctaLink: '/welcome' },
    combos: { enabled: true, title: 'Meal combos', subtitle: 'More pizza, more sides, better value.', limit: 6 },
    features: {
        enabled: true,
        title: 'Why people love Papa Veg Pizza',
        subtitle: 'Small details that make every box better.',
        items: [
            { icon: 'Leaf', title: '100% vegetarian', description: 'Every item on our menu is vegetarian, always.' },
            { icon: 'Flame', title: 'Baked fresh to order', description: 'Your pizza goes into the oven after you order, not before.' },
            { icon: 'Bike', title: 'Delivered by our riders', description: 'Track your order live from the oven to your door.' },
            { icon: 'Gift', title: 'Cheesy Rewards', description: 'Earn points on every order and redeem them for free pizza.' },
        ],
    },
    steps: {
        enabled: true,
        title: 'How it works',
        subtitle: 'From craving to doorstep in three steps.',
        items: [
            { title: 'Choose', description: 'Browse pizzas, combos and sides from the menu.' },
            { title: 'Order', description: 'Pay online or on delivery. Your nearest store takes it from there.' },
            { title: 'Enjoy', description: 'Track your rider and dig in while it is hot.' },
        ],
    },
    story: { enabled: true, title: 'Made for sharing and gathering.', tag: 'Made to delight', video: '', body: 'From lazy Sunday dinners to birthday parties, our 100% vegetarian pizzas are made to be shared. Fresh dough, generous toppings and cheese that stretches.', image: '', points: ['A 100% vegetarian kitchen', 'Baked fresh after you order', 'Delivered hot by our riders'] },
    testimonials: { enabled: true, title: 'What our customers say', items: [] },
    app: { enabled: true, title: 'Order faster in our app', subtitle: 'Track your rider live, collect Cheesy Rewards and reorder in two taps.', androidUrl: '', iosUrl: '', image: '' },
    faq: { enabled: true, title: 'Questions, answered', limit: 6 },
    cta: { enabled: true, title: 'Hungry yet?', subtitle: 'Your next favourite pizza is a few taps away.', buttonText: 'Order Now', buttonLink: '/welcome' },
    contact: {
        title: 'We would love to hear from you',
        subtitle: 'Questions about an order, feedback, or a franchise enquiry: reach us here.',
        franchiseEnabled: true,
        franchiseTitle: 'Own a Papa Veg Pizza franchise',
        franchiseText: 'Join a 100% vegetarian pizza brand with a proven menu, an ordering app, riders and a store team. Tell us about yourself and our franchise team will get in touch.',
        franchisePoints: ['Real orders from our own customer app', 'Menu, pricing and kitchen flow set up for you', 'Support from the head office team'],
    },
    footer: { tagline: 'Fresh, hot, 100% vegetarian pizza.', instagram: '', facebook: '', youtube: '', x: '', whatsapp: '' },
};

const section = (shape) => z.object({ enabled: bool(), ...shape });

const schema = z.object({
    seo: z.object({ title: text(90, DEFAULT_LANDING.seo.title), description: text(200, DEFAULT_LANDING.seo.description), ogImage: image }).default({}),
    nav: z.object({ logo: image, ctaText: text(24, DEFAULT_LANDING.nav.ctaText), appCtaText: text(24, DEFAULT_LANDING.nav.appCtaText) }).default({}),
    hero: z.object({
        badge: text(40, DEFAULT_LANDING.hero.badge), titleBefore: text(60), titleHighlight: text(40), titleAfter: text(60),
        subtitle: text(260), primaryCtaText: text(28), primaryCtaLink: link, secondaryCtaText: text(28), secondaryCtaLink: link,
        image, stickerText: text(16, '100% veg'), showIngredients: bool(),
        ingredients: z.array(z.enum(INGREDIENTS)).max(8).optional().default([...INGREDIENTS]),
    }).default({}),
    marquee: section({ items: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]) }).default({}),
    stats: z.object({ enabled: bool() }).default({}),
    showcase: section({ title: text(70), limit: z.number().int().min(3).max(8).optional().default(5) }).default({}),
    categories: section({ title: text(70), subtitle: text(160) }).default({}),
    menu: section({ title: text(70), subtitle: text(160), limit: z.number().int().min(2).max(16).optional().default(8), ctaText: text(28), ctaLink: link }).default({}),
    combos: section({ title: text(70), subtitle: text(160), limit: z.number().int().min(2).max(12).optional().default(6) }).default({}),
    features: section({
        title: text(70), subtitle: text(160),
        items: z.array(z.object({ icon: text(24, 'Star'), title: text(50), description: text(160) })).max(8).optional().default([]),
    }).default({}),
    steps: section({
        title: text(70), subtitle: text(160),
        items: z.array(z.object({ title: text(40), description: text(140) })).max(6).optional().default([]),
    }).default({}),
    story: section({ title: text(70), body: text(1200), image, video: image, tag: text(30, 'Made to delight'), points: z.array(z.string().trim().min(1).max(80)).max(6).optional().default([]) }).default({}),
    testimonials: section({
        title: text(70),
        items: z.array(z.object({ name: text(60), role: text(60), text: text(300), rating: z.number().int().min(1).max(5).optional().default(5), avatar: image })).max(9).optional().default([]),
    }).default({}),
    app: section({ title: text(70), subtitle: text(160), androidUrl: url, iosUrl: url, image }).default({}),
    faq: section({ title: text(70), limit: z.number().int().min(2).max(12).optional().default(6) }).default({}),
    cta: section({ title: text(70), subtitle: text(160), buttonText: text(28), buttonLink: link }).default({}),
    contact: z.object({
        title: text(70), subtitle: text(200), franchiseEnabled: bool(), franchiseTitle: text(70), franchiseText: text(400),
        franchisePoints: z.array(z.string().trim().min(1).max(90)).max(6).optional().default([]),
    }).default({}),
    footer: z.object({ tagline: text(120), instagram: url, facebook: url, youtube: url, x: url, whatsapp: text(20) }).default({}),
});

/** Validates what the super admin sends. Unknown keys are dropped; a bad value names itself in the error. */
export function validateLandingContent(body) {
    const result = schema.safeParse(body || {});
    if (!result.success) {
        const issue = result.error.errors?.[0];
        throw new ValidationError(`${(issue?.path || []).join(' > ') || 'Landing page'}: ${issue?.message || 'Validation failed'}`);
    }
    return result.data;
}

/** Saved content over the defaults, section by section, so a new section shows up with its default text. */
export function withDefaults(saved) {
    const out = {};
    for (const key of Object.keys(DEFAULT_LANDING)) {
        const base = DEFAULT_LANDING[key];
        const mine = saved && typeof saved[key] === 'object' && saved[key] !== null ? saved[key] : {};
        out[key] = { ...base, ...mine };
    }
    return out;
}
