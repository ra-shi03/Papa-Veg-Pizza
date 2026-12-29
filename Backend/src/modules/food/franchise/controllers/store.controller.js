import { assertRegistrationOpen } from '../../admin/services/businessSettings.service.js';
const isSuperAdminUser = (user) => ['SUPERADMIN', 'SUPER_ADMIN'].includes(String(user?.role || '').toUpperCase().replace(/-/g, '_'));
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../models/franchise.model.js';
import { StoreManager } from '../models/storeManager.model.js';
import { FoodRegion } from '../../admin/models/region.model.js';
import { FoodZone } from '../../admin/models/zone.model.js';
import mongoose from 'mongoose';
import { franchiseFilter, withFranchiseScope } from '../../shared/franchiseScope.js';
import { assertFranchiseActive } from '../services/franchisePause.service.js';

const formatStoreResponse = (store, fallbackOwnerName = 'Unknown') => {
  if (!store) return store;
  if (!store.regionId) delete store.regionId;
  if (!store.zoneId) delete store.zoneId;
  store.franchiseOwnerName = store.franchiseId?.ownerName || fallbackOwnerName;
  store.franchiseName = store.franchiseId?.name || store.franchiseId?.companyName || 'Unknown';
  store.franchiseEmail = store.franchiseId?.email || '';
  store.franchisePhone = store.franchiseId?.phone || '';
  store.franchiseRegion = store.franchiseId?.regionId || '';
  store.franchiseZone = store.franchiseId?.zoneId || '';
  store.createdBy = store.franchiseOwnerName;
  store.franchiseId = store.franchiseId?._id || store.franchiseId;
  return store;
};

const getFallbackOwner = async (req) => {
  let franchise;
  if (req.user?.franchiseId) {
    franchise = await FoodFranchise.findById(req.user.franchiseId).lean();
  }
  return franchise?.ownerName || 'Unknown';
};

// Fields a caller may change on an existing store. franchiseId, approvalStatus, documents,
// rejection/change-request fields and timestamps are system-managed and never taken from the body.
const UPDATABLE_STORE_FIELDS = [
  'storeName', 'code', 'phone', 'email', 'storeType', 'fulfillmentModes',
  'regionId', 'zoneId', 'territoryId', 'city', 'state', 'pincode', 'latitude', 'longitude'
];

export const createStore = async (req, res) => {
  // Toggle Management: the super admin can pause new store registrations
  try {
    if (!isSuperAdminUser(req.user)) await assertRegistrationOpen('store'); // head office can always add stores
  } catch (error) {
    return res.status(403).json({ success: false, message: error.message });
  }
  try {
    const {
      storeName, storeCode, phone, email, address, status,
      storeType, fulfillmentModes, territoryId, zoneId, regionId
    } = req.body;

    // The owning franchise always comes from the signed-in franchise admin's token.
    const franchiseId = req.user?.franchiseId;
    if (!franchiseId || !mongoose.Types.ObjectId.isValid(franchiseId)) {
      return res.status(403).json({ success: false, message: 'Only a franchise admin can create stores' });
    }

    // Map frontend structure to backend schema
    const newStoreData = {
      franchiseId,
      storeName: storeName,
      code: storeCode,
      phone: phone,
      email: email,
      address: address?.line1 || '',
      city: address?.city || '',
      state: address?.state || '',
      pincode: address?.pincode || '',
      latitude: address?.coordinates ? address.coordinates[1] : null,
      longitude: address?.coordinates ? address.coordinates[0] : null,
      isActive: status === 'Active',
      storeType: storeType || 'DELIVERY_CARRYOUT',
      fulfillmentModes: fulfillmentModes || [],
      territoryId: territoryId || null,
      zoneId: zoneId || null,
      regionId: regionId || null
    };

    const store = new FoodStore(newStoreData);
    await store.save();
    const savedStore = await FoodStore.findById(store._id)
      .populate('regionId zoneId territoryId', 'name')
      .populate('franchiseId', 'ownerName')
      .lean();
    
    const fallbackOwner = await getFallbackOwner(req);
    res.status(201).json({ success: true, data: formatStoreResponse(savedStore, fallbackOwner) });
  } catch (error) {
    // a clear message instead of the raw database error
    if (error?.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      const label = { code: 'store code', phone: 'phone number', email: 'email' }[field] || field || 'value';
      return res.status(409).json({ success: false, message: `A store with this ${label} already exists. Use a different ${label}.` });
    }
    if (error?.name === 'ValidationError') {
      const first = Object.values(error.errors || {})[0];
      return res.status(400).json({ success: false, message: first?.message || error.message });
    }
    res.status(400).json({ success: false, message: error.message });
  }
};

