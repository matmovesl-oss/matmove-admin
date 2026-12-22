import { requireAdmin, failure } from './admin-auth.js';

const STATUSES = new Set(['new','under_review','shortlisted','interview_scheduled','interviewed','selected','rejected','withdrawn']);
const CONTACT_METHODS = new Set(['email','phone','whatsapp','meeting','other']);

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { throw failure(400, 'Invalid recruitment request.'); }
  }
  return {};
}
function text(value, max = 5000) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function arrayOfText(value, maxItems = 30, maxLength = 500) {
  if (!Array.isArray(value)) return [];
  return value.map(item => text(item, maxLength)).filter(Boolean).slice(0, maxItems);
}
function slugify(value) {
  return text(value, 120).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
}
function safeApplication(row) {
  if (!row) return row;
  const { cv_storage_path, ...safe } = row;
  return safe;
}
function vacancyPayload(body) {
  const title = text(body.title, 120);
  const summary = text(body.summary, 400);
  const description = text(body.description, 5000);
  const responsibilities = arrayOfText(body.responsibilities);
  const qualifications = arrayOfText(body.qualifications);
  const preferredQualifications = arrayOfText(body.preferredQualifications);
  const status = ['draft','open','closed'].includes(body.status) ? body.status : 'draft';
  let closingAt = null;
  if (body.closingAt) {
    const closingTime = Date.parse(body.closingAt);
    if (!Number.isFinite(closingTime)) throw failure(400, 'Enter a valid closing date.');
    if (status === 'open' && closingTime <= Date.now()) {
      throw failure(400, 'Set a future closing date or clear the closing date before reopening this vacancy.');
    }
    closingAt = new Date(closingTime).toISOString();
  }
  if (title.length < 2 || summary.length < 10 || description.length < 20) {
    throw failure(400, 'Enter a title, a summary and a role description before saving.');
  }
  if (!responsibilities.length || !qualifications.length) {
    throw failure(400, 'Add at least one responsibility and one qualification.');
  }
  return {
    title,
    slug: slugify(body.slug || title),
    location: 'Freetown, Sierra Leone',
    employment_type: 'Full-time',
    summary,
    description,
    responsibilities,
    qualifications,
    preferred_qualifications: preferredQualifications,
    salary_note: 'Compensation will be discussed with shortlisted candidates.',
    status,
    closing_at: closingAt,
  };
}
function mapDatabaseError(error, fallback) {
  if (error?.code === '23505') throw failure(409, 'A vacancy with this title or an application with this email already exists.');
  throw failure(503, fallback);
}

