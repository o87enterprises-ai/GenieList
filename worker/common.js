// What the Worker's routes share: replies, who is asking, and the database with the service role.
export const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });

export async function db(env, f, path, init = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await f(env.SUPABASE_URL + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json', ...init.headers },
  });
  if (!r.ok) throw new Error(`Database ${r.status}`);
  // a write answers with nothing unless its rows were asked for
  return !init.method || init.headers?.prefer?.includes('return=representation') ? r.json() : null;
}

export async function signedIn(request, env, f) {
  const authorization = request.headers.get('authorization') || '';
  if (!authorization.startsWith('Bearer ')) return null;
  const r = await f(env.SUPABASE_URL + '/auth/v1/user', { headers: { apikey: env.SUPABASE_ANON_KEY, authorization } });
  if (!r.ok) return null;
  const user = await r.json();
  return typeof user?.id === 'string' ? user : null;
}
