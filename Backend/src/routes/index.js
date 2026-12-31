import express from 'express';
import authRoutes from '../core/auth/auth.routes.js';
import deliveryRoutes from '../modules/food/delivery/routes/delivery.routes.js';
import uploadRoutes from '../modules/uploads/routes/upload.routes.js';
import storeAdminRoutes from '../modules/food/admin/routes/admin.routes.js';
import userRoutes from '../modules/food/user/routes/user.routes.js';
import orderUserRoutes from '../modules/food/orders/routes/order.routes.user.js';
import paymentRoutes from '../core/payments/payment.routes.js';
import fcmRoutes from '../core/notifications/fcm.routes.js';
import notificationRoutes from '../core/notifications/notification.routes.js';
import { authMiddleware, requireSuperAdmin } from '../core/auth/auth.middleware.js';
import { scopeIfAdmin } from '../modules/food/shared/franchiseScope.js';
import { getStoresDropdown, getStoresList } from '../modules/food/franchise/controllers/store.controller.js';
import * as businessSettingsController from '../modules/food/admin/controllers/businessSettings.controller.js';
import * as productController from '../modules/food/admin/controllers/product.controller.js';
import * as addonController from '../modules/food/admin/controllers/addon.controller.js';
import * as addonTypeController from '../modules/food/admin/controllers/addonType.controller.js';
import * as comboController from '../modules/food/admin/controllers/combo.controller.js';
import * as rewardConfigController from '../modules/food/admin/controllers/rewardConfig.controller.js';
import * as categoryProductController from '../modules/food/admin/controllers/categoryProduct.controller.js';
import * as adminController from '../modules/food/admin/controllers/admin.controller.js';
import { requireRoles } from '../core/roles/role.middleware.js';
import { sanitizeQuery } from '../middleware/sanitizeQuery.js';
import { publicOrderLookupLimiters } from '../middleware/rateLimit.js';
import { getQueuesController } from '../controllers/admin.controller.js';
import webhookRoutes from '../core/payments/routes/webhook.routes.js';
import searchRoutes from '../modules/food/search/routes/search.routes.js';
import franchiseStoreRoutes from '../modules/food/franchise/routes/store.routes.js';
import franchiseStoreManagerRoutes from '../modules/food/franchise/routes/storeManager.routes.js';
import franchiseStoreApprovalRoutes from '../modules/food/franchise/routes/storeApproval.routes.js';
import franchiseStaffApprovalRoutes from '../modules/food/franchise/routes/staffApproval.routes.js';
import kitchenStaffRoutes from '../modules/food/store/routes/kitchenStaff.routes.js';
import storeBulkOrdersRoutes from '../modules/food/store/routes/storeBulkOrders.routes.js';
import franchiseBulkOrdersRoutes from '../modules/food/franchise/routes/franchiseBulkOrders.routes.js';
import { optionalCustomer } from '../core/auth/optionalCustomer.js';
import { bulkOrderLimiters, franchiseInquiryLimiters } from '../middleware/rateLimit.js';
import { createFranchiseInquiry, listFranchiseInquiries, updateFranchiseInquiry, deleteFranchiseInquiry } from '../modules/food/franchiseInquiry/controllers/franchiseInquiry.controller.js';
import storeRewardsRoutes from '../modules/food/store/routes/storeRewards.routes.js';
import franchiseRefundsRoutes from '../modules/food/franchise/routes/franchiseRefunds.routes.js';
import franchiseOverviewRoutes from '../modules/food/franchise/routes/franchiseOverview.routes.js';
import { riderPayoutsRouter, storePayoutsRouter, mySalaryRouter, franchisePayoutsRouter, platformPayoutsRouter } from '../modules/food/payouts/routes/payout.routes.js';
import { platformRevenueRouter, franchiseRevenueRouter, gstReportRouter } from '../modules/food/revenue/routes/revenue.routes.js';
import { riderGigsRouter, adminGigsRouter } from '../modules/food/gigs/routes/gig.routes.js';
import { riderCashFlowRouter, storeCashFlowRouter, franchiseCashFlowRouter, platformCashFlowRouter } from '../modules/food/cashflow/routes/cashFlow.routes.js';
import { storePosRouter, posCallbackRouter } from '../modules/food/pos/routes/pos.routes.js';
import storeOrderRoutes from '../modules/food/store/routes/storeOrders.routes.js';
import storeOpenStatusRoutes from '../modules/food/store/routes/storeOpenStatus.routes.js';
import menuStockRoutes from '../modules/food/store/routes/menuStock.routes.js';
import kitchenTaskRoutes from '../modules/food/store/routes/kitchenTasks.routes.js';
import kitchenOpsRoutes from '../modules/food/store/routes/kitchenOps.routes.js';
import inventoryRoutes from '../modules/food/store/routes/inventory.routes.js';
import { customersRouter as storeCustomersRoutes, complaintsRouter as storeComplaintsRoutes, riderTicketsRouter as storeRiderTicketsRoutes, reviewsRouter as storeReviewsRoutes, dashboardComplaintsRouter } from '../modules/food/store/routes/storeCrm.routes.js';
import { storeDashboardRouter, adminDashboardRouter } from '../modules/food/dashboard/routes/dashboard.routes.js';
import { storeAttendanceRouter } from '../modules/food/store/routes/attendance.routes.js';
import { storeProfileRouter } from '../modules/food/store/routes/storeProfile.routes.js';
import { getPublicStore, getPublicOffers, getDeliverySlots, getStoreStatus } from '../modules/food/store/controllers/storePublic.controller.js';
import { storeDeliveryRouter, zonesRouter } from '../modules/food/store/routes/storeDelivery.routes.js';
import { storePerformanceRouter, operatingHoursRouter, storeExtrasRouter, storePricingRouter, storeDetailsRouter } from '../modules/food/franchise/routes/storeOps.routes.js';
import { listFranchiseOrders, franchiseOrderInvoice } from '../modules/food/store/controllers/storeOrders.controller.js';
import { resolveStoreForLocation, resolveTrainStore } from '../modules/food/orders/services/order-store.service.js';
import { ValidationError } from '../core/auth/errors.js';
import { trackOrderPublicController, getOrderHistoryPublicController, getOrderMethodsController, getFeeConfigController } from '../modules/food/orders/controllers/order.controller.js';
import {
  submitInquiryPublic,
  getConfigPublic,
  listInquiriesAdmin,
  updateInquiryStatusAdmin,
  deleteInquiryAdmin,
  updateConfigAdmin
} from '../modules/food/orders/controllers/bulkOrder.controller.js';
import settingsRoutes from '../modules/food/settings/routes/settings.routes.js';
import dynamicHomeRoutes from '../modules/food/settings/routes/dynamicHome.routes.js';
import * as appConfigController from '../modules/food/settings/controllers/appConfig.controller.js';
import { getPublicPageController } from '../modules/food/admin/controllers/pageContent.controller.js';
import { getPublicEnv } from '../modules/food/admin/services/envSettings.service.js';

