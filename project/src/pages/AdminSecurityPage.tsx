import { useCallback, useEffect, useState } from 'react';
import { Laptop, RefreshCw, ShieldCheck, ShieldOff } from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import { supabase } from '@/lib/supabase';

type SessionRow = {
  sessionId: string;
  deviceLabel: string;
  userAgent?: string | null;
  startedAt: string;
  lastActivityAt: string;
  isCurrent: boolean;
};
type TotpFactor = { id: string; status: string; friendly_name?: string | null };
function dateLabel(value?: string | null) {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString();
}

export default function AdminSecurityPage() {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [totpReady, setTotpReady] = useState(false);
  const [backupTotpReady, setBackupTotpReady] = useState(false);
  const [backupFactorId, setBackupFactorId] = useState('');
  const [backupQrCode, setBackupQrCode] = useState('');
  const [backupSecret, setBackupSecret] = useState('');
  const [backupChallengeId, setBackupChallengeId] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    const [sessionResult, factorResult] = await Promise.all([
      supabase.rpc('matmove_admin_list_sessions', { p_user_id: null }),
      supabase.auth.mfa.listFactors(),
    ]);
    if (sessionResult.error) {
      setError(sessionResult.error.message || 'Your device sessions could not be loaded.');
    } else {
      setSessions(Array.isArray(sessionResult.data?.sessions) ? sessionResult.data.sessions : []);
    }
    if (!factorResult.error) {
      const totp = (factorResult.data?.totp || []) as unknown as TotpFactor[];
      setTotpReady(totp.some(factor => factor.status === 'verified'));
      setBackupTotpReady(totp.some(factor =>
        factor.status === 'verified' && factor.friendly_name === 'MatMove Admin backup'
      ));
    }
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function addBackupAuthenticator() {
    setBusy(true); setError(''); setNotice('');
    try {
      const listed = await supabase.auth.mfa.listFactors();
      if (listed.error) throw new Error('Existing authenticator devices could not be checked.');
      const factors = (listed.data?.totp || []) as unknown as TotpFactor[];
      if (factors.some(factor => factor.friendly_name === 'MatMove Admin backup' && factor.status === 'verified')) {
        setBackupTotpReady(true);
        setNotice('A verified backup authenticator is already registered on this account.');
        return;
      }
      if (factors.some(factor => factor.friendly_name === 'MatMove Admin backup' && factor.status === 'unverified')) {
        throw new Error('An unfinished backup authenticator setup already exists. Refresh the page and complete or contact the owner to recover it.');
      }
      const enrolled = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'MatMove Admin backup',
      });
      if (enrolled.error) throw enrolled.error;
      if (!enrolled.data?.id || !enrolled.data.totp?.qr_code || !enrolled.data.totp?.secret) {
        throw new Error('Supabase did not return a complete backup authenticator setup.');
      }
      setBackupFactorId(enrolled.data.id);
      setBackupQrCode(enrolled.data.totp.qr_code);
      setBackupSecret(enrolled.data.totp.secret);
      setBackupChallengeId('');
      setBackupCode('');
      const challenge = await supabase.auth.mfa.challenge({ factorId: enrolled.data.id });
      if (challenge.error || !challenge.data?.id) {
        throw new Error('The backup setup key is ready, but a verification challenge could not be prepared. Keep this page open and request a new challenge below.');
      }
      setBackupChallengeId(challenge.data.id);
      setNotice('Scan the backup QR code on a separate trusted device, then verify its six-digit code to finish registration.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Backup authenticator setup failed.');
    } finally {
      setBusy(false);
    }
  }

  async function prepareBackupChallenge() {
    if (!backupFactorId || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const challenge = await supabase.auth.mfa.challenge({ factorId: backupFactorId });
      if (challenge.error || !challenge.data?.id) throw new Error('A new backup authenticator challenge could not be created. Keep the setup key private and try again.');
      setBackupChallengeId(challenge.data.id);
      setNotice('New backup verification challenge is ready. Enter the current six-digit code from the backup device.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'A new backup authenticator challenge could not be created.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyBackupAuthenticator(event: React.FormEvent) {
    event.preventDefault();
    if (!backupFactorId || !backupChallengeId || !/^\\d{6}$/.test(backupCode)) {
      setError('Enter the current six-digit code from the backup authenticator.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const verified = await supabase.auth.mfa.verify({
        factorId: backupFactorId,
        challengeId: backupChallengeId,
        code: backupCode,
      });
      if (verified.error) throw new Error('The backup authenticator code was not accepted. Check the device time and try again.');
      const listed = await supabase.auth.mfa.listFactors();
      if (listed.error) throw new Error('The backup was verified, but its final status could not be confirmed. Refresh this page.');
      const backup = ((listed.data?.totp || []) as unknown as TotpFactor[]).find(factor =>
        factor.id === backupFactorId && factor.status === 'verified'
      );
      if (!backup) throw new Error('Supabase did not confirm the backup authenticator as verified.');
      setBackupTotpReady(true);
      setBackupQrCode('');
      setBackupSecret('');
      setBackupChallengeId('');
      setBackupCode('');
      setNotice('Your backup authenticator is verified. Keep it on a separate trusted device in case your primary device is lost.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Backup authenticator verification failed.');
      setBackupCode('');
    } finally {
      setBusy(false);
    }
  }

  async function revokeAllDevices() {
    setBusy(true); setError('');
    try {
      const result = await supabase.rpc('matmove_admin_revoke_sessions', { p_user_id: null });
      if (result.error) throw result.error;
      // The current device is included; all other Admin sessions are rejected by database and server checks.
      await supabase.auth.signOut({ scope: 'local' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Active Admin sessions could not be revoked.');
      setBusy(false);
    }
  }

  return (
    <AdminLayout title="Security & Devices" subtitle="Manage your Admin authentication and trusted sessions">
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border bg-white p-5">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><ShieldCheck size={22}/></span>
            <div><h2 className="font-bold">Two-step authentication</h2><p className="text-xs text-slate-500">Email and password, followed by authenticator verification</p></div>
          </div>
          <p className="mt-4 text-sm text-slate-700">{totpReady ? 'Your authenticator verification is active and required for Admin access.' : 'Your account still needs its required Admin verification setup before the workspace can open.'}</p>
        </section>

        
      </div>

      <section className="mt-5 rounded-2xl border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-bold">Registered passkeys</h2><p className="mt-1 text-xs text-slate-500">Each passkey belongs only to this MatMove account. Give each device a name and remove keys from devices you no longer trust.</p></div>
          <button type="button" disabled={loading || busy} onClick={() => void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold"><RefreshCw size={15}/>Refresh</button>
        </div>
        <div className="mt-3 divide-y">
          {passkeys.map(passkey => (
            <div key={passkey.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-start gap-3"><Fingerprint size={19} className="mt-1 shrink-0 text-indigo-700"/><div className="min-w-0">
                {editingPasskeyId === passkey.id ? (
                  <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); void renamePasskey(passkey.id); }}>
                    <input aria-label="Passkey device name" maxLength={120} autoFocus value={passkeyNameDraft} onChange={event => setPasskeyNameDraft(event.target.value)} className="min-h-10 w-56 max-w-full rounded-lg border border-slate-300 px-3 text-sm" placeholder="e.g. Main iPhone"/>
                    <button type="submit" disabled={busy || !passkeyNameDraft.trim()} className="min-h-10 rounded-lg bg-indigo-700 px-3 text-xs font-bold text-white disabled:opacity-50">Save name</button>
                    <button type="button" disabled={busy} onClick={() => { setEditingPasskeyId(''); setPasskeyNameDraft(''); }} className="min-h-10 rounded-lg border px-3 text-xs font-semibold">Cancel</button>
                  </form>
                ) : (
                  <p className="break-words text-sm font-semibold">{passkey.friendly_name || 'Device passkey'}</p>
                )}
                <p className="mt-1 text-xs text-slate-500">Added {dateLabel(passkey.created_at)} · Last used {dateLabel(passkey.last_used_at)}</p>
              </div></div>
              {editingPasskeyId !== passkey.id && <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => { setEditingPasskeyId(passkey.id); setPasskeyNameDraft(passkey.friendly_name || ''); }} className="min-h-10 rounded-lg border px-3 text-xs font-bold text-slate-700 disabled:opacity-50">Rename</button>
                <button type="button" disabled={busy} onClick={() => void removePasskey(passkey.id)} className="min-h-10 rounded-lg border border-red-200 px-3 text-xs font-bold text-red-700 disabled:opacity-50">Remove passkey</button>
              </div>}
            </div>
          ))}
          {!loading && !passkeys.length && <p className="py-3 text-sm text-slate-500">No passkeys registered on this account.</p>}
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">Passkeys are tied to this signed-in MatMove account. Your device keeps the private key; MatMove stores only the public credential. Until the Admin authorization policy is upgraded and verified for passkey assurance, the existing authenticator verification remains required.</p>
      </section>

      <section className="mt-5 rounded-2xl border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-bold">Active Admin devices</h2><p className="mt-1 text-xs text-slate-500">Each session expires after 15 minutes of inactivity or 24 hours maximum.</p></div>
          <button type="button" disabled={loading || busy} onClick={() => void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold"><RefreshCw size={15}/>Refresh devices</button>
        </div>
        <div className="mt-3 divide-y">
          {sessions.map(session => (
            <div key={session.sessionId} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="flex items-start gap-3"><Laptop size={19} className="mt-0.5 text-slate-500"/><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">{session.deviceLabel || 'Unknown device'}</p>{session.isCurrent && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">This device</span>}</div><p className="mt-1 text-xs text-slate-500">Started {dateLabel(session.startedAt)}</p><p className="text-xs text-slate-500">Last activity {dateLabel(session.lastActivityAt)}</p>{session.userAgent && <p className="mt-1 max-w-2xl break-all text-[10px] text-slate-400">{session.userAgent}</p>}</div></div>
            </div>
          ))}
          {!loading && !sessions.length && <p className="py-3 text-sm text-slate-500">No active Admin sessions were found. Refresh after signing in again if this is unexpected.</p>}
        </div>
        <div className="mt-4 border-t pt-4">
          {!confirmRevoke ? (
            <button type="button" disabled={busy || loading || !sessions.length} onClick={() => setConfirmRevoke(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-50"><ShieldOff size={16}/>Sign out all devices</button>
          ) : (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-bold text-red-900">Sign out every MatMove Admin device?</p>
              <p className="mt-1 text-xs leading-5 text-red-800">All Admin sessions for this account, including this one, will be revoked. You will need to sign in again with your password or passkey and authenticator.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void revokeAllDevices()} className="min-h-10 rounded-lg bg-red-700 px-4 text-sm font-bold text-white">{busy ? 'Revoking sessions…' : 'Confirm sign out all devices'}</button>
                <button type="button" disabled={busy} onClick={() => setConfirmRevoke(false)} className="min-h-10 rounded-lg border bg-white px-4 text-sm font-semibold">Cancel</button>
              </div>
            </div>
          )}
        </div>
      </section>
    </AdminLayout>
  );
}
