
import {useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {loadAdminSession} from '@/lib/adminSession';
import { Eye, EyeOff, CheckCircle2 } from 'lucide-react';

const ADMIN_PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};:\"|<>?,./" + String.fromCharCode(39, 92, 96) + "~";
export function staffPasswordRequirements(value:string){
 return [
  {label:'At least 12 characters (maximum 128)',met:value.length>=12&&value.length<=128},
  {label:'At least one lowercase letter',met:/[a-z]/.test(value)},
  {label:'At least one uppercase letter',met:/[A-Z]/.test(value)},
  {label:'At least one number',met:/[0-9]/.test(value)},
  {label:'At least one symbol, such as ! or @',met:[...value].some(character=>ADMIN_PASSWORD_SYMBOLS.includes(character))}
 ];
}
export default function StaffPasswordPage({onComplete,userId,mode='invite'}:{onComplete:()=>void|Promise<void>;userId?:string;mode?:'invite'|'recovery'}){
 const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[showPassword,setShowPassword]=useState(false);
 const mounted=useRef(true),mutex=useRef(false),actor=useRef(userId);actor.current=userId;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 async function verified(expected?:string){
  const s=await supabase.auth.getSession();if(s.error||!s.data.session||expected&&s.data.session.user.id!==expected)throw new Error('Your sign-in changed or expired. Open the newest email link again.');
  const identity=await supabase.auth.getUser();if(identity.error||identity.data.user?.id!==s.data.session.user.id)throw new Error('Your sign-in could not be verified. Open the newest email link again.');
  const access=await loadAdminSession(supabase,s.data.session);if(!access?.is_active)throw new Error('Active Admin staff access is required. Contact the owner.');
  return {id:s.data.session.user.id,access};
 }
 async function save(e:React.FormEvent){
  e.preventDefault();if(mutex.current)return;const requirements=staffPasswordRequirements(password);if(!saved&&!requirements.every(rule=>rule.met)){setError('Your password must be 12–128 characters and include at least one lowercase letter, one uppercase letter, one number and one symbol. A 12-digit-only password is not accepted.');return;}if(!saved&&password!==confirm){setError('The two passwords do not match. Enter the same password in both fields.');return;}
  mutex.current=true;setBusy(true);setError('');const expected=actor.current;
  try{
   const current=await verified(expected);if(!mounted.current||actor.current!==expected)return;
   if(!saved){const changed=await supabase.auth.updateUser({password});if(changed.error){const authError=changed.error as {status?:number;message?:string};if(authError.status===422||/password.*(character|each|strength|weak|required)/i.test(authError.message||''))throw new Error('Supabase rejected this password. Use 12–128 characters with lowercase, uppercase, a number and a symbol. A 12-digit-only password is not accepted.');throw new Error('The password could not be saved. Your session is still protected. If this email link was already used or has expired, ask the Admin owner to send a fresh login email.');}if(!mounted.current||actor.current!==expected)return;setPassword('');setConfirm('');setSaved(true);}
   const after=await verified(current.id);if(!mounted.current||actor.current!==expected)return;
   if(after.access.requires_password_setup){const done=await supabase.rpc('matmove_staff_finish_setup');if(done.error)throw new Error('Your password was saved, but staff setup needs another check. Select Continue.');}
   await verified(current.id);if(!mounted.current||actor.current!==expected)return;
   if(mode==='recovery'){
    const signedOut=await supabase.auth.signOut({scope:'local'});if(signedOut.error)throw new Error('Your password was saved, but sign-out was not confirmed. Select Sign out, then return to Admin sign in.');
    window.location.replace('/login');return;
   }
   await onComplete();
  }catch(e){if(mounted.current&&actor.current===expected)setError(e instanceof Error?e.message:'Unable to complete password setup.');}
  finally{mutex.current=false;if(mounted.current&&actor.current===expected)setBusy(false);}
 }
 async function signOut(){if(mutex.current)return;mutex.current=true;setBusy(true);try{const r=await supabase.auth.signOut({scope:'local'});if(r.error)throw r.error;}catch{if(mounted.current)setError('Sign out was not confirmed. Try again.');}finally{mutex.current=false;if(mounted.current)setBusy(false);}}
 return <main className="mm-admin-password-page flex min-h-screen items-center justify-center overflow-hidden px-4 py-8 sm:px-6">
  <div className="mm-admin-password-card w-full max-w-lg">
   <div className="mb-6 flex items-center gap-4"><div className="mm-admin-password-logo"><img src="/logo.png" alt="MatMove" className="h-12 w-12 object-contain"/></div><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-amber-300">MatMove · Secure Admin</p><p className="mt-1 text-xs text-slate-400">Account password recovery</p></div></div>
   <div className="mb-6"><p className="text-[10px] font-extrabold uppercase tracking-[.15em] text-slate-400">{mode==='recovery'?'Verified email recovery':'Staff account setup'}</p><h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">{saved?'Your password is saved':mode==='recovery'?'Create a new Admin password':'Set your Admin password'}</h1><p className="mt-3 text-sm leading-6 text-slate-300">{saved?'Your new password has been saved by Supabase Auth. Continue to recheck your staff assignment before returning to sign in.':'Create a strong password for your MatMove Admin account. Your access and permissions are verified again before the workspace opens.'}</p></div>
   {error&&<p role="alert" className="mb-4 rounded-xl border border-rose-300/20 bg-rose-400/10 p-3 text-sm text-rose-100">{error}</p>}
   {saved&&<p role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-sm font-semibold text-emerald-100"><CheckCircle2 size={17}/>New password saved. Your existing Admin permissions are unchanged.</p>}
   <form onSubmit={save} className="space-y-4">
    {!saved&&<>
     <label className="block text-xs font-bold text-slate-200">New password<div className="relative mt-2"><input required type={showPassword?'text':'password'} minLength={12} maxLength={128} autoComplete="new-password" disabled={busy} value={password} onChange={e=>{setPassword(e.target.value);if(error)setError('');}} placeholder="Create a secure password" className="min-h-12 w-full rounded-xl border border-white/15 bg-[#0b1620] py-3 pl-4 pr-12 text-base text-white outline-none placeholder:text-slate-500 focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/10"/><button type="button" disabled={busy} onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?'Hide password':'Show password'} className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white">{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>
     <div role="group" aria-label="Admin password requirements" aria-live="polite" className="rounded-xl border border-white/10 bg-white/[.035] p-4"><p className="text-xs font-extrabold text-white">Password requirements</p><ul className="mt-3 grid gap-2 sm:grid-cols-2">{staffPasswordRequirements(password).map(rule=><li key={rule.label} className={rule.met?'text-emerald-300':'text-slate-400'}><span aria-hidden="true">{rule.met?'✓':'○'}</span> <span className="ml-1 text-[11px]">{rule.label}</span></li>)}</ul><p className="mt-3 text-[10px] leading-5 text-slate-400">Use a unique combination of letters, numbers and symbols. A password made up of numbers only is not accepted.</p></div>
     <label className="block text-xs font-bold text-slate-200">Confirm new password<div className="relative mt-2"><input required type={showPassword?'text':'password'} minLength={12} maxLength={128} autoComplete="new-password" disabled={busy} value={confirm} onChange={e=>{setConfirm(e.target.value);if(error)setError('');}} placeholder="Enter the same password again" className="min-h-12 w-full rounded-xl border border-white/15 bg-[#0b1620] px-4 py-3 text-base text-white outline-none placeholder:text-slate-500 focus:border-amber-300/70 focus:ring-2 focus:ring-amber-300/10"/></div></label>
    </>}
    <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#f4b64a] px-4 py-3 text-sm font-black text-[#17130c] transition hover:bg-[#ffd078] disabled:opacity-50">{busy?'Verifying and saving…':saved?(mode==='recovery'?'Continue to sign in':'Continue to Admin'):(mode==='recovery'?'Save new password':'Save password and continue')}</button>
    <button type="button" disabled={busy} onClick={()=>void signOut()} className="min-h-11 w-full rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-slate-300 transition hover:bg-white/[.05] hover:text-white">Sign out</button>
   </form>
   <p className="mt-5 border-t border-white/10 pt-4 text-[10px] leading-5 text-slate-500">Passwords are saved by Supabase Auth. Staff role, active status and workspace permissions are checked separately on every sign-in.</p>
  </div>
 </main>;
}
