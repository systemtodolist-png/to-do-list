const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

export async function onRequestPost({ request, env }) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'เซิร์ฟเวอร์ยังตั้งค่า Supabase ไม่ครบ' }, 503);
  }
  const authorization = request.headers.get('Authorization') || '';
  if (!authorization.startsWith('Bearer ')) return json({ error: 'กรุณาเข้าสู่ระบบใหม่' }, 401);

  const callerResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: authorization }
  });
  if (!callerResponse.ok) return json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' }, 401);
  const caller = await callerResponse.json();

  const roleResponse = await fetch(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=role`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
  });
  const roleRows = roleResponse.ok ? await roleResponse.json() : [];
  if (roleRows[0]?.role !== 'boss') return json({ error: 'เฉพาะหัวหน้าเท่านั้นที่สร้างบัญชีได้' }, 403);

  let input;
  try { input = await request.json(); } catch { return json({ error: 'ข้อมูลไม่ถูกต้อง' }, 400); }
  const displayName = String(input.display_name || '').trim();
  const username = String(input.username || '').trim().toLowerCase();
  const password = String(input.password || '');
  if (displayName.length < 2 || displayName.length > 80) return json({ error: 'กรุณากรอกชื่อพนักงาน 2–80 ตัวอักษร' }, 400);
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return json({ error: 'ชื่อผู้ใช้ต้องมี 3–32 ตัว ใช้ a-z, 0-9, จุด, ขีดกลาง หรือขีดล่าง' }, 400);
  if (password.length < 10 || password.length > 128) return json({ error: 'รหัสผ่านต้องมี 10–128 ตัวอักษร' }, 400);

  const email = `${username}@taskdesk.invalid`;
  const createResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { username } })
  });
  const created = await createResponse.json().catch(() => ({}));
  if (!createResponse.ok) {
    const message = String(created.msg || created.message || created.error_description || '');
    if (/already|exists|registered/i.test(message)) return json({ error: 'ชื่อนี้ถูกใช้แล้ว กรุณาเลือกชื่อผู้ใช้อื่น' }, 409);
    return json({ error: 'สร้างบัญชีไม่ได้ กรุณาตรวจสอบรหัสผ่านและลองใหม่' }, 400);
  }

  const profileResponse = await fetch(`${env.SUPABASE_URL}/rest/v1/profiles`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ id: created.id, username, display_name: displayName, role: 'employee' })
  });
  if (!profileResponse.ok) {
    await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${created.id}`, {
      method: 'DELETE',
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }
    });
    return json({ error: 'สร้างโปรไฟล์ไม่สำเร็จ บัญชีที่สร้างไว้ถูกยกเลิกแล้ว' }, 500);
  }
  return json({ ok: true, username });
}
