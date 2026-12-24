import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle, CheckCircle2, Download, Package, RefreshCw,
  Search, ShieldCheck, ShoppingBag, Store, Truck, X,
} from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import { useAdminAccess, canAccess } from '@/lib/adminAccess';
import { supabase } from '@/lib/supabase';

type StorefrontRow = {
  merchant_id: string;
  slug: string;
  display_name: string;
  description: string;
  location_label: string;
  is_published: boolean;
  latitude: number | null;
  longitude: number | null;
  delivery_enabled: boolean;
  delivery_radius_km: number | string;
  admin_suspended: boolean;
  admin_suspended_reason: string | null;
  admin_suspended_at: string | null;
  created_at: string;
  updated_at: string;
};
type ProductRow = {
  id: string;
  merchant_id: string;
  name: string;
  price: number | string;
  currency: string;
  description: string | null;
  is_available: boolean;
  deleted_at: string | null;
  category: string | null;
  subcategory: string | null;
  subcategory_other: string | null;
  admin_paused: boolean;
  admin_paused_reason: string | null;
  admin_paused_at: string | null;
  created_at: string | null;
};
type Snapshot = {
  storefronts: StorefrontRow[];
  products: ProductRow[];
  storefront_total: number;
  product_total: number;
  order_total: number;
  completed_order_total: number;
};
type ModerationTarget = { type: 'storefront' | 'product'; id: string; label: string; enable: boolean };

const CATEGORIES = [
  'Food & Groceries', 'Restaurants & Food Service', 'Health & Pharmacy',
  'Electronics & Technology', 'Fashion & Clothing', 'Beauty & Personal Care',
  'Home & Furniture', 'Automotive & Motor Parts', 'Books & Stationery',
  'Sports & Fitness', 'General Retail', 'Professional & Local Services', 'Other Business',
] as const;

