const authScreen = document.querySelector('#auth-screen');
const dashboardScreen = document.querySelector('#dashboard-screen');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const authMessage = document.querySelector('#auth-message');
const dashboardContent = document.querySelector('#dashboard-content');
const pageMessage = document.querySelector('#page-message');
const nav = document.querySelector('#main-nav');
let currentUser = null;
let complaints = [];
let users = [];
let activeView = 'overview';

const views = {
  student: [
    { id: 'overview', label: 'Overview', icon: '⌂' },
    { id: 'my-complaints', label: 'My complaints', icon: '▤' },
    { id: 'new-complaint', label: 'New complaint', icon: '+' }
  ],
  staff: [
    { id: 'overview', label: 'Overview', icon: '⌂' },
    { id: 'work-queue', label: 'Work queue', icon: '▤' }
  ],
  admin: [
    { id: 'overview', label: 'Overview', icon: '⌂' },
    { id: 'all-complaints', label: 'All complaints', icon: '▤' },
    { id: 'users', label: 'Manage users', icon: '♙' }
  ]
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function prettyStatus(status) {
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value, includeTime = false) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, includeTime
    ? { dateStyle: 'medium', timeStyle: 'short' }
    : { dateStyle: 'medium' }).format(date);
}

async function api(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'same-origin',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers
      }
    });
  } catch {
    throw new Error('Could not reach the server. Check that the application is running.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && currentUser) showAuth();
    throw new Error(data.error || 'The request could not be completed.');
  }
  return data;
}

function showAuth(message = '') {
  currentUser = null;
  dashboardScreen.hidden = true;
  authScreen.hidden = false;
  authMessage.textContent = message;
  authMessage.classList.remove('success');
}

function showAuthMessage(message, success = false) {
  authMessage.textContent = message;
  authMessage.classList.toggle('success', success);
}

function showPageMessage(message, isError = false) {
  pageMessage.textContent = message;
  pageMessage.classList.toggle('is-visible', Boolean(message));
  pageMessage.classList.toggle('is-error', isError);
}

function setAuthTab(tab) {
  const isRegister = tab === 'register';
  document.querySelectorAll('[data-auth-tab]').forEach((button) => {
    const active = button.dataset.authTab === tab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  loginForm.hidden = isRegister;
  registerForm.hidden = !isRegister;
  document.querySelector('#auth-title').textContent = isRegister ? 'Join your campus' : 'Welcome back';
  document.querySelector('#auth-subtitle').textContent = isRegister
    ? 'Create your student account to get started.'
    : 'Sign in to stay in the loop.';
  showAuthMessage('');
}

function renderShell() {
  authScreen.hidden = true;
  dashboardScreen.hidden = false;
  document.querySelector('#top-avatar').textContent = initials(currentUser.fullName);
  document.querySelector('#top-name').textContent = currentUser.fullName;
  document.querySelector('#sidebar-user').innerHTML = `
    <span class="avatar" aria-hidden="true">${escapeHtml(initials(currentUser.fullName))}</span>
    <span class="sidebar-user-info"><strong>${escapeHtml(currentUser.fullName)}</strong>
    <span>${escapeHtml(currentUser.role)} account</span></span>`;
  document.querySelector('#today-date').textContent = new Intl.DateTimeFormat(undefined, {
    weekday: 'short', month: 'short', day: 'numeric'
  }).format(new Date());
  nav.innerHTML = views[currentUser.role].map((item) => `
    <button class="nav-item${item.id === activeView ? ' is-active' : ''}" type="button" data-view="${item.id}">
      <span class="nav-icon" aria-hidden="true">${item.icon}</span>${item.label}
    </button>`).join('');
  nav.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => renderView(button.dataset.view));
  });
}

function summaryCounts() {
  return complaints.reduce((result, complaint) => {
    result.total += 1;
    if (Object.hasOwn(result, complaint.status)) result[complaint.status] += 1;
    return result;
  }, { total: 0, submitted: 0, in_progress: 0, resolved: 0, rejected: 0 });
}

