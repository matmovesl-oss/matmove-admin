import {requireAdmin, failure} from './admin-auth.js';

const FEATURE_KEY = 'spin_win';
const ACCOUNT = /^fac-[A-Za-z0-9_-]{1,116}$/;

const noStore = res => res.setHeader('Cache-Control', 'no-store');

function readBody(req) {
  try {
    return typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  } catch {
    throw failure(400, 'Invalid feature-management request.');
  }
}

function hasPublishedWheelConfig(config) {
  if (!config || config.enabled !== true) return false;
  return [config.tiers, config.six_tiers, config.bundle_tiers].some(value =>
    Array.isArray(value) ? value.length > 0 :
      !!value && typeof value === 'object' && Object.keys(value).length > 0
  );
}

export function spinBackendReady(env = process.env, config = null) {
  const accounts = [
    env.MONIME_SPIN_ACCOUNT_ID,
    env.MONIME_ESCROW_ACCOUNT_ID,
    env.MONIME_PLATFORM_FEE_ACCOUNT_ID,
  ];
  const accountsValid = accounts.every(value => ACCOUNT.test(String(value || '')))
    && new Set(accounts).size === accounts.length;
  const providerReady = typeof env.MONIME_API_KEY === 'string'
    && env.MONIME_API_KEY.startsWith('mon_')
    && typeof env.MONIME_SPACE_ID === 'string'
    && env.MONIME_SPACE_ID.length > 0;
  return env.MATMOVE_SPIN_ACTIVATION_READY === 'true'
    && env.MATMOVE_SPIN_ENABLED === 'true'
    && accountsValid
    && providerReady
    && hasPublishedWheelConfig(config);
}

async function loadFeatureState(client, env) {
  const [flagResult, configResult] = await Promise.all([
    client.from('matmove_admin_feature_flags')
      .select('feature_key,enabled,updated_at')
      .eq('feature_key', FEATURE_KEY)
      .maybeSingle(),
    client.from('matmove_spin_configs')
      .select('id,enabled,tiers,six_tiers,bundle_tiers')
      .order('id', {ascending: false})
      .limit(1)
      .maybeSingle(),
  ]);

  if (flagResult.error) {
    throw failure(503, 'Owner feature settings are not installed or could not be read. No activation was permitted.');
  }

  const config = configResult.error ? null : configResult.data;
  const backendReady = spinBackendReady(env, config);
  const storedEnabled = flagResult.data?.enabled === true;
  return {
    feature: FEATURE_KEY,
    enabled: storedEnabled && backendReady,
    storedEnabled,
    backendReady,
    canEnable: backendReady,
    blocked: storedEnabled && !backendReady,
    updatedAt: flagResult.data?.updated_at || null,
  };
}

export function createAdminFeatureManagementHandler({authorize = requireAdmin, env = process.env} = {}) {
  return async function handler(req, res) {
    noStore(res);
    if (!['GET', 'POST'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({error: 'Method not allowed.'});
    }

    try {
      const {client, user, access} = await authorize(req, ['staff'], {env});
      if (!user?.id || access?.id !== user.id || access?.is_active !== true
          || access?.removed_at != null || access?.is_owner !== true) {
        throw failure(403, 'Owner Controls are reserved for the active, verified Main Owner.');
      }

      if (req.method === 'GET') {
        return res.status(200).json(await loadFeatureState(client, env));
      }

      const body = readBody(req);
      if (typeof body.enabled !== 'boolean') {
        throw failure(400, 'Choose whether Spin & Win should be enabled or disabled.');
      }

      // Turning a feature on requires all backend readiness checks. Turning it
      // off remains available even when dependencies are unavailable.
      const state = await loadFeatureState(client, env);
      if (body.enabled && !state.backendReady) {
        throw failure(409, 'Spin & Win cannot be enabled. The server, Monime Spin Account and published wheel setup have not passed the activation readiness checks.');
      }

      const saved = await client.rpc('matmove_admin_set_feature_flag', {
        p_actor_id: user.id,
        p_feature_key: FEATURE_KEY,
        p_enabled: body.enabled,
      });
      if (saved.error) {
        const message = String(saved.error.message || '');
        if (message.startsWith('FORBIDDEN:')) throw failure(403, message.slice(10).trim());
        if (message.startsWith('INVALID:')) throw failure(400, message.slice(8).trim());
        throw failure(503, 'Spin & Win activation was not saved. The existing state has been retained.');
      }

      const next = await loadFeatureState(client, env);
      return res.status(200).json({
        ...next,
        changed: saved.data?.changed === true,
        message: body.enabled
          ? 'Spin & Win has been enabled. The Owner activation change was recorded.'
          : 'Spin & Win has been switched off. The Owner activation change was recorded.',
      });
    } catch (error) {
      return res.status(error.status || 500).json({
        error: error.status ? error.message : 'Owner feature management is unavailable.',
      });
    }
  };
}