const router = express.Router();

// Catalogue and staff lists put query values into Mongo filters: no operators, one plain value per key.
// Mounted first so it runs before every router below that serves these paths.
router.use([
    '/v1/food/admin/menu', '/v1/food/admin/products', '/v1/food/products', '/v1/food/admin/category-products',
    '/v1/food/admin/categories', '/v1/food/categories', '/v1/food/admin/addons', '/v1/food/admin/combos',
    '/v1/food/combos', '/v1/food/store/staff',
], sanitizeQuery);

// Store pickers sit before the /v1/stores router: its /:id route would swallow them
router.get('/v1/stores/dropdown', authMiddleware, requireRoles('ADMIN'), scopeIfAdmin, getStoresDropdown);
router.get('/v1/stores/list', authMiddleware, requireRoles('ADMIN', 'STORE_MANAGER'), scopeIfAdmin, getStoresList);
// Store hours / status / performance: also readable by a store manager, so they sit before the admin-only /v1/stores router
router.use('/v1/stores', storeExtrasRouter);
router.use('/v1/stores', franchiseStoreRoutes);
router.use('/v1/store-managers', franchiseStoreManagerRoutes);
router.use('/v1/store-approvals', franchiseStoreApprovalRoutes);
router.use('/v1/staff-approvals', franchiseStaffApprovalRoutes);
router.use('/v1/food/store/staff', kitchenStaffRoutes);
router.use('/v1/food/store/orders', storeOrderRoutes);
router.use('/v1/food/store/open-status', storeOpenStatusRoutes);
router.use('/v1/food/store/menu-stock', menuStockRoutes);
router.use('/v1/food/store/kitchen', kitchenOpsRoutes);
router.use('/v1/food/store/inventory', inventoryRoutes);
router.use('/v1/food/store/customers', storeCustomersRoutes);
router.use('/v1/food/store/rewards', storeRewardsRoutes);
router.use('/v1/food/store/bulk-orders', storeBulkOrdersRoutes);
router.use('/v1/food/franchise/bulk-orders', franchiseBulkOrdersRoutes);
router.use('/v1/food/franchise/refunds', franchiseRefundsRoutes);
router.use('/v1/food/franchise/overview', franchiseOverviewRoutes);
// Payouts: super admin -> franchise -> riders / store managers / kitchen staff (modules/food/payouts). my-salary is
// retired (410): kitchen staff have no login; the store manager asks the franchise admin for their salary.
router.use('/v1/food/store/payouts', storePayoutsRouter);
router.use('/v1/food/store/my-salary', mySalaryRouter);
// Pet Pooja, one setup per store (modules/food/pos): the store manager's settings, and Pet Pooja's status callbacks
router.use('/v1/food/store/pos', storePosRouter);
router.use('/v1/pos', posCallbackRouter);
router.use('/v1/food/franchise/payouts', franchisePayoutsRouter);
router.use('/v1/food/admin/payouts', platformPayoutsRouter);
// Revenue: the super admin's share and the franchise's revenue after commission (modules/food/revenue)
router.use('/v1/food/admin/revenue', platformRevenueRouter);
router.use('/v1/food/admin/gst-report', gstReportRouter);
router.use('/v1/food/franchise/revenue', franchiseRevenueRouter);
router.use('/v1/food/delivery/payouts', riderPayoutsRouter);
// Cash flow: riders keep their pay out of the cash and pay the super admin the rest (modules/food/cashflow)
router.use('/v1/food/delivery/cash-flow', riderCashFlowRouter);
router.use('/v1/food/store/cash-flow', storeCashFlowRouter);
router.use('/v1/food/franchise/cash-flow', franchiseCashFlowRouter);
router.use('/v1/food/admin/cash-flow', platformCashFlowRouter);
// Gig booking: riders book date + time slots; penalties for not being available (modules/food/gigs, docs/gig-booking.md)
router.use('/v1/food/delivery/gigs', riderGigsRouter);
router.use('/v1/food/admin/gigs', adminGigsRouter);
router.use('/v1/food/store/complaints', storeComplaintsRoutes);
router.use('/v1/food/store/rider-tickets', storeRiderTicketsRoutes);
router.use('/v1/food/store/reviews', storeReviewsRoutes);
router.use('/v1/complaints', dashboardComplaintsRouter);
router.use('/v1/store/dashboard', storeDashboardRouter);
// Shifts and attendance (guards per route) must come before the delivery router, whose router-wide guard would turn the franchise admin away
router.use('/v1/store', storeAttendanceRouter);
router.use('/v1/store', storeDeliveryRouter);
router.use('/v1/profile', storeProfileRouter);
router.use('/v1/food/zones', zonesRouter);
router.use('/v1/admin/dashboard', adminDashboardRouter);
router.use('/v1/store-performance', storePerformanceRouter);
router.use('/v1/operating-hours', operatingHoursRouter);
// /v1/store-pricing, /v1/bulk-price-update, /v1/copy-pricing, /v1/price-history; /v1/orders|inventory|reviews|users?storeId=
router.use('/v1', storePricingRouter);
router.use('/v1', storeDetailsRouter);
router.use('/v1/tasks', kitchenTaskRoutes);
router.get('/v1/food/franchise/orders', authMiddleware, requireRoles('ADMIN'), listFranchiseOrders);
router.get('/v1/food/franchise/orders/:orderId/invoice', authMiddleware, requireRoles('ADMIN'), franchiseOrderInvoice);