function statCards(counts) {
  const cards = [
    { label: currentUser.role === 'student' ? 'My concerns' : 'Total complaints', value: counts.total, hint: 'Across your workspace' },
    { label: 'Awaiting attention', value: counts.submitted, hint: 'Recently submitted' },
    { label: 'In progress', value: counts.in_progress, hint: 'Being looked after' },
    { label: 'Resolved', value: counts.resolved, hint: 'Closed with care' }
  ];
  return `<div class="stat-grid">${cards.map((card) => `
    <article class="stat-card"><div class="stat-label">${card.label}</div>
    <div class="stat-value">${card.value}</div><div class="stat-hint">${card.hint}</div></article>`).join('')}</div>`;
}

function welcomeHeading(title, subtitle, action = '') {
  return `<div class="welcome-row"><div><p class="section-kicker">${escapeHtml(currentUser.role)} workspace</p>
    <h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}

function complaintCard(complaint) {
  const history = (complaint.history || []).map((entry) => `
    <div class="history-item"><strong>${escapeHtml(entry.changedBy)}</strong>
      ${entry.remark ? ` — ${escapeHtml(entry.remark)}` : ''}
      ${entry.newStatus ? ` <span class="status-pill status-${escapeHtml(entry.newStatus)}">${escapeHtml(prettyStatus(entry.newStatus))}</span>` : ''}
      <time>${escapeHtml(formatDate(entry.createdAt, true))}</time></div>`).join('');
  const canClaim = currentUser.role === 'staff' && !complaint.assignedTo;
  const canUpdate = (currentUser.role === 'staff' && Number(complaint.assignedTo) === Number(currentUser.id))
    || currentUser.role === 'admin';
  const assignmentControls = currentUser.role === 'admin' ? `
    <label class="sr-only" for="assign-${complaint.id}">Assign ${escapeHtml(complaint.title)}</label>
    <select class="filter-select assignment-select" id="assign-${complaint.id}" data-assignee-select="${complaint.id}">
      <option value="">${complaint.staffName ? `Assigned: ${escapeHtml(complaint.staffName)}` : 'Assign staff...'}</option>
      ${users.filter((user) => user.role === 'staff' && user.isActive).map((user) => `
        <option value="${user.id}">${escapeHtml(user.fullName)}</option>`).join('')}
    </select>` : '';
  const statusControls = canUpdate ? `
    <label class="sr-only" for="status-${complaint.id}">Update status for ${escapeHtml(complaint.title)}</label>
    <select class="filter-select" id="status-${complaint.id}" data-status-select="${complaint.id}">
      <option value="in_progress"${complaint.status === 'in_progress' ? ' selected' : ''}>In progress</option>
      <option value="resolved"${complaint.status === 'resolved' ? ' selected' : ''}>Resolved</option>
      <option value="rejected"${complaint.status === 'rejected' ? ' selected' : ''}>Rejected</option>
    </select>
    <label class="sr-only" for="remark-${complaint.id}">Optional staff remark</label>
    <input class="filter-select" id="remark-${complaint.id}" data-remark="${complaint.id}" maxlength="1000" placeholder="Add a remark...">` : '';

  return `<article class="complaint-card">
    <div class="complaint-card-top"><div>
      <h3>${escapeHtml(complaint.title)}</h3>
      <div class="complaint-meta"><span>#${complaint.id}</span><span>${escapeHtml(complaint.category)}</span>
        <span>${escapeHtml(formatDate(complaint.createdAt))}</span>
        ${currentUser.role !== 'student' ? `<span>From ${escapeHtml(complaint.studentName)}</span>` : ''}
        ${complaint.staffName ? `<span>Assigned to ${escapeHtml(complaint.staffName)}</span>` : ''}
      </div>
    </div><div><span class="status-pill status-${escapeHtml(complaint.status)}">${escapeHtml(prettyStatus(complaint.status))}</span>
      <span class="priority-pill priority-${escapeHtml(complaint.priority)}">${escapeHtml(complaint.priority)} priority</span>
    </div></div>
    <p class="complaint-description">${escapeHtml(complaint.description)}</p>
    ${(history || canClaim || canUpdate || assignmentControls) ? `<div class="complaint-actions">
      ${canClaim ? `<button class="button button-primary button-small" data-claim="${complaint.id}" type="button">Claim complaint</button>` : ''}
      ${assignmentControls}${statusControls}
      ${canUpdate ? `<button class="button button-quiet button-small" data-update="${complaint.id}" type="button">Save update</button>` : ''}
      ${history ? `<div class="history" aria-label="Complaint history">${history}</div>` : ''}
    </div>` : ''}
  </article>`;
}

function complaintPanel(title, description, list, emptyText, id = 'complaint-list') {
  const content = list.length ? list.map(complaintCard).join('') : `
    <div class="empty-state"><span class="empty-icon" aria-hidden="true">✦</span>${emptyText}</div>`;
  return `<section class="panel"><header class="panel-header"><div><h2>${title}</h2><p>${description}</p></div>
    <span class="status-pill">${list.length} ${list.length === 1 ? 'item' : 'items'}</span></header>
    <div class="panel-body"><div class="complaint-list" id="${id}">${content}</div></div></section>`;
}

function complaintForm() {
  return `<section class="panel"><header class="panel-header"><div><h2>Tell us what is going on</h2>
    <p>A clear description helps the right people support you.</p></div></header>
    <div class="panel-body"><form id="complaint-form" class="complaint-form">
      <label class="form-label" for="complaint-title">Short title <span>5–150 characters</span></label>
      <input class="form-control" id="complaint-title" name="title" minlength="5" maxlength="150" placeholder="What needs attention?" required>
      <label class="form-label" for="complaint-category">Category</label>
      <select class="form-control form-select" id="complaint-category" name="category" required>
        <option value="">Choose a category</option>
        ${['Facilities', 'Academics', 'Hostel', 'IT', 'Safety', 'Other'].map((category) => `<option>${category}</option>`).join('')}
      </select>
      <label class="form-label" for="complaint-priority">Priority</label>
      <select class="form-control form-select" id="complaint-priority" name="priority">
        <option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option>
      </select>
      <label class="form-label" for="complaint-description">What happened? <span>10–5,000 characters</span></label>
      <textarea class="form-control form-textarea" id="complaint-description" name="description" minlength="10" maxlength="5000" placeholder="Share the details that will help us understand and respond." required></textarea>
      <button class="button button-primary button-wide" type="submit">Submit complaint <span aria-hidden="true">→</span></button>
    </form></div></section>`;
}

function renderUsersTable() {
  if (!users.length) return '<div class="empty-state">No accounts found.</div>';
  return `<div class="user-table-wrap"><table class="user-table"><thead><tr>
    <th>Account</th><th>Role</th><th>Access</th></tr></thead><tbody>
    ${users.map((user) => `<tr><td><div class="user-name">${escapeHtml(user.fullName)}</div><div class="user-email">${escapeHtml(user.email)}</div></td>
      <td>${user.role === 'admin' ? '<span class="status-pill">Admin</span>' : `
        <label class="sr-only" for="user-role-${user.id}">Role for ${escapeHtml(user.fullName)}</label>
        <select id="user-role-${user.id}" data-role-user="${user.id}">
          <option value="student"${user.role === 'student' ? ' selected' : ''}>Student</option>
          <option value="staff"${user.role === 'staff' ? ' selected' : ''}>Staff</option>
        </select>`}</td>
      <td>${user.role === 'admin' ? '<span class="status-pill status-resolved">Protected</span>' : `
        <button class="button ${user.isActive ? 'button-quiet' : 'button-danger'} button-small" type="button" data-toggle-user="${user.id}" data-active="${user.isActive}">
          ${user.isActive ? 'Active' : 'Disabled'}
        </button>`}</td></tr>`).join('')}
    </tbody></table></div>`;
}

async function refreshData() {
  const complaintData = await api('/api/complaints');
  complaints = complaintData.complaints;
  if (currentUser.role === 'admin') {
    const userData = await api('/api/admin/users');
    users = userData.users;
  }
}

async function renderView(view = activeView) {
  activeView = view;
  showPageMessage('');
  renderShell();
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.view === view);
  });
  const breadcrumb = nav.querySelector(`[data-view="${view}"]`);
  document.querySelector('#page-breadcrumb').textContent = breadcrumb?.textContent.trim() || 'Overview';
  try {
    await refreshData();
  } catch (error) {
    showPageMessage(error.message, true);
    return;
  }

  const counts = summaryCounts();
  const welcome = welcomeHeading(
    `${currentUser.role === 'student' ? 'Hello' : 'Welcome'}, ${escapeHtml(currentUser.fullName.split(' ')[0])}.`,
    currentUser.role === 'student'
      ? 'A better campus starts when we listen to one another.'
      : currentUser.role === 'staff'
        ? 'Here is what could use your care and attention today.'
        : 'Here is a clear view of what is happening across campus.',
    currentUser.role === 'student' ? `<button class="button button-primary" type="button" data-go-view="new-complaint">+ New complaint</button>` : ''
  );

  if (view === 'new-complaint' && currentUser.role === 'student') {
    dashboardContent.innerHTML = `${welcome}<div class="content-grid"><div>${complaintForm()}</div>
      <div>${complaintPanel('Your recent concerns', 'A quick look at what you have shared.', complaints.slice(0, 3), 'No complaints yet. Your voice can help make campus better.')}</div></div>`;
  } else if (view === 'users' && currentUser.role === 'admin') {
    dashboardContent.innerHTML = `${welcome}${statCards(counts)}
      <section class="panel"><header class="panel-header"><div><h2>Campus accounts</h2>
      <p>Manage student and staff access. Administrator accounts are protected.</p></div>
      <span class="status-pill">${users.length} accounts</span></header><div class="panel-body">${renderUsersTable()}</div></section>`;
  } else if (view === 'my-complaints' && currentUser.role === 'student') {
    dashboardContent.innerHTML = `${welcome}${statCards(counts)}
      ${complaintPanel('Your complaints', 'Updates and remarks from your campus team.', complaints, 'Nothing here yet. When you submit a complaint, you can follow its progress here.')}`;
  } else if ((view === 'work-queue' || view === 'all-complaints') && currentUser.role !== 'student') {
    const list = view === 'work-queue'
      ? complaints.filter((item) => !item.assignedTo || Number(item.assignedTo) === Number(currentUser.id))
      : complaints;
    dashboardContent.innerHTML = `${welcome}${statCards(counts)}
      ${complaintPanel(view === 'work-queue' ? 'Available & assigned to you' : 'All campus complaints',
        view === 'work-queue' ? 'Claim an available complaint to take ownership.' : 'Assign a staff member and monitor every status.',
        list, view === 'work-queue' ? 'Your queue is clear. Check back when new concerns come in.' : 'No campus complaints have been submitted yet.')}`;
  } else {
    const list = currentUser.role === 'student'
      ? complaints.slice(0, 4)
      : currentUser.role === 'staff'
        ? complaints.filter((item) => !item.assignedTo || Number(item.assignedTo) === Number(currentUser.id)).slice(0, 4)
        : complaints.slice(0, 5);
    const title = currentUser.role === 'student' ? 'Your recent concerns'
      : currentUser.role === 'staff' ? 'Your work queue' : 'Recent campus concerns';
    dashboardContent.innerHTML = `${welcome}${statCards(counts)}
      ${complaintPanel(title, 'The latest concerns and their progress.', list, 'No complaints to show just yet.')}`;
  }
  bindDashboardActions();
}

function bindDashboardActions() {
  dashboardContent.querySelector('[data-go-view]')?.addEventListener('click', () => renderView('new-complaint'));
  dashboardContent.querySelector('#complaint-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const payload = Object.fromEntries(new FormData(form));
      await api('/api/complaints', { method: 'POST', body: JSON.stringify(payload) });
      await renderView('my-complaints');
      showPageMessage('Your complaint has been submitted. You can follow its progress here.');
    } catch (error) {
      showPageMessage(error.message, true);
      submit.disabled = false;
    }
  });

  dashboardContent.querySelectorAll('[data-claim]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await api(`/api/complaints/${button.dataset.claim}/claim`, { method: 'POST' });
        await renderView(activeView);
        showPageMessage('Complaint claimed and added to your assignments.');
      } catch (error) {
        showPageMessage(error.message, true);
        button.disabled = false;
      }
    });
  });

  dashboardContent.querySelectorAll('[data-update]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.dataset.update;
      button.disabled = true;
      try {
        await api(`/api/complaints/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: dashboardContent.querySelector(`[data-status-select="${id}"]`).value,
            remark: dashboardContent.querySelector(`[data-remark="${id}"]`).value
          })
        });
        await renderView(activeView);
        showPageMessage('Status and complaint history updated.');
      } catch (error) {
        showPageMessage(error.message, true);
        button.disabled = false;
      }
    });
  });

  dashboardContent.querySelectorAll('[data-assignee-select]').forEach((select) => {
    select.addEventListener('change', async () => {
      if (!select.value) return;
      select.disabled = true;
      try {
        await api(`/api/admin/complaints/${select.dataset.assigneeSelect}/assign`, {
          method: 'POST', body: JSON.stringify({ staffId: Number(select.value) })
        });
        await renderView(activeView);
        showPageMessage('Complaint assigned to staff.');
      } catch (error) {
        showPageMessage(error.message, true);
        select.disabled = false;
      }
    });
  });

  dashboardContent.querySelectorAll('[data-role-user]').forEach((select) => {
    select.addEventListener('change', async () => {
      select.disabled = true;
      try {
        await api(`/api/admin/users/${select.dataset.roleUser}`, {
          method: 'PATCH', body: JSON.stringify({ role: select.value })
        });
        await renderView(activeView);
        showPageMessage('User role updated.');
      } catch (error) {
        showPageMessage(error.message, true);
        select.disabled = false;
      }
    });
  });

  dashboardContent.querySelectorAll('[data-toggle-user]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await api(`/api/admin/users/${button.dataset.toggleUser}`, {
          method: 'PATCH', body: JSON.stringify({ isActive: button.dataset.active !== 'true' })
        });
        await renderView(activeView);
        showPageMessage('User access updated.');
      } catch (error) {
        showPageMessage(error.message, true);
        button.disabled = false;
      }
    });
  });
}

