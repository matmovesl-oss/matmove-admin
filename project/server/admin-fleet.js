import { requireAdmin, failure } from './admin-auth.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validEmail = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function parseBody(req) {
  try {
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  } catch {
    throw failure(400, 'Invalid fleet management request.');
  }
}

async function writeFleetAudit(client, event) {
  const result = await client.from('matmove_fleet_audit_events').insert(event);
  if (result.error) {
    throw failure(503, 'The fleet change was saved, but its audit record could not be confirmed. Contact the owner before continuing.');
  }
}

async function findAuthUser(client, email) {
  const profile = await client.from('profiles')
    .select('id,email,full_name')
    .eq('email', email)
    .maybeSingle();
  if (profile.error) throw failure(503, 'MatMove account lookup is temporarily unavailable.');
  if (profile.data?.id) return { user: { id: profile.data.id, email: profile.data.email, user_metadata: { full_name: profile.data.full_name } }, isNew: false };

  for (let page = 1; page <= 10; page += 1) {
    const listed = await client.auth.admin.listUsers({ page, perPage: 200 });
    if (listed.error) throw failure(503, 'MatMove account lookup is temporarily unavailable.');
    const found = (listed.data?.users || []).find(user => String(user.email || '').toLowerCase() === email);
    if (found) return { user: found, isNew: false };
    if ((listed.data?.users || []).length < 200) break;
  }

  const base = process.env.ADMIN_APP_URL || process.env.VITE_ADMIN_APP_URL || 'https://admin.matmove.space';
  let redirectTo;
  try {
    const root = new URL(base);
    if (root.protocol !== 'https:' && root.hostname !== 'localhost') throw new Error();
    redirectTo = new URL('/', root).href;
  } catch {
    throw failure(503, 'Configure ADMIN_APP_URL with the secure MatMove Admin portal URL.');
  }

  const invited = await client.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { full_name: email.split('@')[0] },
  });
  if (invited.error || !invited.data?.user?.id) {
    throw failure(502, 'The Fleet Manager invitation could not be sent. Check the email address and Auth email configuration.');
  }
  return { user: invited.data.user, isNew: true };
}