// Public: which store serves a delivery location (nearest approved store, zone-aware)
router.get('/v1/food/stores/resolve', async (req, res, next) => {
    try {
        const lat = parseFloat(req.query.lat);
        const lng = parseFloat(req.query.lng);
        // ?at=<ISO> for a scheduled order: a store that can deliver then, even if it is closed now
        const at = req.query.at ? new Date(String(req.query.at)) : null;
        if (at && Number.isNaN(at.getTime())) throw new ValidationError('Invalid delivery time');
        const { store, distanceKm } = req.query.train === '1'
            ? { ...(await resolveTrainStore(req.query.stationCode, { at })), distanceKm: null }
            : await resolveStoreForLocation(lat, lng, { at });
        res.json({
            success: true,
            data: {
                storeId: String(store._id),
                franchiseId: String(store.franchiseId),
                storeName: store.storeName,
                phone: store.phone,
                zoneId: store.zoneId ? String(store.zoneId) : null,
                distanceKm
            }
        });
    } catch (err) {
        next(err);
    }
});

// Public, read-only: a store's public details and the coupons a customer can use (customer app)
router.get('/v1/food/stores/slots', getDeliverySlots);
router.get('/v1/food/stores/status', getStoreStatus);
router.get('/v1/food/stores/:id', getPublicStore);
router.get('/v1/food/offers/public', getPublicOffers);

