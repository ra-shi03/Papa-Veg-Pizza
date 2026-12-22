import * as svc from '../services/rewardOrders.service.js';
import { scopedStoreIds } from '../../shared/franchiseScope.js';

// Reward orders (franchise admin / super admin). The scope comes from the token: a franchise admin sees its own
// stores; the super admin sees every franchise and may narrow with ?franchiseId= and ?storeId=.
export const listRewardOrders = async (req, res, next) => {
    try {
        const data = await svc.listRewardOrders(req.query || {}, { storeIds: await scopedStoreIds(req) });
        res.status(200).json({ success: true, message: 'Reward orders fetched', data });
    } catch (error) {
        next(error);
    }
};