export function createFleetAdminHandler({ authorize = requireAdmin, env = process.env } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'POST'].includes(req.method)) {
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    try {
      const { client, user, access } = await authorize(
        req,
        ['staff'],
        { env, maxTotpAgeSeconds: req.method === 'POST' ? 300 : undefined }
      );
      if (access?.is_owner !== true) {
        throw failure(403, 'Fleet organisation administration is reserved for the Main Owner.');
      }

      if (req.method === 'GET') {
        const [fleets, memberships, vehicles, assignments, invitations] = await Promise.all([
          client.from('matmove_fleets').select('*').order('created_at', { ascending: false }),
          client.from('matmove_fleet_memberships').select('*').order('created_at', { ascending: false }),
          client.from('matmove_fleet_vehicles').select('id,fleet_id,registration_number,vehicle_type,make,model,colour,status,created_at').order('created_at', { ascending: false }),
          client.from('matmove_fleet_driver_assignments').select('id,fleet_id,driver_id,vehicle_id,status,accepted_at,starts_at,ends_at').order('accepted_at', { ascending: false }),
          client.from('matmove_fleet_driver_invites').select('id,fleet_id,driver_id,vehicle_id,driver_phone_snapshot,status,created_at,responded_at').order('created_at', { ascending: false }),
        ]);
        if (fleets.error || memberships.error || vehicles.error || assignments.error || invitations.error) {
          throw failure(503, 'Fleet directory could not be loaded. Refresh and try again.');
        }

        const managerIds = [...new Set((memberships.data || []).map(row => row.user_id))];
        let profiles = [];
        if (managerIds.length) {
          const profileResult = await client.from('profiles')
            .select('id,email,full_name,phone,role,customer_onboarding_role')
            .in('id', managerIds);
          if (profileResult.error) throw failure(503, 'Fleet manager details could not be loaded.');
          profiles = profileResult.data || [];
        }
        const byId = new Map(profiles.map(row => [row.id, row]));
        const managerRows = (memberships.data || []).map(row => ({
          ...row,
          email: row.invited_email || byId.get(row.user_id)?.email || null,
          full_name: byId.get(row.user_id)?.full_name || null,
          phone: byId.get(row.user_id)?.phone || null,
          customer_role: byId.get(row.user_id)?.customer_onboarding_role || byId.get(row.user_id)?.role || null,
        }));

        return res.status(200).json({
          success: true,
          fleets: fleets.data || [],
          managers: managerRows,
          vehicles: vehicles.data || [],
          assignments: assignments.data || [],
          invitations: invitations.data || [],
        });
      }

      const body = parseBody(req);
      const action = body.action;
      const fleetId = body.fleetId;
      if (!UUID.test(String(fleetId || ''))) throw failure(400, 'Select a valid fleet organisation.');

      const fleetResult = await client.from('matmove_fleets')
        .select('id,name,fleet_kind,status')
        .eq('id', fleetId)
        .maybeSingle();
      if (fleetResult.error || !fleetResult.data) throw failure(404, 'Fleet organisation not found.');
      const fleet = fleetResult.data;

      if (action === 'inviteManager') {
        if (fleet.status !== 'active') throw failure(409, 'Activate this fleet before inviting a manager.');
        const email = String(body.email || '').trim().toLowerCase();
        if (!validEmail(email)) throw failure(400, 'Enter a valid Fleet Manager email address.');

        const identity = await findAuthUser(client, email);
        const targetId = identity.user.id;
        if (targetId === user.id) throw failure(400, 'The Main Owner already has company-wide fleet access.');

        const adminAssignment = await client.from('matmove_staff_access')
          .select('id,is_owner,is_active,removed_at')
          .eq('id', targetId)
          .maybeSingle();
        if (adminAssignment.error) throw failure(503, 'Admin access conflict could not be checked.');
        if (adminAssignment.data?.is_active === true && adminAssignment.data.removed_at == null) {
          throw failure(409, 'This person already has MatMove Admin access. Do not assign a partner Fleet Manager role to an Admin staff account.');
        }

        const current = await client.from('matmove_fleet_memberships')
          .select('id,status')
          .eq('fleet_id', fleetId)
          .eq('user_id', targetId)
          .maybeSingle();
        if (current.error) throw failure(503, 'Fleet membership could not be checked.');
        if (current.data?.status === 'active') throw failure(409, 'This person is already an active manager of this fleet.');

        const saved = await client.from('matmove_fleet_memberships').upsert({
          fleet_id: fleetId,
          user_id: targetId,
          role: 'manager',
          status: 'active',
          invited_email: email,
          requires_password_setup: identity.isNew,
          invited_by: user.id,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'fleet_id,user_id' }).select('id,fleet_id,user_id,status,requires_password_setup').single();
        if (saved.error || !saved.data) throw failure(503, 'Fleet Manager access could not be saved.');
        await writeFleetAudit(client, {
          fleet_id: fleetId, actor_id: user.id, action: 'FLEET_MANAGER_INVITED',
          target_type: 'fleet_membership', target_id: saved.data.id,
          details: { email, userId: targetId, invitedNewIdentity: identity.isNew },
        });

        return res.status(200).json({
          success: true,
          emailSent: identity.isNew,
          membership: saved.data,
          message: identity.isNew
            ? 'Fleet Manager invitation sent. The invitee must set a password, enrol an authenticator and then sign in to MatMove Admin.'
            : 'Existing MatMove account added as a Fleet Manager. Their Customer/Driver account, password, wallet and history were not changed.',
        });
      }

      if (action === 'changeManagerStatus') {
        const membershipId = String(body.membershipId || '');
        const status = body.status;
        if (!UUID.test(membershipId) || !['active', 'suspended', 'removed'].includes(status)) {
          throw failure(400, 'Choose a valid Fleet Manager membership and status.');
        }
        const updated = await client.from('matmove_fleet_memberships')
          .update({ status, updated_at: new Date().toISOString() })
          .eq('id', membershipId)
          .eq('fleet_id', fleetId)
          .select('id,user_id,status')
          .maybeSingle();
        if (updated.error || !updated.data) throw failure(503, 'Fleet Manager membership could not be updated.');
        await writeFleetAudit(client, {
          fleet_id: fleetId, actor_id: user.id, action: 'FLEET_MANAGER_STATUS_CHANGED',
          target_type: 'fleet_membership', target_id: updated.data.id,
          details: { userId: updated.data.user_id, status: updated.data.status },
        });
        return res.status(200).json({
          success: true,
          membership: updated.data,
          message: status === 'removed'
            ? 'Fleet Manager removed. Their fleet sessions have been revoked if they have no other active fleet memberships.'
            : status === 'suspended'
              ? 'Fleet Manager suspended. They can no longer access this fleet.'
              : 'Fleet Manager membership reactivated.',
        });
      }

      if (action === 'changeFleetStatus') {
        const status = body.status;
        if (!['active', 'suspended', 'closed'].includes(status)) throw failure(400, 'Choose a valid fleet status.');
        const updated = await client.from('matmove_fleets')
          .update({ status })
          .eq('id', fleetId)
          .select('id,status')
          .single();
        if (updated.error) throw failure(503, 'Fleet status could not be changed.');
        await writeFleetAudit(client, {
          fleet_id: fleetId, actor_id: user.id, action: 'FLEET_STATUS_CHANGED',
          target_type: 'fleet', target_id: fleetId,
          details: { status: updated.data.status },
        });
        return res.status(200).json({ success: true, fleet: updated.data });
      }

      throw failure(400, 'Unsupported Fleet Management action.');
    } catch (error) {
      return res.status(error.status || 500).json({
        error: error.status ? error.message : 'Fleet management request failed.',
      });
    }
  };
}