export function createAdminCareersHandler({ authorize = requireAdmin, env = process.env } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (!['GET','POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed.' });
    try {
      const view = req.query?.view || new URL(req.url || '/api/admin-careers', 'https://admin.invalid').searchParams.get('view') || 'applications';
      const { client, user } = await authorize(req, ['careers'], { env });

      if (req.method === 'GET') {
        if (view === 'vacancies') {
          const { data, error } = await client.from('matmove_career_vacancies')
            .select('*').order('created_at', { ascending: false }).limit(200);
          if (error) throw failure(503, 'Vacancy list is unavailable. Retry the page.');
          return res.status(200).json({ vacancies: data || [] });
        }

        if (view === 'applications') {
          const page = Math.max(1, Math.min(10000, Number(req.query?.page) || 1));
          const pageSize = Math.max(10, Math.min(100, Number(req.query?.pageSize) || 25));
          const status = text(req.query?.status, 40);
          const vacancyId = text(req.query?.vacancyId, 80);
          const search = text(req.query?.search, 100).replace(/[%_(),]/g, ' ').replace(/\s+/g, ' ').trim();
          let query = client.from('matmove_career_applications')
            .select('id,reference_code,vacancy_id,full_name,email,phone,country,city,years_experience,current_position,education,status,submitted_at,updated_at,cv_file_name,cv_size_bytes', { count: 'exact' })
            .order('submitted_at', { ascending: false });
          if (status && STATUSES.has(status)) query = query.eq('status', status);
          if (vacancyId && /^[0-9a-f-]{36}$/i.test(vacancyId)) query = query.eq('vacancy_id', vacancyId);
          if (search) query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%,reference_code.ilike.%${search}%`);
          const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
          if (error) throw failure(503, 'Candidate applications are unavailable. Retry the page.');
          const vacancyIds = [...new Set((data || []).map(row => row.vacancy_id))];
          let vacancyMap = new Map();
          if (vacancyIds.length) {
            const roles = await client.from('matmove_career_vacancies').select('id,title,slug').in('id', vacancyIds);
            if (roles.error) throw failure(503, 'Vacancy names could not be loaded.');
            vacancyMap = new Map((roles.data || []).map(row => [row.id, row]));
          }
          return res.status(200).json({
            applications: (data || []).map(row => ({ ...row, vacancy: vacancyMap.get(row.vacancy_id) || null })),
            page, pageSize, total: count || 0,
          });
        }

        if (view === 'application') {
          const id = text(req.query?.id, 80);
          if (!/^[0-9a-f-]{36}$/i.test(id)) throw failure(400, 'Select a valid candidate application.');
          const [applicationResult, eventsResult] = await Promise.all([
            client.from('matmove_career_applications').select('*').eq('id', id).maybeSingle(),
            client.from('matmove_career_application_events').select('id,event_type,previous_status,new_status,contact_method,note,created_at,actor_id').eq('application_id', id).order('created_at', { ascending: false }).limit(200),
          ]);
          if (applicationResult.error || eventsResult.error) throw failure(503, 'Candidate details are unavailable. Retry the page.');
          if (!applicationResult.data) throw failure(404, 'Candidate application not found.');
          const role = await client.from('matmove_career_vacancies').select('id,title,location,employment_type').eq('id', applicationResult.data.vacancy_id).maybeSingle();
          if (role.error) throw failure(503, 'Candidate vacancy details are unavailable.');
          return res.status(200).json({ application: { ...safeApplication(applicationResult.data), vacancy: role.data || null }, events: eventsResult.data || [] });
        }

        if (view === 'cv') {
          const id = text(req.query?.id, 80);
          if (!/^[0-9a-f-]{36}$/i.test(id)) throw failure(400, 'Select a valid CV.');
          const { data: application, error } = await client.from('matmove_career_applications')
            .select('cv_storage_path,cv_file_name').eq('id', id).maybeSingle();
          if (error || !application) throw failure(404, 'Candidate CV not found.');
          const storage = client.storage.from('matmove-career-documents');
          const { data, error: signedError } = req.query?.download === '1'
            ? await storage.createSignedUrl(application.cv_storage_path, 60, { download: application.cv_file_name })
            : await storage.createSignedUrl(application.cv_storage_path, 60);
          if (signedError || !data?.signedUrl) throw failure(503, 'A secure CV download link could not be generated.');
          return res.status(200).json({ url: data.signedUrl, fileName: application.cv_file_name, expiresIn: 60 });
        }

        if (view === 'export') {
          const status = text(req.query?.status, 40);
          const vacancyId = text(req.query?.vacancyId, 80);
          const search = text(req.query?.search, 100).replace(/[^a-zA-Z0-9@.+ -]/g, ' ').replace(/\\s+/g, ' ').trim();
          let query = client.from('matmove_career_applications')
            .select('reference_code,full_name,email,phone,country,city,years_experience,current_position,education,motivation,linkedin_url,portfolio_url,status,submitted_at,updated_at,vacancy_id,cv_file_name')
            .order('submitted_at', { ascending: false }).limit(10000);
          if (status && STATUSES.has(status)) query = query.eq('status', status);
          if (vacancyId && /^[0-9a-f-]{36}$/i.test(vacancyId)) query = query.eq('vacancy_id', vacancyId);
          if (search) query = query.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%,reference_code.ilike.%${search}%`);
          const { data, error } = await query;
          if (error) throw failure(503, 'Application export could not be prepared.');
          const ids = [...new Set((data || []).map(row => row.vacancy_id))];
          const roles = ids.length ? await client.from('matmove_career_vacancies').select('id,title').in('id', ids) : { data: [], error: null };
          if (roles.error) throw failure(503, 'Application export could not include vacancy names.');
          const roleMap = new Map((roles.data || []).map(row => [row.id, row.title]));
          return res.status(200).json({ applications: (data || []).map(({ vacancy_id, ...row }) => ({ ...row, position: roleMap.get(vacancy_id) || 'Unknown vacancy' })) });
        }

        throw failure(400, 'Invalid Careers view.');
      }

      const body = parseBody(req);
      const action = text(body.action, 40);
      if (action === 'save_vacancy') {
        const payload = vacancyPayload(body);
        if (!payload.slug) throw failure(400, 'Enter a valid vacancy title.');
        if (payload.status === 'open') payload.published_at = new Date().toISOString();
        payload.updated_by = user.id;
        if (body.id) {
          const id = text(body.id, 80);
          if (!/^[0-9a-f-]{36}$/i.test(id)) throw failure(400, 'Select a valid vacancy.');
          const { data, error } = await client.from('matmove_career_vacancies').update(payload).eq('id', id).select('*').single();
          if (error) mapDatabaseError(error, 'Vacancy could not be updated.');
          return res.status(200).json({ success: true, vacancy: data });
        }
        payload.created_by = user.id;
        const { data, error } = await client.from('matmove_career_vacancies').insert(payload).select('*').single();
        if (error) mapDatabaseError(error, 'Vacancy could not be created.');
        return res.status(201).json({ success: true, vacancy: data });
      }

      if (action === 'update_status') {
        const applicationId = text(body.applicationId, 80);
        const status = text(body.status, 40);
        const note = text(body.note, 3000) || `Application status changed to ${status.replace(/_/g, ' ')}.`;
        if (!/^[0-9a-f-]{36}$/i.test(applicationId) || !STATUSES.has(status)) throw failure(400, 'Select a valid candidate and status.');
        const { data, error } = await client.rpc('matmove_career_admin_update_status', {
          p_actor_id: user.id, p_application_id: applicationId, p_status: status, p_note: note,
        });
        if (error) {
          const message = String(error.message || '');
          if (message.startsWith('CONFLICT:')) throw failure(409, message.replace(/^CONFLICT:\s*/, ''));
          if (message.startsWith('NOT_FOUND:')) throw failure(404, message.replace(/^NOT_FOUND:\s*/, ''));
          if (message.startsWith('FORBIDDEN:')) throw failure(403, message.replace(/^FORBIDDEN:\s*/, ''));
          throw failure(503, 'Candidate status could not be updated.');
        }
        return res.status(200).json({ success: true, result: data });
      }

      if (action === 'add_note' || action === 'log_contact') {
        const applicationId = text(body.applicationId, 80);
        const note = text(body.note, 3000);
        const eventType = action === 'add_note' ? 'note' : 'contact';
        const contactMethod = action === 'log_contact' ? text(body.contactMethod, 20) : null;
        if (!/^[0-9a-f-]{36}$/i.test(applicationId) || note.length < 2) throw failure(400, 'Enter a note for this candidate.');
        if (eventType === 'contact' && !CONTACT_METHODS.has(contactMethod)) throw failure(400, 'Choose how the candidate was contacted.');
        const { data, error } = await client.rpc('matmove_career_admin_add_event', {
          p_actor_id: user.id, p_application_id: applicationId, p_event_type: eventType,
          p_note: note, p_contact_method: contactMethod,
        });
        if (error) {
          const message = String(error.message || '');
          if (message.startsWith('NOT_FOUND:')) throw failure(404, message.replace(/^NOT_FOUND:\s*/, ''));
          if (message.startsWith('FORBIDDEN:')) throw failure(403, message.replace(/^FORBIDDEN:\s*/, ''));
          throw failure(503, 'Candidate note could not be saved.');
        }
        return res.status(200).json({ success: true, result: data });
      }

      throw failure(400, 'Invalid recruitment action.');
    } catch (error) {
      return res.status(error.status || 503).json({
        error: error.status ? error.message : 'The Careers & Recruitment request could not be completed. Please retry.',
      });
    }
  };
}
