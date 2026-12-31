import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Loader2, HelpCircle, ShieldCheck, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { deliveryAPI } from '@food/api';
import { toast } from 'sonner';
import { formatCurrency } from '@food/utils/currency';
import useDeliveryBackNavigation from '../../hooks/useDeliveryBackNavigation';
import DepositPopup from '../../components/DepositPopup';

/**
 * Cash orders (cash flow, 2026-12-26). On a cash order the rider keeps their own pay out of the cash and pays the
 * company the rest. A cash order is offered only when the delivery wallet covers what the rider will owe on it.
 * Every number comes from GET /food/delivery/cash-flow.
 */
const STATUS = {
   paid: { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700' },
   part_paid: { label: 'Part paid', cls: 'bg-amber-50 text-amber-700' },
   pending: { label: 'To pay', cls: 'bg-red-50 text-red-600' },
   nothing_due: { label: 'Nothing due', cls: 'bg-gray-100 text-gray-500' },
};
const day = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '');

export const CashLimitInfoV2 = () => {
  const goBack = useDeliveryBackNavigation();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await deliveryAPI.getCashFlow();
      setData(res?.data?.data || null);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load your cash orders');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const w = data?.wallet || {};
  const DetailRow = ({ label, value, subLabel, strong }) => (
     <div className="py-4 flex justify-between items-start border-b border-gray-100">
        <div className="flex-1 pr-4">
           <p className="text-sm font-semibold text-gray-800">{label}</p>
           {subLabel && <p className="text-[10px] text-gray-400 font-medium leading-tight mt-0.5">{subLabel}</p>}
        </div>
        <p className={`text-sm font-bold ${strong ? 'text-red-600' : 'text-black'}`}>{value}</p>
     </div>
  );

  return (
    <div className="min-h-screen bg-[#f6e9dc] font-poppins pb-32">
       <div className="bg-white border-b border-gray-200 px-4 py-4 safe-top flex items-center gap-4">
          <button onClick={goBack} className="p-2 hover:bg-gray-100 rounded-lg">
             <ArrowLeft className="w-5 h-5 text-gray-600" />
          </button>
          <h1 className="text-lg font-bold text-gray-900 leading-none">Cash orders</h1>
       </div>

       {loading && !data ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
             <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
             <p className="text-gray-400 text-xs font-bold uppercase tracking-widest">Checking your wallet...</p>
          </div>
       ) : (
          <div className="px-4 py-6 space-y-6">
             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
                <div className="flex items-center gap-3 mb-4">
                   <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${w.canTakeCashOrders ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                      <ShieldCheck className="w-6 h-6" />
                   </div>
                   <div>
                      <h3 className="text-[17px] font-black tracking-tight leading-none mb-1">
                         {w.canTakeCashOrders ? `Cash orders up to ${formatCurrency(w.cashOrderLimit)}` : 'Cash orders paused'}
                      </h3>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                         {w.canTakeCashOrders ? 'What you may owe on one order' : `Add ${formatCurrency(w.shortBy)} to get cash orders`}
                      </p>
                   </div>
                </div>

                <div className="space-y-1">
                   <DetailRow label="Your deposit" value={formatCurrency(w.deposit)} subLabel="Money you keep in the delivery wallet" />
                   <DetailRow label="To pay to the company" value={formatCurrency(w.dues)} subLabel={w.penaltyDue > 0 ? `Cash orders, and ${formatCurrency(w.penaltyDue)} of gig penalties` : "Cash collected minus your pay, not paid yet"} strong={w.dues > 0} />
                   {w.carrying > 0 && <DetailRow label="On cash orders you are carrying" value={formatCurrency(w.carrying)} subLabel={`${w.carryingOrders} order(s) not delivered yet`} />}
                   {w.minBalance > 0 && <DetailRow label="Franchise minimum" value={formatCurrency(w.minBalance)} subLabel="Always kept in the wallet" />}
                   <DetailRow label="Your pay kept from cash" value={formatCurrency(w.keptFromCash)} subLabel="Already yours: not paid again in withdrawals" />
                   <div className="py-5 flex justify-between items-center bg-emerald-50/50 -mx-5 px-5 mt-2">
                      <div className="text-sm font-black text-emerald-900 uppercase tracking-tight">Wallet balance</div>
                      <div className={`text-lg font-black ${w.balance < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatCurrency(w.balance)}</div>
                   </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-4">
                   <button
                      onClick={() => setPaying(true)}
                      disabled={!(w.dues > 0)}
                      className="py-3 bg-black text-white rounded-xl font-bold text-xs disabled:bg-gray-300"
                   >
                      {w.dues > 0 ? `Pay ${formatCurrency(w.dues)}` : 'Nothing to pay'}
                   </button>
                   <button onClick={() => navigate('/food/delivery/pocket/recharge')} className="py-3 border border-gray-200 rounded-xl font-bold text-xs flex items-center justify-center gap-2">
                      <Wallet className="w-4 h-4" /> Recharge
                   </button>
                </div>
             </div>

             {paying && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-100">
                   <p className="px-4 pt-4 text-sm font-bold text-gray-800">Pay to company</p>
                   <DepositPopup cashInHand={w.dues} defaultAmount={w.dues} onSuccess={() => { setPaying(false); load(); }} />
                </div>
             )}

             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Your cash orders</h4>
                {!data?.orders?.length ? (
                   <p className="text-xs text-gray-400 font-medium py-6 text-center">No cash orders yet.</p>
                ) : (
                   <div className="divide-y divide-gray-100">
                      {data.orders.map((o) => (
                         <div key={o.id} className="py-3">
                            <div className="flex justify-between items-center">
                               <span className="text-xs font-bold text-gray-800">#{o.orderId}</span>
                               <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS[o.status]?.cls || ''}`}>{STATUS[o.status]?.label || o.status}</span>
                            </div>
                            <p className="text-[10px] text-gray-400 font-medium">{day(o.deliveredAt)}{o.storeName ? ` · ${o.storeName}` : ''}</p>
                            <div className="grid grid-cols-3 gap-2 mt-2 text-[11px]">
                               <div><span className="block text-[9px] text-gray-400 uppercase">Collected</span>{formatCurrency(o.collected)}</div>
                               <div><span className="block text-[9px] text-gray-400 uppercase">Your pay</span>{formatCurrency(o.riderKept)}</div>
                               <div><span className="block text-[9px] text-gray-400 uppercase">To company</span>{formatCurrency(o.payable)}{o.status === 'part_paid' ? ` (${formatCurrency(o.pending)} left)` : ''}</div>
                            </div>
                         </div>
                      ))}
                   </div>
                )}
             </div>

             {data?.payments?.length > 0 && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
                   <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Your payments</h4>
                   <div className="divide-y divide-gray-100">
                      {data.payments.map((p) => (
                         <div key={p.id} className="py-3 flex justify-between items-center">
                            <div>
                               <p className="text-xs font-bold text-gray-800">{p.purpose === 'wallet_recharge' ? 'Wallet recharge' : 'Paid to company'}{p.source === 'office' ? ' · at the office' : ''}</p>
                               <p className="text-[10px] text-gray-400 font-medium">{day(p.date)}{p.reference ? ` · ${p.reference}` : ''}{p.status !== 'Completed' ? ` · ${p.status}` : ''}</p>
                            </div>
                            <span className="text-sm font-black text-black">{formatCurrency(p.amount)}</span>
                         </div>
                      ))}
                   </div>
                </div>
             )}

             <div className="bg-white rounded-xl p-6 text-center shadow-sm border border-gray-100">
                <HelpCircle className="w-8 h-8 text-gray-200 mx-auto mb-3" />
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">How it works?</h4>
                <p className="text-[11px] text-gray-500 font-medium leading-relaxed">
                   On a cash order you keep your pay from the cash and pay the company the rest. You get a cash order only when your
                   wallet covers what you will owe on it. Pay what you owe (or recharge) to get more cash orders. Online orders need no wallet money.
                </p>
             </div>
          </div>
       )}
    </div>
  );
};
