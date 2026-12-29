import express from 'express';
import { authMiddleware } from '../../../../core/auth/auth.middleware.js';
import { requireRoles } from '../../../../core/roles/role.middleware.js';
import { requireOnDuty } from '../../../../middleware/requireOnDuty.js';
import * as c from '../controllers/menuStock.controller.js';

// /v1/food/store/menu-stock : what is out of stock at the store manager's own store (the store comes from the token).
const router = express.Router();
router.use(authMiddleware, requireRoles('STORE_MANAGER'), requireOnDuty);   // attendance first, then work

router.get('/', c.list);
router.patch('/:productId', c.update);

export default router;
