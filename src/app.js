import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ตั้งค่า URL และ anon key จาก Supabase ก่อนใช้งานจริง
const SUPABASE_URL = 'https://keouxozbldubrddqrgog.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imtlb3V4b3pibGR1YnJkZHFyZ29nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgzNTAyNDksImV4cCI6MjExMzkyNjI0OX0.qlIlKRemtXfxMOT2aMgUlzAEXS68rcjZfLC_t4iO_uo';
const LOGIN_DOMAIN = 'taskdesk.invalid';
const app = document.querySelector('#app');
const configured = !SUPABASE_URL.startsWith('ใส่_') && !SUPABASE_ANON_KEY.startsWith('ใส่_');
let supabase;
let currentProfile;
let currentUser;

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const dateText = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : 'ไม่กำหนดวัน';
const assignedDateText = (value) => value ? new Date(value).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }) : 'ไม่ทราบวันที่';
const isTaskLate = (task) => { if (task.dismissed_at || !task.due_date) return false; const today = new Date(); const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`; return task.due_date < todayText; };

function showSetup() {
  app.innerHTML = `<section class="setup-card"><div class="brand-mark">✓</div><p class="eyebrow">TASK DESK · ระบบจัดการงาน</p><h1>ตั้งค่าระบบก่อนเริ่มใช้งาน</h1><p class="muted">เพิ่ม Supabase URL และ anon key ในไฟล์ <code>src/app.js</code> แล้วตั้งค่าฐานข้อมูลตามคู่มือใน <code>README.md</code></p><div class="setup-steps"><span>1</span><p>สร้างโปรเจกต์ Supabase</p><span>2</span><p>รันไฟล์ <code>supabase-schema.sql</code></p><span>3</span><p>ใส่ URL และ anon key ในไฟล์แอป</p></div></section>`;
}

function showLogin(message = '') {
  app.innerHTML = `<section class="login-layout"><div class="intro-panel"><div class="brand-mark light">✓</div><p class="eyebrow">TASK DESK</p><h1>งานชัดเจน<br>ทุกวันทำงาน</h1><p>พื้นที่รวมงานของทีม<br>ดูงานที่ได้รับมอบหมายได้ในที่เดียว</p><div class="intro-foot">ระบบจัดการงานภายในทีม</div></div><div class="login-panel"><div class="login-box"><p class="eyebrow">ยินดีต้อนรับ</p><h2>เข้าสู่ระบบ</h2><p class="muted">ใช้บัญชีที่หัวหน้าสร้างให้</p>${message ? `<div class="notice error">${escapeHtml(message)}</div>` : ''}<form id="login-form"><label>ชื่อผู้ใช้<input name="username" type="text" autocomplete="username" placeholder="เช่น somchai01" required /></label><label>รหัสผ่าน<input name="password" type="password" autocomplete="current-password" placeholder="กรอกรหัสผ่าน" required /></label><button class="button primary full" type="submit">เข้าสู่ระบบ <span>→</span></button></form><p class="tiny muted">หากเข้าสู่ระบบไม่ได้ กรุณาติดต่อหัวหน้า</p></div></div></section>`;
  document.querySelector('#login-form').addEventListener('submit', login);
}

async function login(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button = event.currentTarget.querySelector('button');
  button.disabled = true; button.textContent = 'กำลังเข้าสู่ระบบ…';
  const username = String(form.get('username') || '').trim().toLowerCase();
  const { error } = await supabase.auth.signInWithPassword({ email: username + '@' + LOGIN_DOMAIN, password: form.get('password') });
  if (error) { showLogin('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'); return; }
  await startSession();
}

async function logout() {
  await supabase.auth.signOut();
  currentProfile = null; currentUser = null;
  showLogin();
}

async function startSession() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return showLogin();
  const { data: profile, error } = await supabase.from('profiles').select('id, display_name, role').eq('id', user.id).single();
  if (error || !profile) { await supabase.auth.signOut(); return showLogin('ยังไม่มีข้อมูลสิทธิ์ผู้ใช้ กรุณาติดต่อหัวหน้า'); }
  currentUser = user; currentProfile = profile;
  window.onhashchange = () => {
    if (currentProfile?.role === 'boss') renderBoss(location.hash.slice(1) || 'dashboard');
    else renderEmployee();
  };
  if (profile.role === 'boss') await renderBoss(location.hash.slice(1) || 'dashboard'); else await renderEmployee();
}

function shell(content, active = 'tasks') {
  const boss = currentProfile.role === 'boss';
  return `<div class="workspace"><aside class="sidebar"><a class="brand" href="#"><span class="brand-mark">✓</span><span>Task<span class="brand-soft">Desk</span><small>ระบบจัดการงาน</small></span></a><div class="nav-label">เมนู</div>${boss ? `<a class="nav-item ${active === 'dashboard' ? 'active' : ''}" href="#dashboard"><span class="nav-icon">▦</span>แดชบอร์ด</a>` : ''}<a class="nav-item ${active === 'tasks' ? 'active' : ''}" href="#tasks"><span class="nav-icon">▤</span>${boss ? 'งานทั้งหมด' : 'งานของฉัน'}</a>${boss ? `<a class="nav-item ${active === 'history' ? 'active' : ''}" href="#history"><span class="nav-icon">◷</span>งานที่ปิดแล้ว</a>` : ''}<div class="sidebar-bottom"><div class="profile-mini"><div class="avatar">${escapeHtml(currentProfile.display_name?.slice(0, 1) || 'U')}</div><div><strong>${escapeHtml(currentProfile.display_name || 'ผู้ใช้')}</strong><small>${boss ? 'หัวหน้า' : 'พนักงาน'}</small></div></div><button id="logout" class="logout-button">ออกจากระบบ <span>↗</span></button></div></aside><main class="main-content"><header class="topbar"><div class="mobile-brand">TaskDesk</div><span class="today">${new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><div class="top-profile"><span class="online-dot"></span>${escapeHtml(currentProfile.display_name || 'ผู้ใช้')}</div></header><div class="page-content">${content}</div></main></div>`;
}

function bindLogout() { document.querySelector('#logout')?.addEventListener('click', logout); }

async function renderEmployee() {
  const { data: tasks = [], error } = await supabase.from('tasks').select('id, title, description, due_date, created_at').is('dismissed_at', null).order('due_date', { ascending: true, nullsFirst: false });
  const body = error ? `<div class="notice error">โหลดรายการงานไม่สำเร็จ กรุณาลองใหม่</div>` : tasks.length ? `<div class="task-grid">${tasks.map((task) => `<article class="task-card"><div class="task-card-top"><span class="status-pill"><i></i>กำลังดำเนินการ</span>${task.due_date ? `<span class="due-label">กำหนด ${dateText(task.due_date)}</span>` : ''}</div><h3>${escapeHtml(task.title)}</h3><p>${escapeHtml(task.description || 'ไม่มีรายละเอียดเพิ่มเติม')}</p><div class="task-card-bottom"><span class="created-label">มอบหมายเมื่อ ${assignedDateText(task.created_at)}</span><span class="task-symbol">↗</span></div></article>`).join('')}</div>` : `<div class="empty-state"><div class="empty-icon">✓</div><h3>ไม่มีงานที่ยังเปิดอยู่</h3><p>เมื่อมีงานใหม่ หัวหน้าจะมอบหมายให้คุณที่นี่</p></div>`;
  app.innerHTML = shell(`<section class="page-heading"><div><p class="eyebrow">พื้นที่ทำงาน</p><h1>งานของฉัน</h1><p class="muted">รายการงานที่หัวหน้ามอบหมายให้คุณ</p></div><div class="count-card"><span>งานที่ยังเปิดอยู่</span><strong>${error ? '—' : tasks.length}</strong></div></section>${body}`);
  bindLogout();
}

async function renderBoss(view = 'tasks', message = '') {
  if (!['dashboard', 'tasks', 'history'].includes(view)) view = 'dashboard';
  const dashboard = view === 'dashboard';
  const dismissed = view === 'history';
  let tasksQuery = supabase.from('tasks').select('id, task_number, title, description, due_date, created_at, dismissed_at, assigned_to').order(dismissed ? 'dismissed_at' : 'created_at', { ascending: false });
  if (dismissed) tasksQuery = tasksQuery.not('dismissed_at', 'is', null);
  else if (!dashboard) tasksQuery = tasksQuery.is('dismissed_at', null);
  const [{ data: tasks = [], error }, { data: employees = [] }] = await Promise.all([
    tasksQuery,
    supabase.from('profiles').select('id, display_name').eq('role', 'employee').order('display_name')
  ]);
  const people = new Map((employees || []).map((person) => [person.id, person.display_name]));
  const statusCounts = dashboard ? {
    open: (tasks || []).filter((task) => !task.dismissed_at && !isTaskLate(task)).length,
    late: (tasks || []).filter((task) => isTaskLate(task)).length,
    closed: (tasks || []).filter((task) => Boolean(task.dismissed_at)).length
  } : null;
  const assignments = dashboard ? `<section class="task-section"><div class="section-heading"><h2>งานที่มอบหมายตามพนักงาน</h2><span>${employees.length} คน</span></div><div class="dashboard-filters"><label>ค้นหารหัสงาน<input id="dashboard-search" type="search" placeholder="กรอกรหัสงาน" /></label><label>พนักงาน<select id="dashboard-employee"><option value="">พนักงานทุกคน</option>${employees.map((person) => `<option value="${person.id}">${escapeHtml(person.display_name)}</option>`).join('')}</select></label><label>สถานะ<select id="dashboard-status"><option value="">ทุกสถานะ</option><option value="open">กำลังดำเนินการ</option><option value="late">เลยกำหนด</option><option value="closed">ปิดงานแล้ว</option></select></label></div>${employees.length ? `<div class="boss-task-list">${employees.map((person) => {
    const assignedTasks = (tasks || []).filter((task) => task.assigned_to === person.id);
    return `<article class="boss-task dashboard-person" data-person-id="${person.id}"><div class="boss-task-main"><div class="task-card-top"><span class="assigned-label"><span class="tiny-avatar">${escapeHtml(person.display_name.slice(0, 1))}</span>${escapeHtml(person.display_name)}</span><span class="status-pill"><i></i>${assignedTasks.filter((task) => !task.dismissed_at).length} งานค้าง</span></div>${assignedTasks.length ? assignedTasks.map((task) => `<div class="dashboard-assignment" data-task-number="${String(task.task_number).padStart(5, '0')}" data-task-status="${task.dismissed_at ? 'closed' : isTaskLate(task) ? 'late' : 'open'}"><span class="task-code">${String(task.task_number).padStart(5, '0')}</span><div class="dashboard-task-details"><strong>${escapeHtml(task.title)}</strong><p>${escapeHtml(task.description || 'ไม่มีรายละเอียดเพิ่มเติม')}</p><span class="created-label">มอบหมายเมื่อ ${assignedDateText(task.created_at)}</span><span class="created-label">${task.due_date ? `กำหนด ${dateText(task.due_date)}` : 'ไม่กำหนดวันครบกำหนด'}</span></div><span class="status-pill ${task.dismissed_at ? 'closed' : isTaskLate(task) ? 'late' : ''}"><i></i>${task.dismissed_at ? 'ปิดงานแล้ว' : isTaskLate(task) ? 'เลยกำหนด' : 'กำลังดำเนินการ'}</span></div>`).join('') : `<p class="dashboard-no-task">ยังไม่มีงานที่มอบหมาย</p>`}</div></article>`;
  }).join('')}</div>` : `<div class="empty-state"><h3>ยังไม่มีพนักงาน</h3><p>สร้างบัญชีพนักงานเพื่อเริ่มมอบหมายงาน</p></div>`}</section>` : '';
  const rows = (tasks || []).map((task) => `<article class="boss-task task-list-item" data-task-number="${String(task.task_number).padStart(5, '0')}" data-person-id="${task.assigned_to}" data-task-status="${dismissed ? 'closed' : isTaskLate(task) ? 'late' : 'open'}">${dismissed ? `<label class="closed-task-select"><input type="checkbox" class="closed-task-checkbox" value="${task.id}" aria-label="เลือกงาน ${String(task.task_number).padStart(5, '0')}" /></label>` : ''}<div class="boss-task-main"><div class="task-card-top"><span class="status-pill ${dismissed ? 'closed' : isTaskLate(task) ? 'late' : ''}"><i></i>${dismissed ? 'ปิดงานแล้ว' : isTaskLate(task) ? 'เลยกำหนด' : 'กำลังดำเนินการ'}</span><span class="assigned-label"><span class="tiny-avatar">${escapeHtml((people.get(task.assigned_to) || '?').slice(0, 1))}</span>${escapeHtml(people.get(task.assigned_to) || 'ไม่พบชื่อพนักงาน')}</span></div><h3><span class="task-code">${String(task.task_number).padStart(5, '0')}</span> ${escapeHtml(task.title)}</h3><p>${escapeHtml(task.description || 'ไม่มีรายละเอียดเพิ่มเติม')}</p><div class="task-card-bottom"><span class="created-label">มอบหมายเมื่อ ${assignedDateText(task.created_at)}</span><span class="created-label">${task.due_date ? `กำหนด ${dateText(task.due_date)}` : 'ไม่กำหนดวัน'}</span>${dismissed ? `<span class="created-label">ปิดเมื่อ ${new Date(task.dismissed_at).toLocaleDateString('th-TH')}</span>` : ''}</div></div>${dismissed ? '' : `<button class="button dismiss-button" data-dismiss="${task.id}">ปิดงาน <span>✓</span></button>`}</article>`).join('');
  const taskBody = error ? `<div class="notice error">โหลดรายการงานไม่สำเร็จ กรุณาลองใหม่</div>` : tasks.length ? `<div class="boss-task-list">${rows}</div>` : `<div class="empty-state"><div class="empty-icon">${dismissed ? '◷' : '+'}</div><h3>${dismissed ? 'ยังไม่มีงานที่ปิดแล้ว' : 'ยังไม่มีงานที่มอบหมาย'}</h3><p>${dismissed ? 'งานที่หัวหน้าปิดจะปรากฏในหน้านี้' : 'สร้างงานแรกเพื่อเริ่มมอบหมายงานให้ทีม'}</p></div>`;
  const taskFilters = !dashboard && !dismissed ? `<div class="dashboard-filters"><label>ค้นหารหัสงาน<input id="task-search" type="search" placeholder="กรอกรหัสงาน" /></label><label>พนักงาน<select id="task-employee"><option value="">พนักงานทุกคน</option>${employees.map((person) => `<option value="${person.id}">${escapeHtml(person.display_name)}</option>`).join('')}</select></label><label>สถานะ<select id="task-status"><option value="">ทุกสถานะ</option><option value="open">กำลังดำเนินการ</option><option value="late">เลยกำหนด</option></select></label></div>` : '';
  const historyControls = dismissed && tasks.length ? `<div class="closed-task-actions"><button id="select-all-closed" class="button select-all-button" type="button">เลือกทั้งหมด</button><button id="delete-selected-closed" class="button delete-selected-button" type="button" disabled>ลบงานที่เลือก</button></div>` : '';
  const createUserPanel = !dismissed ? `<section class="panel create-panel user-create-panel"><div class="panel-heading"><div><span class="panel-icon">♙</span><div><h2>สร้างบัญชีพนักงาน</h2><p>กำหนดบัญชีให้พนักงาน แล้วแจ้งข้อมูลเข้าสู่ระบบด้วยตนเอง</p></div></div></div><form id="create-user-form" class="create-form user-form"><label>ชื่อพนักงาน<input name="display_name" maxlength="80" placeholder="ชื่อและนามสกุล" required /></label><label>ชื่อผู้ใช้<input name="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9._-]+" placeholder="เช่น somchai01" required /></label><label>รหัสผ่าน<input name="password" type="password" minlength="10" autocomplete="new-password" placeholder="อย่างน้อย 10 ตัวอักษร" required /></label><button class="button primary create-button" type="submit">สร้างบัญชี <span>→</span></button></form><p class="demo-note">หลังสร้างบัญชี ให้นำชื่อผู้ใช้และรหัสผ่านไปแจ้งพนักงานด้วยตนเอง</p></section>` : '';
  const form = !dismissed ? `<section class="panel create-panel"><div class="panel-heading"><div><span class="panel-icon">＋</span><div><h2>สร้างงานใหม่</h2><p>มอบหมายงานให้พนักงานหนึ่งคน</p></div></div></div><form id="create-form" class="create-form"><label>ชื่องาน<input name="title" maxlength="120" placeholder="เช่น เตรียมรายงานประจำสัปดาห์" required /></label><label>มอบหมายให้<select name="assigned_to" required><option value="">เลือกพนักงาน</option>${employees.map((person) => `<option value="${person.id}">${escapeHtml(person.display_name)}</option>`).join('')}</select></label><label class="description-field">รายละเอียด<textarea name="description" rows="2" placeholder="อธิบายสิ่งที่ต้องทำ (ไม่บังคับ)"></textarea></label><label>วันครบกำหนด<input name="due_date" type="date" /></label><button class="button primary create-button" type="submit">สร้างและมอบหมาย <span>→</span></button></form></section>` : '';
  const countCards = dashboard ? `<div class="status-counts"><div class="count-card"><span>งานที่ยังเปิดอยู่</span><strong>${error ? '—' : statusCounts.open}</strong></div><div class="count-card late-count"><span>เลยกำหนด</span><strong>${error ? '—' : statusCounts.late}</strong></div><div class="count-card closed-count"><span>ปิดงานแล้ว</span><strong>${error ? '—' : statusCounts.closed}</strong></div></div>` : `<div class="count-card"><span>${dismissed ? 'ปิดแล้ว' : 'งานที่ยังเปิดอยู่'}</span><strong>${error ? '—' : tasks.length}</strong></div>`;
  app.innerHTML = shell(`<section class="page-heading"><div><p class="eyebrow">พื้นที่หัวหน้า</p><h1>${dashboard ? 'แดชบอร์ด' : dismissed ? 'งานที่ปิดแล้ว' : 'งานทั้งหมด'}</h1><p class="muted">${dashboard ? 'ภาพรวมงานที่มอบหมายให้พนักงาน' : dismissed ? 'ประวัติงานที่หัวหน้าปิดแล้ว' : 'มอบหมายและติดตามงานของทีม'}</p></div>${countCards}</section>${message ? `<div class="notice success">${escapeHtml(message)}</div>` : ''}${assignments}${dashboard ? '' : `${createUserPanel}${form}<section class="task-section"><div class="section-heading"><h2>${dismissed ? 'ประวัติรายการ' : 'รายการงานที่ยังเปิดอยู่'}</h2><span>${tasks.length} รายการ</span></div>${taskFilters}${historyControls}${taskBody}${taskFilters ? '<div id="task-filter-empty" class="dashboard-no-task" hidden>ไม่พบงานที่ตรงกับตัวกรอง</div>' : ''}</section>`}`, view);
  bindLogout();
  document.querySelector('#create-form')?.addEventListener('submit', createTask);
  document.querySelector('#create-user-form')?.addEventListener('submit', createEmployee);
  document.querySelectorAll('[data-dismiss]').forEach((button) => button.addEventListener('click', () => dismissTask(button.dataset.dismiss)));
  if (dashboard) {
    const search = document.querySelector('#dashboard-search');
    const employeeFilter = document.querySelector('#dashboard-employee');
    const statusFilter = document.querySelector('#dashboard-status');
    const filterAssignments = () => {
      const query = search.value.trim().toLowerCase();
      document.querySelectorAll('.dashboard-assignment').forEach((assignment) => {
        const matchesId = !query || assignment.dataset.taskNumber.includes(query);
        const matchesEmployee = !employeeFilter.value || assignment.closest('.dashboard-person').dataset.personId === employeeFilter.value;
        const matchesStatus = !statusFilter.value || assignment.dataset.taskStatus === statusFilter.value;
        assignment.hidden = !(matchesId && matchesEmployee && matchesStatus);
      });
      document.querySelectorAll('.dashboard-person').forEach((person) => {
        const hasVisibleTasks = person.querySelector('.dashboard-assignment:not([hidden])');
        person.hidden = Boolean((employeeFilter.value && person.dataset.personId !== employeeFilter.value) || (query || statusFilter.value) && !hasVisibleTasks);
      });
    };
    search.addEventListener('input', filterAssignments);
    employeeFilter.addEventListener('change', filterAssignments);
    statusFilter.addEventListener('change', filterAssignments);
  }
  if (!dashboard && !dismissed) {
    const search = document.querySelector('#task-search');
    const employeeFilter = document.querySelector('#task-employee');
    const statusFilter = document.querySelector('#task-status');
    const noResults = document.querySelector('#task-filter-empty');
    const filterTasks = () => {
      const query = search.value.trim().toLowerCase();
      let visibleCount = 0;
      document.querySelectorAll('.task-list-item').forEach((task) => {
        const matchesId = !query || task.dataset.taskNumber.includes(query);
        const matchesEmployee = !employeeFilter.value || task.dataset.personId === employeeFilter.value;
        const matchesStatus = !statusFilter.value || task.dataset.taskStatus === statusFilter.value;
        task.hidden = !(matchesId && matchesEmployee && matchesStatus);
        if (!task.hidden) visibleCount += 1;
      });
      noResults.hidden = visibleCount > 0 || !tasks.length;
    };
    search.addEventListener('input', filterTasks);
    employeeFilter.addEventListener('change', filterTasks);
    statusFilter.addEventListener('change', filterTasks);
  }
  if (dismissed) {
    const checkboxes = [...document.querySelectorAll('.closed-task-checkbox')];
    const selectAll = document.querySelector('#select-all-closed');
    const deleteSelected = document.querySelector('#delete-selected-closed');
    const updateSelection = () => {
      const selectedCount = checkboxes.filter((checkbox) => checkbox.checked).length;
      deleteSelected.disabled = selectedCount === 0;
      selectAll.textContent = selectedCount === checkboxes.length ? 'ยกเลิกเลือกทั้งหมด' : 'เลือกทั้งหมด';
    };
    selectAll?.addEventListener('click', () => {
      const shouldSelect = checkboxes.some((checkbox) => !checkbox.checked);
      checkboxes.forEach((checkbox) => { checkbox.checked = shouldSelect; });
      updateSelection();
    });
    checkboxes.forEach((checkbox) => checkbox.addEventListener('change', updateSelection));
    deleteSelected?.addEventListener('click', async () => {
      const selectedIds = checkboxes.filter((checkbox) => checkbox.checked).map((checkbox) => checkbox.value);
      if (!selectedIds.length || !window.confirm(`ยืนยันลบงานที่ปิดแล้ว ${selectedIds.length} รายการหรือไม่?`)) return;
      deleteSelected.disabled = true;
      deleteSelected.textContent = 'กำลังลบ…';
      const { error: deleteError } = await supabase.from('tasks').delete().in('id', selectedIds).not('dismissed_at', 'is', null);
      await renderBoss('history', deleteError ? `ลบงานไม่สำเร็จ (${deleteError.code || 'DB'}): ${deleteError.message}` : `ลบงานที่เลือก ${selectedIds.length} รายการแล้ว`);
    });
  }
}

async function createTask(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button = event.currentTarget.querySelector('button'); button.disabled = true; button.textContent = 'กำลังบันทึก…';
  const payload = { title: form.get('title').trim(), description: form.get('description').trim() || null, assigned_to: form.get('assigned_to'), due_date: form.get('due_date') || null, created_by: currentUser.id };
  const { error } = await supabase.from('tasks').insert(payload);
  await renderBoss('tasks', error ? 'สร้างงานไม่สำเร็จ กรุณาตรวจสอบการตั้งค่าฐานข้อมูล' : 'สร้างงานและมอบหมายเรียบร้อยแล้ว');
}

async function createEmployee(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const button = event.currentTarget.querySelector('button');
  const payload = { display_name: form.get('display_name').trim(), username: form.get('username').trim().toLowerCase(), password: form.get('password'), role: 'employee' };
  button.disabled = true; button.textContent = 'กำลังสร้างบัญชี…';
  const { data: { session } } = await supabase.auth.getSession();
  let response;
  try { response = await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(payload) }); }
  catch { await renderBoss('tasks', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่'); return; }
  let result = {};
  try { result = await response.json(); } catch {}
  await renderBoss('tasks', response.ok ? `สร้างบัญชี ${payload.username} เรียบร้อยแล้ว` : (result.error || 'สร้างบัญชีไม่สำเร็จ กรุณาลองใหม่'));
}
async function dismissTask(id) {
  const { error } = await supabase.from('tasks').update({ dismissed_at: new Date().toISOString() }).eq('id', id);
  await renderBoss('tasks', error ? 'ปิดงานไม่สำเร็จ กรุณาลองใหม่' : 'ปิดงานเรียบร้อยแล้ว');
}

if (!configured) showSetup();
else {
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  supabase.auth.onAuthStateChange((_event, session) => { if (!session) showLogin(); });
  startSession();
}