router.get('/v1/health', (req, res) => {
    res.status(200).json({ status: 'UP', message: 'Server is healthy' });
});

// What the apps read at start: the Firebase web app settings saved in Developer > Env Managements (public by design;
// no secret is ever included). The apps used to carry these in their own .env.
const publicEnv = (req, res) => res.status(200).json({ success: true, message: 'Public settings', data: getPublicEnv() });
router.get('/v1/food/public/env', publicEnv);
router.get('/v1/env/public', publicEnv);

// Public landing settings route for User App (BottomNavigation, Under250, etc.)
router.get(['/v1/food/landing/settings/public', '/v1/landing/settings/public'], (req, res) => {
    return res.status(200).json({
        success: true,
        message: 'Landing settings fetched successfully',
        data: {
            under250PriceLimit: 250,
            appName: 'Papa Veg Pizza',
            currency: '₹',
            currencySymbol: '₹'
        }
    });
});

// Food-prefixed auth routes
router.use('/v1/food/auth', authRoutes);

// Backward-compatible auth routes
router.use('/v1/auth', authRoutes);
router.use('/auth', authRoutes);

router.use('/v1/food/delivery', deliveryRoutes);
router.use('/v1/food/search', searchRoutes);
router.use('/v1/uploads', uploadRoutes);

// Mark business-settings/public as truly public
router.get('/v1/food/admin/business-settings/public', businessSettingsController.getPublicBusinessSettings);
// Public: the stations a customer can choose for train delivery (name and code only)
router.get('/v1/food/train/stations', businessSettingsController.getPublicTrainStations);

// Public menu route
router.get('/v1/food/admin/menu/public', productController.getPublicMenu);

// Public products routes (the full admin lists, with Draft / Archived items, are in the admin router below)
router.get('/v1/food/admin/products/public', productController.getPublicProducts);
router.get('/v1/food/products/public', productController.getPublicProducts);
// One product for the customer's product page (display fields only, store-priced like the menu)
router.get('/v1/food/products/public/:id', productController.getPublicProductById);

// Public combos (Meal for 1 / 2 / 4) route
router.get(['/v1/food/combos/public', '/v1/food/admin/combos/public'], comboController.getPublicCombos);

// Public addons route
router.get('/v1/food/admin/addons/public', addonController.getAddons);
// Public addon types (customer menu search): active ones, display fields only
router.get(['/v1/food/addon-types/public', '/v1/food/admin/addon-types/public'], addonTypeController.getPublicAddonTypes);

// Public rewards config route
router.get('/v1/food/admin/rewards/public', rewardConfigController.getPublicRewardConfig);

// Public FAQs route
import * as faqController from '../modules/food/settings/controllers/faq.controller.js';
router.get('/v1/food/faqs/public', faqController.getPublicFaqs);

// Public category-products routes
router.get('/v1/food/admin/category-products/public', categoryProductController.getCategoryProducts);

// Public categories routes (No Auth Required - serves categories from CategoryProduct)
router.get('/v1/food/admin/categories/public', categoryProductController.getCategoryProducts);
router.get('/v1/food/categories/public', categoryProductController.getCategoryProducts);
router.get('/v1/food/categories', categoryProductController.getCategoryProducts);

// Public Order Tracking route (No Auth Required)
router.post(['/v1/food/orders/track', '/v1/orders/track', '/v1/food/orders/track-public'], publicOrderLookupLimiters, trackOrderPublicController);
router.get(['/v1/food/orders/track', '/v1/orders/track', '/v1/food/orders/track-public'], publicOrderLookupLimiters, trackOrderPublicController);

// Public Order History route (No Auth Required)
router.post(['/v1/food/orders/history', '/v1/orders/history', '/v1/food/orders/history-lookup', '/v1/orders/history-lookup'], publicOrderLookupLimiters, getOrderHistoryPublicController);
router.get(['/v1/food/orders/history', '/v1/orders/history', '/v1/food/orders/history-lookup', '/v1/orders/history-lookup'], publicOrderLookupLimiters, getOrderHistoryPublicController);

