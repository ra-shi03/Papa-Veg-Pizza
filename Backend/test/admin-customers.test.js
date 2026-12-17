// Super admin Customers page: GET /food/admin/customers lists only customers who signed in,
// with the name / email / photo from their profile and the mobile as phone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let Profile;
const list = async (qs = '') => {
    const res = await fx.call('GET', `/v1/food/admin/customers?limit=1000${qs}`, fx.SA);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data;
};
const patch = (id, body) => fx.call('PATCH', `/v1/food/admin/customers/${id}/status`, fx.SA, body);

before(async () => {
    fx = await createFixture(); A = fx.F.A;
    ({ Profile } = await import('../src/core/users/models/profile.model.js'));
    await Profile.findOneAndUpdate({ userId: A.customerId }, { $set: { firstName: 'Asha', lastName: 'Verma', email: `asha${fx.ts}@test.in` } }, { upsert: true });
});
after(async () => {
    await Profile.deleteMany({ userId: A?.customerId });
    await fx?.teardown();
});

test('name and email come from the profile, phone from the account', async () => {
    const data = await list(`&search=asha${fx.ts}`);
    assert.equal(data.total, 1);
    const c = data.customers[0];
    assert.equal(c.name, 'Asha Verma');
    assert.equal(c.phone, (await fx.models.User.findById(A.customerId).lean()).mobile);
    assert.equal(c.totalOrder, 1);
    assert.equal(c.totalOrderAmount, 0, 'an order that is not delivered is not money spent');
    assert.equal((await list(`&search=${encodeURIComponent('Asha Verma')}&orders=never`)).total, 0);
    const one = await fx.call('GET', `/v1/food/admin/customers/${A.customerId}`, fx.SA);
    assert.equal(one.body.data.customer.name, 'Asha Verma');
    assert.ok(data.summary.total >= 2 && data.summary.total === data.summary.active + data.summary.suspended);
});

test('an account that never signed in is not listed', async () => {
    const real = await fx.models.User.findById(A.customerId).lean();
    const ghost = await fx.models.User.create({ mobile: `5${String(fx.ts).slice(-9)}`, loginType: 'OTP', primaryRole: real.primaryRole });
    try {
        assert.ok(!(await list()).customers.some((c) => String(c._id) === String(ghost._id)));
        assert.equal((await fx.call('GET', `/v1/food/admin/customers/${ghost._id}`, fx.SA)).status, 404);
    } finally {
        await fx.models.User.deleteOne({ _id: ghost._id });
    }
});

test('suspend and activate; staff accounts and bad values are refused', async () => {
    assert.equal((await patch(A.customerId, { isActive: 'false' })).status, 400);
    assert.equal((await patch(A.adminUserId, { isActive: false })).status, 404);
    assert.equal((await patch(new mongoose.Types.ObjectId(), { isActive: false })).status, 404);
    assert.equal((await patch(A.customerId, { isActive: false })).status, 200);
    assert.ok((await list('&status=inactive')).customers.some((c) => String(c._id) === A.customerId));
    assert.equal((await patch(A.customerId, { isActive: true })).status, 200);
});
