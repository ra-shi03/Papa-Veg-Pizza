import React, { useCallback, useEffect, useState } from 'react';
import { Search, Loader2, Phone, Mail, MapPin, Trash2, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { adminClient } from '../../../../../services/api/axios';

const STATUSES = [
  ['new', 'New', 'bg-blue-100 text-blue-700'],
  ['contacted', 'Contacted', 'bg-amber-100 text-amber-700'],
  ['in_discussion', 'In discussion', 'bg-purple-100 text-purple-700'],
  ['converted', 'Converted', 'bg-green-100 text-green-700'],
  ['rejected', 'Rejected', 'bg-zinc-200 text-zinc-600'],
];
const meta = Object.fromEntries(STATUSES.map(([k, l, c]) => [k, { label: l, cls: c }]));
const SPACE = { yes: 'Has a space', looking: 'Looking for a space', no: 'No space yet' };
const card = 'bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm';
const fmt = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function FranchiseRequests() {
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminClient.get('/food/admin/franchise-inquiries', { params: { status, search, page, limit: 20 } });
      const d = data?.data || {};
      setRows(d.items || []); setCounts(d.byStatus || {}); setTotal(d.total || 0); setPages(d.pages || 1);
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Could not load franchise requests');
    } finally { setLoading(false); }
  }, [status, search, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setTimeout(() => { setPage(1); setSearch(q.trim()); }, 350); return () => clearTimeout(t); }, [q]);

  const patch = async (id, body, okMsg) => {
    setSaving(true);
    try {
      const { data } = await adminClient.patch(`/food/admin/franchise-inquiries/${id}`, body);
      toast.success(okMsg);
      setOpen((o) => (o && o._id === id ? data?.data : o));
      load();
    } catch (e) { toast.error(e?.response?.data?.error || e?.response?.data?.message || 'Could not save'); } finally { setSaving(false); }
  };
  const remove = async (r) => {
    if (!window.confirm(`Delete the request from ${r.name}? This cannot be undone.`)) return;
    try { await adminClient.delete(`/food/admin/franchise-inquiries/${r._id}`); toast.success('Deleted'); setOpen(null); load(); }
    catch (e) { toast.error(e?.response?.data?.message || 'Could not delete'); }
  };
  const view = (r) => { setOpen(r); setNotes(r.adminNotes || ''); };
  const all = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Franchise requests</h1>
        <p className="text-sm text-zinc-500">People who asked to buy a franchise from the Contact page of the website.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[['all', 'All', all], ...STATUSES.map(([k, l]) => [k, l, counts[k] || 0])].map(([k, l, n]) => (
          <button key={k} type="button" onClick={() => { setStatus(k); setPage(1); }}
            className={`px-3 py-1.5 rounded-full text-sm font-medium border transition ${status === k ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-white dark:text-zinc-900' : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-500'}`}>
            {l} <span className="opacity-60">{n}</span>
          </button>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, email, city" className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 pl-9 pr-3 py-2 text-sm" />
      </div>

      <div className={`${card} overflow-x-auto`}>
        {loading ? <div className="p-10 grid place-items-center"><Loader2 className="animate-spin text-zinc-400" /></div> : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-zinc-500">No franchise requests {status !== 'all' || search ? 'match this filter' : 'yet'}.</p>
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wide text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
              <th className="p-3">Received</th><th className="p-3">Name</th><th className="p-3">Contact</th><th className="p-3">City</th><th className="p-3">Budget</th><th className="p-3">Status</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id} onClick={() => view(r)} className="cursor-pointer border-b last:border-0 border-zinc-100 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <td className="p-3 whitespace-nowrap text-zinc-500">{fmt(r.createdAt)}</td>
                  <td className="p-3 font-medium">{r.name}<div className="text-xs text-zinc-400 font-normal">{r.reference}</div></td>
                  <td className="p-3">{r.phone}<div className="text-xs text-zinc-400">{r.email}</div></td>
                  <td className="p-3">{r.city}{r.state ? `, ${r.state}` : ''}</td>
                  <td className="p-3">{r.investmentRange || '-'}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${meta[r.status]?.cls}`}>{meta[r.status]?.label || r.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 ? (
        <div className="flex items-center justify-between text-sm text-zinc-500">
          <span>{total} requests</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 disabled:opacity-40">Previous</button>
            <span className="py-1.5">Page {page} of {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setOpen(null)}>
          <aside className="w-full max-w-md h-full overflow-y-auto bg-white dark:bg-zinc-900 p-6 space-y-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-bold">{open.name}</h2><p className="text-xs text-zinc-400">{open.reference} &middot; {fmt(open.createdAt)}</p></div>
              <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2 text-sm">
              <a className="flex items-center gap-2 text-blue-600" href={`tel:${open.phone}`}><Phone className="h-4 w-4" />{open.phone}</a>
              <a className="flex items-center gap-2 text-blue-600" href={`mailto:${open.email}`}><Mail className="h-4 w-4" />{open.email}</a>
              <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-zinc-400" />{open.city}{open.state ? `, ${open.state}` : ''}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-zinc-400 uppercase">Budget</dt><dd>{open.investmentRange || '-'}</dd></div>
              <div><dt className="text-xs text-zinc-400 uppercase">Space</dt><dd>{SPACE[open.hasSpace] || '-'}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-zinc-400 uppercase">Experience</dt><dd>{open.experience || '-'}</dd></div>
              <div className="col-span-2"><dt className="text-xs text-zinc-400 uppercase">Message</dt><dd className="whitespace-pre-wrap">{open.message || '-'}</dd></div>
            </dl>
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-1">Status</span>
              <div className="flex flex-wrap gap-2">
                {STATUSES.map(([k, l, cls]) => (
                  <button key={k} type="button" disabled={saving} onClick={() => patch(open._id, { status: k }, `Marked ${l.toLowerCase()}`)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border-2 ${open.status === k ? `${cls} border-current` : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'}`}>{l}</button>
                ))}
              </div>
              {open.handledByName ? <p className="mt-2 text-xs text-zinc-400">Last handled by {open.handledByName} on {fmt(open.handledAt)}</p> : null}
            </div>
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wide text-zinc-500 mb-1">Internal notes</span>
              <textarea rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm" placeholder="Call summary, next steps" />
              <div className="mt-2 flex justify-between">
                <button type="button" disabled={saving} onClick={() => patch(open._id, { adminNotes: notes }, 'Notes saved')} className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 px-3 py-2 text-sm font-semibold disabled:opacity-50"><Save className="h-4 w-4" />Save notes</button>
                <button type="button" onClick={() => remove(open)} className="inline-flex items-center gap-2 rounded-lg text-red-600 px-3 py-2 text-sm font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"><Trash2 className="h-4 w-4" />Delete</button>
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
