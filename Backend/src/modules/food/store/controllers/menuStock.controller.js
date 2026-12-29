import { sendResponse } from '../../../../utils/response.js';
import { listMenuStock, setMenuStock } from '../services/menuStock.service.js';
import { validateMenuStock } from '../validators/menuStock.validator.js';

export async function list(req, res, next) {
    try {
        return sendResponse(res, 200, 'Menu stock fetched', await listMenuStock(req.user));
    } catch (err) { next(err); }
}

export async function update(req, res, next) {
    try {
        const item = await setMenuStock(req.user, req.params.productId, validateMenuStock(req.body));
        return sendResponse(res, 200, `${item.name} is ${item.inStock ? 'on the menu again' : 'out of stock'}`, item);
    } catch (err) { next(err); }
}