// Public fee configuration (handling, GST, platform fee... set by the super admin)
router.get(['/v1/food/fee-config', '/v1/fee-config'], getFeeConfigController);

// Public Order Methods route (No Auth Required)
router.get(['/v1/food/orders/methods', '/v1/orders/methods', '/v1/food/order-methods', '/v1/order-methods'], getOrderMethodsController);

// Public Bulk Order routes (No Auth Required)
router.post(['/v1/food/bulk-order/inquiry', '/v1/bulk-order/inquiry'], optionalCustomer, ...bulkOrderLimiters, submitInquiryPublic);
router.get(['/v1/food/bulk-order/config', '/v1/bulk-order/config'], getConfigPublic);

// "Buy a franchise" requests from the public website: anyone can send one, only the super admin reads and handles them
router.post(['/v1/food/franchise-inquiry', '/v1/franchise-inquiry'], ...franchiseInquiryLimiters, createFranchiseInquiry);
router.get('/v1/food/admin/franchise-inquiries', authMiddleware, requireSuperAdmin, listFranchiseInquiries);
router.patch('/v1/food/admin/franchise-inquiries/:id', authMiddleware, requireSuperAdmin, updateFranchiseInquiry);
router.delete('/v1/food/admin/franchise-inquiries/:id', authMiddleware, requireSuperAdmin, deleteFranchiseInquiry);

// Admin Bulk Order routes (platform-wide: super admin only; requireRoles('ADMIN') would also let franchise admins in)
router.get(['/v1/food/admin/bulk-orders', '/v1/admin/bulk-orders'], authMiddleware, requireSuperAdmin, listInquiriesAdmin);
router.patch(['/v1/food/admin/bulk-orders/:id/status', '/v1/admin/bulk-orders/:id/status'], authMiddleware, requireSuperAdmin, updateInquiryStatusAdmin);
router.delete(['/v1/food/admin/bulk-orders/:id', '/v1/admin/bulk-orders/:id'], authMiddleware, requireSuperAdmin, deleteInquiryAdmin);
router.get(['/v1/food/admin/bulk-orders/config', '/v1/admin/bulk-orders/config'], authMiddleware, requireSuperAdmin, getConfigPublic);
router.put(['/v1/food/admin/bulk-orders/config', '/v1/admin/bulk-orders/config'], authMiddleware, requireSuperAdmin, updateConfigAdmin);

router.use('/v1/food/admin', authMiddleware, requireRoles('ADMIN'), storeAdminRoutes);
router.use('/v1/food/user', authMiddleware, requireRoles('USER'), userRoutes);
router.use('/v1/food/notifications', authMiddleware, requireRoles('USER', 'STORE', 'STORE_MANAGER', 'DELIVERY_PARTNER'), notificationRoutes);
router.use('/v1/food/orders', authMiddleware, requireRoles('USER'), orderUserRoutes);
router.use('/v1/food/payments', authMiddleware, paymentRoutes);
router.use('/v1/payments/webhook', webhookRoutes);

router.use('/v1/fcm-tokens', fcmRoutes);
router.use('/fcm-tokens', fcmRoutes);

router.get('/v1/admin/queues', authMiddleware, requireSuperAdmin, getQueuesController);

// App Configuration public & admin aliases
router.get(['/v1/food/app-config/public', '/v1/app-config/public'], appConfigController.getAppConfigPublic);
router.get(['/v1/food/admin/app-config', '/v1/admin/app-config'], authMiddleware, requireSuperAdmin, appConfigController.getAppConfigAdmin);
router.put(['/v1/food/admin/app-config', '/v1/admin/app-config'], authMiddleware, requireSuperAdmin, appConfigController.updateAppConfigAdmin);
router.get(['/v1/food/admin/app-config/system', '/v1/admin/app-config/system'], authMiddleware, requireSuperAdmin, appConfigController.getSystemInfoAdmin);

// Public CMS Pages (About, Terms, Privacy, Refund, Shipping, Cancellation)
router.get(['/v1/food/pages/:key', '/v1/pages/:key', '/food/pages/:key', '/pages/:key'], getPublicPageController);

router.use('/v1/settings', settingsRoutes);
router.use('/v1/dynamic-home', dynamicHomeRoutes);

export default router;