document.querySelectorAll('[data-auth-tab]').forEach((button) => {
  button.addEventListener('click', () => setAuthTab(button.dataset.authTab));
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!loginForm.reportValidity()) return;
  const submit = loginForm.querySelector('[type="submit"]');
  submit.disabled = true;
  showAuthMessage('');
  try {
    const credentials = Object.fromEntries(new FormData(loginForm));
    const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(credentials) });
    currentUser = result.user;
    activeView = 'overview';
    await renderView('overview');
  } catch (error) {
    showAuthMessage(error.message);
  } finally {
    submit.disabled = false;
  }
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!registerForm.reportValidity()) return;
  const submit = registerForm.querySelector('[type="submit"]');
  submit.disabled = true;
  showAuthMessage('');
  try {
    const details = Object.fromEntries(new FormData(registerForm));
    const result = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(details) });
    currentUser = result.user;
    activeView = 'overview';
    await renderView('overview');
  } catch (error) {
    showAuthMessage(error.message);
  } finally {
    submit.disabled = false;
  }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' });
    showAuth();
    setAuthTab('login');
  } catch (error) {
    showPageMessage(error.message, true);
  }
});

api('/api/auth/me').then(({ user }) => {
  currentUser = user;
  renderView('overview');
}).catch(() => showAuth());
