import express from 'express';
import { authMiddleware } from '../../../../core/auth/auth.middleware.js';
import { requireRoles } from '../../../../core/roles/role.middleware.js';
import { sendResponse } from '../../../../utils/response.js';
import { platformRevenue, franchiseRevenue } from '../services/revenue.service.js';
import { gstReport, gstReportCsv } from '../services/gstReport.service.js';

// Revenue pages (revenue/services/revenue.service.js): the role is checked here, the scope in the service from the token.
const handle = (fn) => async (req, res, next) => {
  try {
    return sendResponse(res, 200, 'Revenue', await fn(req.user, req.query));
  } catch (err) {
    next(err);
  }
};

/** /v1/food/admin/revenue : super admin's share (GST, platform fee, commission). */
export const platformRevenueRouter = express.Router();
platformRevenueRouter.get('/', authMiddleware, requireRoles('SUPERADMIN'), handle(platformRevenue));

/** /v1/food/franchise/revenue : franchise revenue (order amount, packaging, delivery, cancellation) and the commission cut. */
export const franchiseRevenueRouter = express.Router();
franchiseRevenueRouter.get('/', authMiddleware, requireRoles('FRANCHISE_ADMIN'), handle(franchiseRevenue));

/** /v1/food/admin/gst-report : super admin GST report for filing (?month=YYYY-MM or ?from&to; &format=csv downloads it). */
export const gstReportRouter = express.Router();
gstReportRouter.get('/', authMiddleware, requireRoles('SUPERADMIN'), async (req, res, next) => {
  try {
    const report = await gstReport(req.user, req.query);
    if (String(req.query.format) === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="gst-report-${report.period.label.replace(/[^\w-]+/g, '_')}.csv"`);
      return res.status(200).send(gstReportCsv(report));
    }
    return sendResponse(res, 200, 'GST report', report);
  } catch (err) {
    next(err);
  }
});