export const getStores = async (req, res) => {
  try {
    const { status, city, search, type } = req.query;
    // Only the caller's franchise (super admin: all, or ?franchiseId=). Pickers (managers, pricing, ...) get approved
    // stores only; the Stores screen asks for ?includeUnapproved=true so a store just created (Draft, then Pending until
    // the super admin approves it) is listed with its approval status instead of vanishing.
    let query = { status: { $ne: 'DELETED' }, ...franchiseFilter(req) };
    if (req.query.includeUnapproved !== 'true') query.approvalStatus = 'Approved';
    
    if (status && status !== 'All') {
      query.isActive = status === 'Active';
    }
    if (type && type !== 'All') query.storeType = type;
    if (city && city !== 'All') query.city = city;
    
    if (search) {
      query.$or = [
        { storeName: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } }
      ];
    }

    let stores = await FoodStore.find(query)
      .populate('regionId zoneId territoryId', 'name')
      .populate('franchiseId', 'ownerName name companyName')
      .sort({ createdAt: -1 })
      .lean();
      
    const storeIds = stores.map(s => s._id);
    const managers = await StoreManager.find({ storeId: { $in: storeIds }, status: { $ne: 'DELETED' } }).lean();
      
    const fallbackOwner = await getFallbackOwner(req);
    stores = stores.map(s => {
      const manager = managers.find(m => m.storeId?.toString() === s._id.toString());
      s.managerName = manager ? manager.name : null;
      return formatStoreResponse(s, fallbackOwner);
    });
    
    res.status(200).json({ 
      success: true, 
      data: {
        stores,
        totalCount: stores.length
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getStoreById = async (req, res) => {
  try {
    const query = req.params.id.match(/^[0-9a-fA-F]{24}$/) 
      ? { _id: req.params.id } 
      : { code: req.params.id };

    const store = await FoodStore.findOne(withFranchiseScope(req, query))
      .populate('regionId zoneId territoryId', 'name')
      .populate('franchiseId', 'ownerName name companyName email phone regionId zoneId')
      .lean();
    if (!store) return res.status(404).json({ success: false, message: 'Store not found' });
    
    // Fetch manager details
    const manager = await StoreManager.findOne({ storeId: store._id, status: { $ne: 'DELETED' } }).lean();
    store.managerName = manager ? manager.name : 'Not Assigned';
    store.managerPhone = manager ? manager.phone : '';
    store.managerEmail = manager ? manager.email : '';
    
    // Convert franchise region and zone IDs to names
    if (store.franchiseId?.regionId && mongoose.Types.ObjectId.isValid(store.franchiseId.regionId)) {
       const region = await FoodRegion.findById(store.franchiseId.regionId).lean();
       if (region) store.franchiseId.regionId = region.name || store.franchiseId.regionId;
    }
    if (store.franchiseId?.zoneId && mongoose.Types.ObjectId.isValid(store.franchiseId.zoneId)) {
       const zone = await FoodZone.findById(store.franchiseId.zoneId).lean();
       if (zone) store.franchiseId.zoneId = zone.name || zone.zoneName || store.franchiseId.zoneId;
    }
    
    const fallbackOwner = await getFallbackOwner(req);
    res.status(200).json({ success: true, data: formatStoreResponse(store, fallbackOwner) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateStore = async (req, res) => {
  try {
    const updateData = {};
    for (const field of UPDATABLE_STORE_FIELDS) {
      if (req.body[field] !== undefined) updateData[field] = req.body[field];
    }
    if (typeof req.body.address === 'string') updateData.address = req.body.address;

    // Map frontend structure to backend schema for update
    if (req.body.address && typeof req.body.address === 'object') {
      updateData.address = req.body.address.line1 || '';
      updateData.city = req.body.address.city || '';
      updateData.state = req.body.address.state || '';
      updateData.pincode = req.body.address.pincode || '';
      if (req.body.address.coordinates) {
        updateData.longitude = req.body.address.coordinates[0];
        updateData.latitude = req.body.address.coordinates[1];
      }
    }
    
    if (req.body.storeCode !== undefined) {
      updateData.code = req.body.storeCode;
    }

    if (req.body.status !== undefined) {
      updateData.isActive = req.body.status === 'Active';
      updateData.permanentlyClosed = req.body.status === 'Closed';
      updateData.closedByFranchise = false; // set by hand: the franchise being switched on later does not change it
    }

    const query = mongoose.Types.ObjectId.isValid(req.params.id) 
      ? { _id: req.params.id }
      : { code: req.params.id };
    if (updateData.isActive) {
      const current = await FoodStore.findOne(withFranchiseScope(req, query)).select('franchiseId').lean();
      if (current) await assertFranchiseActive(current.franchiseId);
    }

    const store = await FoodStore.findOneAndUpdate(withFranchiseScope(req, query), updateData, {
      new: true,
      runValidators: true,
    })
      .populate('regionId zoneId territoryId', 'name')
      .populate('franchiseId', 'ownerName')
      .lean();
    if (!store) return res.status(404).json({ success: false, message: 'Store not found' });
    
    const fallbackOwner = await getFallbackOwner(req);
    res.status(200).json({ success: true, data: formatStoreResponse(store, fallbackOwner) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const deleteStore = async (req, res) => {
  try {
    // Hard delete
    const query = mongoose.Types.ObjectId.isValid(req.params.id) 
      ? { _id: req.params.id }
      : { code: req.params.id };
    const store = await FoodStore.findOneAndDelete(withFranchiseScope(req, query));
    if (!store) return res.status(404).json({ success: false, message: 'Store not found' });
    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getDashboardKpis = async (req, res) => {
  try {
    const scope = franchiseFilter(req);
    const totalStores = await FoodStore.countDocuments({ ...scope, status: { $ne: 'DELETED' } });
    const activeStores = await FoodStore.countDocuments({ ...scope, status: { $ne: 'DELETED' }, approvalStatus: 'Approved', isActive: { $ne: false } });
    const suspendedStores = await FoodStore.countDocuments({ ...scope, status: { $ne: 'DELETED' }, approvalStatus: 'Approved', isActive: false });
    
    res.status(200).json({
      success: true,
      data: {
        totalStores,
        activeStores,
        suspendedStores
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Store pickers (report filters, the store-manager dashboard switcher).
// Admins get the approved stores of their franchise; a store manager only their own store.
const pickerStores = async (req) => {
  const base = { status: { $ne: 'DELETED' } };
  const role = String(req.user?.role || '').toUpperCase().replace(/_/g, '-');
  if (role === 'STORE-MANAGER') {
    if (!req.user.storeId || !mongoose.isValidObjectId(req.user.storeId)) return [];
    return FoodStore.find({ ...base, _id: req.user.storeId }).select('storeName code city').lean();
  }
  return FoodStore.find({ ...base, approvalStatus: 'Approved', ...franchiseFilter(req) })
    .sort({ storeName: 1 }).select('storeName code city').lean();
};

export const getStoresDropdown = async (req, res) => {
  try {
    const stores = await pickerStores(req);
    res.status(200).json({
      success: true,
      data: stores.map((s) => ({ storeId: String(s._id), storeName: s.storeName, storeCode: s.code || '' })),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getStoresList = async (req, res) => {
  try {
    const stores = await pickerStores(req);
    const list = stores.map((s) => ({ _id: String(s._id), id: String(s._id), name: s.storeName, storeName: s.storeName, code: s.code || '', city: s.city || '' }));
    // `stores` is what the store-manager dashboard reads; `data` follows the usual envelope
    res.status(200).json({ success: true, stores: list, data: list });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
