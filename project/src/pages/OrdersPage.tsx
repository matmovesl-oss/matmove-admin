import {useCallback,useEffect,useMemo,useState} from 'react';
import {
  CheckCircle2,Clock3,MapPin,Package,Phone,RefreshCw,
  Search,ShoppingBag,UserRound,X
} from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import {adminFetch} from '@/lib/adminFetch';
import {canAccess,useAdminAccess} from '@/lib/adminAccess';

type OrderRow={
 id:string;rider_id:string|null;merchant_id:string|null;product_name:string|null;price:string|number|null;
 quantity:number|null;status:string|null;created_at:string|null;delivery_location:string|null;delivery_time:string|null;
 customer_phone:string|null;wallet_payment_id:string|null;wallet_payment_status:string|null;
 rider?:{full_name?:string|null;phone?:string|null}|null;
 merchant?:{full_name?:string|null;business_name?:string|null}|null;
 payment?:{id:string;total_minor:string;state:string}|null;
 refund?:{state:string;provider_status?:string|null;created_at?:string|null;completed_at?:string|null}|null;
 canRefund?:boolean;
};
type Group={key:string;paymentId:string|null;rows:OrderRow[];latest:string};
type Filter='all'|'awaiting'|'delivered'|'cancelled';
function moneyMinor(value:string|number|null|undefined){
 if(value==null)return '—';
 try{const n=BigInt(value);return 'SLE '+(n/100n).toLocaleString()+'.'+String(n%100n).padStart(2,'0');}
 catch{return '—';}
}
function moneyOrder(rows:OrderRow[]){
 const minor=rows.reduce((sum,row)=>sum+Math.round(Number(row.price||0)*Number(row.quantity||1)*100),0);
 return moneyMinor(minor);
}
function time(value:string|null){return value?new Date(value).toLocaleString('en-GB',{timeZone:'Africa/Freetown'}):'Date unavailable';}
function orderState(group:Group){
 if(group.rows.every(row=>row.status==='cancelled'))return 'cancelled';
 if(group.rows.some(row=>row.status==='completed'))return 'delivered';
 return 'awaiting';
}
function refundLabel(row:OrderRow){
 if(row.refund?.state==='completed')return 'Refund confirmed · cancellation sync required';
 if(row.refund?.state==='failed'||row.refund?.state==='review_required')return 'Refund needs manual review';
 if(row.refund?.state==='initiating'||row.refund?.state==='processing')return 'Refund processing · awaiting Monime confirmation';
 return null;
}
export default function OrdersPage(){
 const access=useAdminAccess();
 const canRefund=canAccess(access,'financials')||canAccess(access,'special');
 const [rows,setRows]=useState<OrderRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [refreshing,setRefreshing]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [search,setSearch]=useState('');
 const [filter,setFilter]=useState<Filter>('all');
 const [confirming,setConfirming]=useState<string|null>(null);
 const [busy,setBusy]=useState<string|null>(null);

 const loadOrders=useCallback(async()=>{
  setRefreshing(true);setError('');
  try{
   const response=await adminFetch('/api/admin-refund?view=orders',{method:'GET',cache:'no-store'});
   const body=await response.json().catch(()=>null);
   if(!response.ok||!Array.isArray(body?.rows))throw new Error(body?.error||'Order history could not be confirmed.');
   setRows(body.rows as OrderRow[]);
  }catch(cause){
   setError(cause instanceof Error?cause.message:'Could not load Customer app orders.');
  }finally{setLoading(false);setRefreshing(false);}
 },[]);

 useEffect(()=>{void loadOrders();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void loadOrders();},20000);return()=>window.clearInterval(timer);},[loadOrders]);

 const groups=useMemo(()=>{
  const map=new Map<string,Group>();
  for(const row of rows){
   const key=row.wallet_payment_id?'payment:'+row.wallet_payment_id:'order:'+row.id;
   const current=map.get(key);
   if(current){current.rows.push(row);if((row.created_at||'')>(current.latest||''))current.latest=row.created_at||'';}
   else map.set(key,{key,paymentId:row.wallet_payment_id,rows:[row],latest:row.created_at||''});
  }
  return [...map.values()].sort((a,b)=>b.latest.localeCompare(a.latest));
 },[rows]);

 const counts=useMemo(()=>({
  all:groups.length,
  awaiting:groups.filter(g=>orderState(g)==='awaiting'&&g.rows.some(r=>r.wallet_payment_status==='paid')).length,
  delivered:groups.filter(g=>orderState(g)==='delivered').length,
  cancelled:groups.filter(g=>orderState(g)==='cancelled').length,
 }),[groups]);

 const visible=useMemo(()=>groups.filter(group=>{
  const state=orderState(group);
  if(filter==='awaiting'&&(state!=='awaiting'||!group.rows.some(r=>r.wallet_payment_status==='paid')))return false;
  if(filter!=='all'&&filter!=='awaiting'&&state!==filter)return false;
  if(!search.trim())return true;
  const term=search.trim().toLowerCase();
  return group.rows.some(row=>[
   row.id,row.product_name,row.delivery_location,row.customer_phone,
   row.rider?.full_name,row.merchant?.business_name,row.merchant?.full_name,
   row.wallet_payment_id
  ].some(value=>String(value||'').toLowerCase().includes(term)));
 }),[groups,filter,search]);

 async function refundAndCancel(group:Group){
  const first=group.rows[0];
  if(!first||!group.paymentId||!canRefund||!group.rows.every(row=>row.canRefund))return;
  setBusy(group.key);setError('');setNotice('');
  try{
   const response=await adminFetch('/api/admin-refund',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({orderId:first.id})});
   const body=await response.json().catch(()=>null);
   if(!response.ok)throw new Error(body?.error||'Refund request could not be confirmed.');
   if(body?.success===true&&body?.status==='completed'){
    setNotice('Refund confirmed by Monime. The paid order items have been cancelled.');
   }else{
    setNotice('Refund '+String(body?.status||'submitted')+'. The order stays pending until Monime confirms the refund. Retry is safe and will not create a second transfer.');
   }
   setConfirming(null);
   await loadOrders();
  }catch(cause){
   setError(cause instanceof Error?cause.message:'Refund could not be confirmed. Check the refund record before retrying.');
   await loadOrders();
  }finally{setBusy(null);}
 }

 return <AdminLayout title="Orders & refunds" subtitle="Customer app merchant orders · payment status · delivery and refund control">
  <div className="space-y-5">
   <section className="rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
     <div><p className="text-xs font-black uppercase tracking-[.16em] text-emerald-700">Customer commerce</p><h2 className="mt-1 text-2xl font-black text-slate-950">Order operations</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Track each paid checkout from payment to delivery. An undelivered paid checkout can be refunded and cancelled together; all line items from the same payment are handled as one transaction.</p></div>
     <button type="button" disabled={refreshing} onClick={()=>void loadOrders()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50"><RefreshCw size={15} className={refreshing?'animate-spin':''}/>Refresh</button>
    </div>
    <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
     {[{key:'all',label:'All checkouts',value:counts.all,icon:<ShoppingBag size={18}/>,tone:'bg-slate-100 text-slate-700'},
       {key:'awaiting',label:'Paid · awaiting delivery',value:counts.awaiting,icon:<Clock3 size={18}/>,tone:'bg-amber-50 text-amber-700'},
       {key:'delivered',label:'Delivered',value:counts.delivered,icon:<CheckCircle2 size={18}/>,tone:'bg-emerald-50 text-emerald-700'},
       {key:'cancelled',label:'Cancelled',value:counts.cancelled,icon:<X size={18}/>,tone:'bg-slate-100 text-slate-600'}].map(card=>
       <button key={card.key} type="button" onClick={()=>setFilter(card.key as Filter)} aria-pressed={filter===card.key} className={'rounded-2xl border p-4 text-left transition '+(filter===card.key?'border-emerald-300 bg-emerald-50/60':'border-slate-200 bg-white hover:bg-slate-50')}>
        <span className={'inline-grid h-9 w-9 place-items-center rounded-xl '+card.tone}>{card.icon}</span>
        <span className="mt-3 block text-2xl font-black tabular-nums text-slate-950">{card.value.toLocaleString()}</span>
        <span className="mt-1 block text-xs font-semibold text-slate-500">{card.label}</span>
       </button>)}
    </div>
   </section>

   <div className="flex flex-col gap-3 sm:flex-row">
    <label className="relative min-w-0 flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><span className="sr-only">Search orders</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search customer, merchant, product or order ID" className="w-full rounded-xl border border-slate-200 bg-white px-10 py-3 text-sm"/></label>
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-600"><Package size={16}/>{visible.length.toLocaleString()} checkouts</div>
   </div>

   {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
   {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
   {loading&&!rows.length?<div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading live Customer app orders…</div>
    :!visible.length?<div className="rounded-2xl border border-slate-200 bg-white p-8 text-center"><ShoppingBag size={26} className="mx-auto text-slate-300"/><p className="mt-3 font-bold text-slate-800">No orders found</p><p className="mt-1 text-sm text-slate-500">Orders matching this filter will appear here.</p></div>
    :<div className="space-y-3">{visible.map(group=>{
      const first=group.rows[0];
      const state=orderState(group);
      const paid=group.rows.some(r=>r.wallet_payment_status==='paid');
      const groupCanRefund=!!group.paymentId&&group.rows.every(r=>r.canRefund===true);
      const label=state==='delivered'?'Delivered':state==='cancelled'?'Cancelled':paid?'Paid · awaiting delivery':'Payment not confirmed';
      const refundStatus=group.rows.map(refundLabel).find(Boolean)||null;
      const total=first.payment?.total_minor?moneyMinor(first.payment.total_minor):moneyOrder(group.rows);
      return <article key={group.key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
       <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-black text-slate-950">{group.rows.length===1?(first.product_name||'Customer order'):'Checkout · '+group.rows.length+' items'}</h3><span className={'rounded-full px-2.5 py-1 text-[10px] font-bold '+(state==='delivered'?'bg-emerald-50 text-emerald-800':state==='cancelled'?'bg-slate-100 text-slate-600':paid?'bg-amber-50 text-amber-800':'bg-slate-100 text-slate-600')}>{label}</span></div>
         <p className="mt-1 break-all text-[11px] text-slate-400">Checkout {group.paymentId||first.id}</p>
        </div>
        <div className="text-right"><p className="text-lg font-black tabular-nums text-slate-950">{total}</p><p className="text-[10px] text-slate-400">{time(group.latest)}</p></div>
       </div>
       <div className="grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:p-5">
        <div className="min-w-0 space-y-3">
         <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
          <span className="inline-flex items-center gap-2"><UserRound size={14}/>{first.rider?.full_name||'Customer'}</span>
          <span className="inline-flex items-center gap-2"><ShoppingBag size={14}/>{first.merchant?.business_name||first.merchant?.full_name||'Merchant'}</span>
          <span className="inline-flex items-center gap-2"><Phone size={14}/>{first.customer_phone||first.rider?.phone||'No phone provided'}</span>
         </div>
         <div className="space-y-1.5">{group.rows.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm"><span className="font-semibold text-slate-800">{item.product_name||'Product'} <span className="text-xs font-normal text-slate-500">× {item.quantity||1}</span></span><span className="text-xs font-bold text-slate-600">SLE {Number(item.price||0).toFixed(2)}</span></div>)}</div>
         {first.delivery_location&&<p className="flex items-start gap-2 text-xs text-slate-500"><MapPin size={14} className="mt-0.5 shrink-0"/>{first.delivery_location}</p>}
         {first.delivery_time&&<p className="text-xs text-slate-500">Requested delivery: {time(first.delivery_time)}</p>}
         <p className="text-xs text-slate-400">Payment: {paid?'Confirmed in-app':'Not confirmed'}{first.wallet_payment_id?' · Receipt '+first.wallet_payment_id:''}</p>
         {refundStatus&&<p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">{refundStatus}</p>}
        </div>
        <div className="flex min-w-[190px] flex-col justify-end gap-2">
         {state==='delivered'?<p className="text-right text-xs font-semibold text-emerald-700">Delivery marked completed</p>
          :state==='cancelled'?<p className="text-right text-xs font-semibold text-slate-500">Order cancelled</p>
          :paid? <>{groupCanRefund&&canRefund?<button type="button" disabled={busy===group.key} onClick={()=>setConfirming(confirming===group.key?null:group.key)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy===group.key?'Processing…':'Refund & cancel'}</button>:<p className="text-right text-xs text-slate-500">{canRefund?'This checkout needs manual review before a refund.':'Finance permission is required to issue a refund.'}</p>}</>
          :<p className="text-right text-xs text-slate-500">Waiting for payment confirmation. No refund is due yet.</p>}
         {confirming===group.key&&<div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
          <p className="text-xs font-bold text-rose-950">Confirm full checkout refund</p>
          <p className="mt-1 text-[11px] leading-5 text-rose-900">This sends the original checkout total to the customer’s SLE wallet from the dedicated MatMove refund account. All undelivered items are cancelled only after Monime confirms the transfer.</p>
          <div className="mt-3 flex gap-2"><button type="button" disabled={busy===group.key} onClick={()=>void refundAndCancel(group)} className="flex-1 rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Confirm refund</button><button type="button" onClick={()=>setConfirming(null)} className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-900">Keep order</button></div>
         </div>}
        </div>
       </div>
      </article>;
    })}</div>}
   <p className="text-[11px] leading-5 text-slate-500">Orders are grouped by their original merchant checkout. Automatic refund is limited to paid checkouts where every item remains pending and the original merchant payment is confirmed. Provider refunds are idempotent and use the dedicated refund wallet; order items are cancelled only after the provider receipt is verified. Delivered, mixed-status or unverified checkouts require manual review.</p>
  </div>
 </AdminLayout>;
}