const dateLabel = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};
const moneyLabel = (value: number | string, currency: string) =>
  currency + ' ' + Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const escapeCsv = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = [headers, ...rows].map(row => row.map(escapeCsv).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Metric({ label, value, detail, icon: Icon }: { label: string; value: number | string; detail: string; icon: typeof Store }) {
  return <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-bold text-slate-500">{label}</span>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-800"><Icon size={18}/></span>
    </div>
    <p className="mt-3 text-2xl font-black tracking-tight text-slate-950 tabular-nums">{value}</p>
    <p className="mt-1 text-[11px] leading-5 text-slate-500">{detail}</p>
  </article>;
}

function Status({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'blue' | 'slate'; children: ReactNode }) {
  const styles = {
    green: 'bg-emerald-50 text-emerald-800',
    amber: 'bg-amber-50 text-amber-800',
    red: 'bg-red-50 text-red-800',
    blue: 'bg-sky-50 text-sky-800',
    slate: 'bg-slate-100 text-slate-700',
  };
  return <span className={'inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-extrabold ' + styles[tone]}>{children}</span>;
}

export default function MarketplacePage() {
  const access = useAdminAccess();
  const allowed = canAccess(access, 'marketplace');
  const identity = useRef(access?.id);
  identity.current = access?.id;
  const generation = useRef(0);
  const actionLock = useRef(false);
  const [storefronts, setStorefronts] = useState<StorefrontRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [storeTotal, setStoreTotal] = useState(0);
  const [productTotal, setProductTotal] = useState(0);
  const [orderTotal, setOrderTotal] = useState(0);
  const [completedOrderTotal, setCompletedOrderTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<'overview' | 'stores' | 'products' | 'categories'>('overview');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pending, setPending] = useState<ModerationTarget | null>(null);
  const [reason, setReason] = useState('');

  const refresh = useCallback(async () => {
    if (!allowed) { setLoading(false); return; }
    const request = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('matmove_marketplace_admin_snapshot', { p_limit: 1000 });
      if (rpcError) throw new Error(rpcError.message || 'Marketplace records could not be loaded.');
      const snapshot = data as Snapshot | null;
      if (!snapshot || !Array.isArray(snapshot.storefronts) || !Array.isArray(snapshot.products)) {
        throw new Error('Marketplace snapshot response was incomplete.');
      }
      if (request !== generation.current || identity.current !== access?.id) return;
      setStorefronts(snapshot.storefronts);
      setProducts(snapshot.products);
      setStoreTotal(Number(snapshot.storefront_total) || snapshot.storefronts.length);
      setProductTotal(Number(snapshot.product_total) || snapshot.products.length);
      setOrderTotal(Number(snapshot.order_total) || 0);
      setCompletedOrderTotal(Number(snapshot.completed_order_total) || 0);
      setTruncated(
        (Number(snapshot.storefront_total) || snapshot.storefronts.length) > snapshot.storefronts.length
        || (Number(snapshot.product_total) || snapshot.products.length) > snapshot.products.length
      );
    } catch (cause) {
      if (request === generation.current && identity.current === access?.id) {
        setError(cause instanceof Error ? cause.message : 'Marketplace data could not be loaded.');
      }
    } finally {
      if (request === generation.current && identity.current === access?.id) setLoading(false);
    }
  }, [allowed, access?.id]);

  useEffect(() => {
    setStorefronts([]);
    setProducts([]);
    setError('');
    setNotice('');
    void refresh();
    return () => { generation.current += 1; };
  }, [refresh]);

  const productsByMerchant = useMemo(() => {
    const map = new Map<string, ProductRow[]>();
    for (const product of products) {
      const current = map.get(product.merchant_id) || [];
      current.push(product);
      map.set(product.merchant_id, current);
    }
    return map;
  }, [products]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of products) {
      const key = product.category || 'Uncategorised';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [products]);

  const visibleStores = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return storefronts.filter(store => {
      if (statusFilter === 'published' && (!store.is_published || store.admin_suspended)) return false;
      if (statusFilter === 'unpublished' && store.is_published) return false;
      if (statusFilter === 'suspended' && !store.admin_suspended) return false;
      if (statusFilter === 'delivery' && !store.delivery_enabled) return false;
      const text = [store.display_name, store.slug, store.location_label, store.description, store.merchant_id].join(' ').toLocaleLowerCase();
      return !needle || text.includes(needle);
    });
  }, [storefronts, search, statusFilter]);

  const visibleProducts = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return products.filter(product => {
      if (categoryFilter !== 'all' && product.category !== categoryFilter) return false;
      if (statusFilter === 'active' && (!product.is_available || product.admin_paused || product.deleted_at)) return false;
      if (statusFilter === 'paused' && !product.admin_paused) return false;
      if (statusFilter === 'unavailable' && (product.is_available || product.admin_paused || product.deleted_at)) return false;
      const store = storefronts.find(row => row.merchant_id === product.merchant_id);
      const text = [product.name, product.description, product.category, product.subcategory, store?.display_name, store?.slug, product.merchant_id].join(' ').toLocaleLowerCase();
      return !needle || text.includes(needle);
    });
  }, [products, storefronts, search, categoryFilter, statusFilter]);

  async function confirmModeration() {
    if (!pending || busy || actionLock.current || !allowed) return;
    const note = reason.trim();
    if (note.length < 5 || note.length > 500) {
      setError('Enter an auditable reason between 5 and 500 characters.');
      return;
    }
    actionLock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = pending.type === 'storefront'
        ? await supabase.rpc('matmove_marketplace_admin_set_storefront_suspension', {
            p_merchant_id: pending.id, p_suspended: pending.enable, p_reason: note,
          })
        : await supabase.rpc('matmove_marketplace_admin_set_product_pause', {
            p_product_id: pending.id, p_paused: pending.enable, p_reason: note,
          });
      if (result.error) throw new Error(result.error.message || 'Marketplace moderation could not be confirmed.');
      if (!(result.data as any)?.success) throw new Error('The database did not confirm the moderation action.');
      setNotice((result.data as any).message || 'Marketplace moderation updated.');
      setPending(null);
      setReason('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Marketplace moderation failed.');
    } finally {
      actionLock.current = false;
      setBusy(false);
    }
  }

  const exportStorefronts = () => downloadCsv('matmove_marketplace_storefronts.csv',
    ['Store', 'Slug', 'Merchant ID', 'Public location', 'Published by merchant', 'Admin suspended', 'Delivery enabled', 'Delivery radius km', 'Products in loaded catalogue', 'Created at'],
    storefronts.map(store => [
      store.display_name, store.slug, store.merchant_id, store.location_label, store.is_published,
      store.admin_suspended, store.delivery_enabled, store.delivery_radius_km,
      productsByMerchant.get(store.merchant_id)?.length || 0, store.created_at,
    ])
  );

  const exportProducts = () => downloadCsv('matmove_marketplace_products.csv',
    ['Product', 'Store', 'Merchant ID', 'Category', 'Subcategory', 'Price', 'Currency', 'Available by merchant', 'Paused by Admin', 'Deleted at', 'Created at'],
    products.map(product => [
      product.name, storefronts.find(store => store.merchant_id === product.merchant_id)?.display_name || '',
      product.merchant_id, product.category, product.subcategory_other || product.subcategory,
      product.price, product.currency, product.is_available, product.admin_paused, product.deleted_at, product.created_at,
    ])
  );

  if (!allowed) return <AdminLayout title="Marketplace Management" subtitle="Merchant storefronts and product catalogue">
    <section role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">
      <AlertTriangle size={20} className="mb-2"/>Marketplace access has not been assigned to your Admin account.
    </section>
  </AdminLayout>;

  const liveStores = storefronts.filter(store => store.is_published && !store.admin_suspended).length;
  const suspendedStores = storefronts.filter(store => store.admin_suspended).length;
  const deliveryStores = storefronts.filter(store => store.delivery_enabled && !store.admin_suspended).length;
  const availableProducts = products.filter(product => product.is_available && !product.admin_paused && !product.deleted_at).length;
  const pausedProducts = products.filter(product => product.admin_paused && !product.deleted_at).length;
  const uncategorisedProducts = products.filter(product => !product.category && !product.deleted_at).length;
  const categoryMax = Math.max(1, ...Array.from(categoryCounts.values()));

  return <AdminLayout title="Marketplace Management" subtitle="Merchant storefronts, product catalogue, delivery coverage and category reporting">
    <div className="mx-auto max-w-7xl space-y-5">
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><AlertTriangle size={17} className="mt-0.5 shrink-0"/><p>{error}</p></div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={17} className="mt-0.5 shrink-0"/><p>{notice}</p></div>}

      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#073b2f] via-[#0b5d4a] to-[#1554a0] p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-emerald-200">MatMove Shop · Admin workspace</p>
            <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Marketplace overview</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/80">Review published stores, moderate marketplace visibility, monitor delivery coverage and export catalogue reports. Merchant publication and Admin moderation remain separate.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void refresh()} disabled={loading || busy} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/15 disabled:opacity-60"><RefreshCw size={14}/>{loading ? 'Refreshing…' : 'Refresh data'}</button>
            <button type="button" onClick={exportStorefronts} disabled={loading || !storefronts.length} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3 text-xs font-bold text-emerald-900 disabled:opacity-60"><Download size={14}/>Export stores</button>
            <button type="button" onClick={exportProducts} disabled={loading || !products.length} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3 text-xs font-bold text-sky-900 disabled:opacity-60"><Download size={14}/>Export products</button>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Metric label="Storefronts" value={storeTotal} detail={liveStores + ' published and visible'} icon={Store}/>
        <Metric label="Admin holds" value={suspendedStores} detail="Storefronts suspended by Admin" icon={ShieldCheck}/>
        <Metric label="Delivery-enabled stores" value={deliveryStores} detail="Merchant-declared delivery coverage" icon={Truck}/>
        <Metric label="Product catalogue" value={productTotal} detail={availableProducts + ' available · ' + pausedProducts + ' on Admin hold'} icon={Package}/>
        <Metric label="Shop orders" value={orderTotal} detail={completedOrderTotal + " completed"} icon={ShoppingBag}/>
      </div>

      {truncated && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">Showing the latest 1,000 storefronts and 1,000 products. The totals above are exact; reports and exports cover the loaded records.</p>}

      {pending && <section role="group" aria-label="Confirm marketplace moderation" className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-black text-amber-950">{pending.enable ? (pending.type === 'storefront' ? 'Suspend storefront' : 'Pause product listing') : (pending.type === 'storefront' ? 'Restore storefront' : 'Restore product listing')}</h3>
            <p className="mt-1 text-sm text-amber-900">{pending.label}</p>
            <p className="mt-1 text-xs leading-5 text-amber-800">The action is re-checked in the database and recorded in the Admin audit log. Merchants cannot remove their own Admin holds.</p>
          </div>
          <button type="button" onClick={() => { setPending(null); setReason(''); setError(''); }} aria-label="Cancel moderation" className="rounded-lg p-2 text-amber-900 hover:bg-amber-100"><X size={17}/></button>
        </div>
        <label className="block text-xs font-extrabold text-amber-950">Reason for this action
          <textarea rows={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} placeholder="Record the reason for the moderation decision…" className="mt-1.5 w-full rounded-xl border border-amber-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"/>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void confirmModeration()} disabled={busy || reason.trim().length < 5} className="min-h-11 rounded-xl bg-amber-900 px-4 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Confirm action'}</button>
          <button type="button" onClick={() => { setPending(null); setReason(''); }} disabled={busy} className="min-h-11 rounded-xl border border-amber-300 bg-white px-4 text-sm font-bold text-amber-950">Cancel</button>
        </div>
      </section>}

      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2">
        {([['overview','Overview'],['stores','Storefronts'],['products','Products'],['categories','Category report']] as const).map(([key,label]) =>
          <button key={key} type="button" onClick={() => { setTab(key); setSearch(''); setStatusFilter('all'); setCategoryFilter('all'); }} className={'min-h-10 rounded-xl px-3 text-xs font-extrabold transition ' + (tab === key ? 'bg-sky-700 text-white shadow-sm' : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900')}>{label}</button>
        )}
      </div>

      {tab === 'overview' && <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3"><div><h3 className="font-black text-slate-950">Storefront health</h3><p className="mt-1 text-xs text-slate-500">Merchant publication and Admin moderation are separate states.</p></div><button type="button" onClick={() => setTab('stores')} className="text-xs font-bold text-sky-800">Manage stores →</button></div>
          <div className="mt-4 space-y-3">{[
            ['Published and visible',liveStores,storeTotal],
            ['Not published by merchant',storefronts.filter(store => !store.is_published && !store.admin_suspended).length,storeTotal],
            ['Suspended by Admin',suspendedStores,storeTotal],
            ['Delivery enabled',deliveryStores,storeTotal],
          ].map(([label,value,total]) => <div key={String(label)}>
            <div className="flex justify-between gap-3 text-xs"><span className="font-semibold text-slate-700">{label}</span><span className="font-black tabular-nums text-slate-950">{value} / {total}</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-sky-600" style={{width:(Number(total)?Math.min(100,Number(value)/Number(total)*100):0)+'%'}}/></div>
          </div>)}</div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3"><div><h3 className="font-black text-slate-950">Product catalogue health</h3><p className="mt-1 text-xs text-slate-500">Classification, merchant availability and Admin moderation.</p></div><button type="button" onClick={() => setTab('products')} className="text-xs font-bold text-sky-800">Review catalogue →</button></div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold text-slate-500">Available</p><p className="mt-1 text-xl font-black tabular-nums text-emerald-800">{availableProducts}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold text-slate-500">Admin-paused</p><p className="mt-1 text-xl font-black tabular-nums text-amber-800">{pausedProducts}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold text-slate-500">Uncategorised</p><p className="mt-1 text-xl font-black tabular-nums text-slate-950">{uncategorisedProducts}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold text-slate-500">Unavailable / deleted</p><p className="mt-1 text-xl font-black tabular-nums text-slate-700">{products.filter(product => !product.is_available || !!product.deleted_at).length}</p></div>
          </div>
        </section>
      </div>}

      {tab === 'stores' && <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-black text-slate-950">Merchant storefronts</h3><p className="mt-1 text-xs text-slate-500">{visibleStores.length} shown · {storeTotal} total</p></div>
          <div className="flex flex-wrap gap-2">
            <label className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input aria-label="Search storefronts" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search stores…" className="min-h-10 w-full min-w-48 rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-sky-500"/></label>
            <select aria-label="Filter storefronts" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold"><option value="all">All storefronts</option><option value="published">Published</option><option value="unpublished">Unpublished</option><option value="suspended">Admin suspended</option><option value="delivery">Delivery enabled</option></select>
          </div>
        </div>
        {visibleStores.length ? <div className="grid gap-3 xl:grid-cols-2">{visibleStores.map(store => {
          const count = productsByMerchant.get(store.merchant_id)?.length || 0;
          return <article key={store.merchant_id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><h4 className="truncate font-black text-slate-950">{store.display_name}</h4><p className="mt-1 truncate text-xs text-slate-500">/{store.slug} · {store.location_label || 'Location not supplied'}</p><p className="mt-1 break-all text-[10px] text-slate-400">Merchant {store.merchant_id}</p></div>
              <div className="flex shrink-0 flex-col items-end gap-1">{store.admin_suspended ? <Status tone="red">Admin suspended</Status> : store.is_published ? <Status tone="green">Published</Status> : <Status tone="slate">Unpublished</Status>}{store.delivery_enabled ? <Status tone="blue">Delivery {Number(store.delivery_radius_km).toFixed(1)} km</Status> : <Status tone="slate">No delivery offer</Status>}</div>
            </div>
            {store.admin_suspended_reason && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">Admin reason: {store.admin_suspended_reason}</p>}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap gap-2 text-[11px] text-slate-600"><span className="rounded-lg bg-slate-50 px-2.5 py-1.5">{count} loaded products</span><span className="rounded-lg bg-slate-50 px-2.5 py-1.5">{store.latitude !== null && store.longitude !== null ? 'Business pin set' : 'No business pin'}</span><span className="rounded-lg bg-slate-50 px-2.5 py-1.5">Created {dateLabel(store.created_at)}</span></div>
              <div className="flex items-center gap-2">{store.slug && <a href={'https://matmove.space/shop/'+encodeURIComponent(store.slug)} target="_blank" rel="noreferrer" className="text-xs font-bold text-sky-800 hover:underline">Open store</a>}<button type="button" onClick={() => { setPending({type:'storefront',id:store.merchant_id,label:store.display_name,enable:!store.admin_suspended});setReason('');setError(''); }} className={'min-h-9 rounded-lg px-3 text-xs font-extrabold '+(store.admin_suspended?'border border-emerald-200 bg-emerald-50 text-emerald-800':'bg-red-700 text-white')}>{store.admin_suspended?'Lift hold':'Suspend'}</button></div>
            </div>
          </article>;
        })}</div> : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No storefronts match this filter.</p>}
      </section>}

      {tab === 'products' && <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-black text-slate-950">Product catalogue</h3><p className="mt-1 text-xs text-slate-500">{visibleProducts.length} shown · {productTotal} total</p></div>
          <div className="flex flex-wrap gap-2">
            <label className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input aria-label="Search products" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search products…" className="min-h-10 w-full min-w-44 rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-sky-500"/></label>
            <select aria-label="Filter product categories" value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold"><option value="all">All categories</option>{CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}</select>
            <select aria-label="Filter product status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold"><option value="all">All statuses</option><option value="active">Available</option><option value="paused">Admin paused</option><option value="unavailable">Merchant unavailable</option></select>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><div className="overflow-x-auto">
          <table className="min-w-[850px] w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Store</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{visibleProducts.map(product => {
              const store = storefronts.find(row => row.merchant_id === product.merchant_id);
              return <tr key={product.id} className="align-top">
                <td className="px-4 py-3"><p className="font-extrabold text-slate-900">{product.name}</p><p className="mt-1 max-w-64 truncate text-[10px] text-slate-500">{product.description||'No description'}</p></td>
                <td className="px-4 py-3"><p className="font-bold text-slate-800">{store?.display_name||'Storefront not created'}</p><p className="mt-1 text-[10px] text-slate-400">{product.merchant_id.slice(0,8)}…</p></td>
                <td className="px-4 py-3"><p className="font-semibold text-slate-800">{product.category||'Uncategorised'}</p><p className="mt-1 text-[10px] text-slate-500">{product.subcategory_other||product.subcategory||'—'}</p></td>
                <td className="px-4 py-3 whitespace-nowrap font-bold tabular-nums text-slate-900">{moneyLabel(product.price,product.currency)}</td>
                <td className="px-4 py-3">{product.deleted_at?<Status tone="slate">Deleted</Status>:product.admin_paused?<Status tone="red">Admin paused</Status>:product.is_available?<Status tone="green">Available</Status>:<Status tone="amber">Merchant unavailable</Status>}</td>
                <td className="px-4 py-3">{product.deleted_at?<span className="text-[10px] text-slate-400">Read only</span>:<button type="button" onClick={() => { setPending({type:'product',id:product.id,label:product.name,enable:!product.admin_paused});setReason('');setError(''); }} className={'min-h-9 rounded-lg px-3 text-[10px] font-extrabold '+(product.admin_paused?'border border-emerald-200 bg-emerald-50 text-emerald-800':'bg-amber-800 text-white')}>{product.admin_paused?'Restore':'Pause listing'}</button>}</td>
              </tr>;
            })}{!visibleProducts.length&&<tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No products match this filter.</td></tr>}</tbody>
          </table>
        </div></div>
      </section>}

      {tab === 'categories' && <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-black text-slate-950">Category performance</h3><p className="mt-1 text-xs text-slate-500">Product counts by the Shop category taxonomy.</p></div><button type="button" onClick={exportProducts} disabled={!products.length} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700"><Download size={14}/>Export product report</button></div>
        <div className="mt-5 space-y-3">{CATEGORIES.map(category => {
          const count = categoryCounts.get(category)||0;
          return <div key={category}><div className="flex items-center justify-between gap-3 text-xs"><span className="font-semibold text-slate-800">{category}</span><span className="font-black tabular-nums text-slate-950">{count}</span></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-sky-600" style={{width:Math.min(100,count/categoryMax*100)+'%'}}/></div></div>;
        })}<div className="pt-2 text-xs text-slate-500"><span className="font-black text-slate-900">{uncategorisedProducts}</span> unclassified listings in the loaded catalogue.</div></div>
      </section>}
      {loading && <div role="status" className="rounded-xl bg-sky-50 px-4 py-3 text-xs font-semibold text-sky-900">Loading marketplace records…</div>}
    </div>
  </AdminLayout>;
}
