(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const currentUser = byId('current-user');
  const appMessage = byId('app-message');
  const itemForm = byId('item-form');
  const filterStatus = byId('filter-status');
  let users = [];
  let items = [];
  let received = [];
  let sent = [];
  let loans = [];
  let selectedUserId = Number(localStorage.getItem('borrowly-user-id')) || null;

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  async function api(url, options) {
    const response = await fetch(url, {
      ...options,
      headers: { ...(options?.body ? { 'Content-Type': 'application/json' } : {}), ...options?.headers }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
    return result;
  }

  function notify(message, kind = '') {
    appMessage.textContent = message;
    appMessage.className = `message ${kind}`;
  }

  function userName(id) {
    return users.find((user) => user.id === Number(id))?.name || 'Community member';
  }

  function activeLoan(itemId) {
    return loans.find((loan) => loan.item_id === itemId && !loan.returned_at);
  }

  function isoAfter(days) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return localDate.toISOString().slice(0, 10);
  }

  function loanAction(loan, isOwner) {
    if (!loan || loan.returned_at) return '';
    if (!isOwner) {
      return loan.return_requested_at
        ? '<span class="badge out">Awaiting owner confirmation</span>'
        : `<button class="secondary" data-report-return="${loan.id}">Report returned</button>`;
    }
    return loan.return_requested_at
      ? `<button class="secondary" data-confirm-return="${loan.id}">Confirm received</button>`
      : '<span class="badge out">On loan</span>';
  }

  async function refresh() {
    if (!selectedUserId) return;
    const [nextItems, nextReceived, nextSent, nextLoans] = await Promise.all([
      api('/api/items'),
      api(`/api/requests?user_id=${selectedUserId}&box=received`),
      api(`/api/requests?user_id=${selectedUserId}&box=sent`),
      api(`/api/loans?user_id=${selectedUserId}`)
    ]);
    items = nextItems;
    received = nextReceived;
    sent = nextSent;
    loans = nextLoans;
    render();
  }

  function renderItems() {
    const requestedItemIds = new Set(sent.filter((request) => request.status === 'pending').map((request) => request.item_id));
    const visible = items.filter((item) => {
      if (filterStatus.value === 'available') return item.is_available;
      if (filterStatus.value === 'out') return !item.is_available;
      return true;
    });
    byId('items-body').innerHTML = visible.map((item) => {
      const loan = activeLoan(item.id);
      let action = '<span>Yours</span>';
      if (item.is_available && item.owner_id !== selectedUserId) {
        action = requestedItemIds.has(item.id)
          ? '<span class="badge out">Requested</span>'
          : `<button class="secondary" data-request="${item.id}">Request</button>`;
      } else if (loan && (loan.borrower_id === selectedUserId || item.owner_id === selectedUserId)) {
        action = loanAction(loan, item.owner_id === selectedUserId) || '<span>—</span>';
      }
      const status = !item.is_available
        ? '<span class="badge out">On loan</span>'
        : '<span class="badge available">Available</span>';
      const borrower = loan ? userName(loan.borrower_id) : '—';
      const due = loan ? escapeHtml(loan.due_date) : '—';
      return `<tr><td><strong>${escapeHtml(item.name)}</strong><br><small>${escapeHtml(item.description)}</small></td>` +
        `<td>${escapeHtml(userName(item.owner_id))}</td><td>${status}</td><td>${escapeHtml(borrower)}</td><td>${due}</td><td>${action}</td></tr>`;
    }).join('');
    byId('items-empty').hidden = visible.length > 0;
  }

  function renderRequests() {
    byId('received-body').innerHTML = received.map((request) => {
      let decision = `<span class="badge ${request.status === 'approved' ? 'available' : request.status === 'pending' ? 'out' : ''}">${escapeHtml(request.status)}</span>`;
      if (request.status === 'pending') {
        decision = `<div class="decision"><input type="date" min="${isoAfter(1)}" value="${isoAfter(7)}" aria-label="Due date for ${escapeHtml(request.item_name)}">` +
          `<button class="secondary" data-approve="${request.id}">Approve</button><button class="secondary danger" data-reject="${request.id}">Decline</button></div>`;
      }
      return `<tr><td>${escapeHtml(request.item_name)}</td><td>${escapeHtml(request.borrower_name)}</td><td>${decision}</td></tr>`;
    }).join('');
    byId('received-empty').hidden = received.length > 0;
    byId('sent-body').innerHTML = sent.map((request) =>
      `<tr><td>${escapeHtml(request.item_name)}</td><td><span class="badge ${request.status === 'approved' ? 'available' : request.status === 'pending' ? 'out' : ''}">${escapeHtml(request.status)}</span></td></tr>`
    ).join('');
    byId('sent-empty').hidden = sent.length > 0;
  }

  function renderLoans() {
    byId('loans-body').innerHTML = loans.map((loan) => {
      const isBorrower = loan.borrower_id === selectedUserId;
      const role = isBorrower ? 'Borrower' : 'Owner';
      const isActive = !loan.returned_at;
      const status = isActive && loan.overdue
        ? '<span class="badge overdue">Overdue</span>'
        : isActive ? '<span class="badge out">Active</span>' : '<span class="badge available">Returned</span>';
      const action = loanAction(loan, !isBorrower);
      return `<tr><td>${escapeHtml(loan.item_name)}</td><td>${role}</td><td>${escapeHtml(loan.due_date)}</td><td>${status}</td><td>${action}</td></tr>`;
    }).join('');
    byId('loans-empty').hidden = loans.length > 0;
  }

  function render() {
    renderItems();
    renderRequests();
    renderLoans();
  }

  async function loadUsers() {
    users = await api('/api/users');
    if (!users.length) throw new Error('No demo users are available. Check the database setup.');
    if (!users.some((user) => user.id === selectedUserId)) selectedUserId = users[0].id;
    currentUser.innerHTML = users.map((user) => `<option value="${user.id}">${escapeHtml(user.name)}</option>`).join('');
    currentUser.value = String(selectedUserId);
    localStorage.setItem('borrowly-user-id', String(selectedUserId));
  }

  itemForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = byId('item-name').value.trim();
    const category = byId('item-category').value.trim();
    const description = byId('item-description').value.trim();
    try {
      await api('/api/items', {
        method: 'POST',
        body: JSON.stringify({ name, category, description, owner_id: selectedUserId })
      });
      itemForm.reset();
      notify(`Added “${name}” to the community items.`, 'success');
      await refresh();
    } catch (error) { notify(error.message, 'error'); }
  });

  currentUser.addEventListener('change', async () => {
    selectedUserId = Number(currentUser.value);
    localStorage.setItem('borrowly-user-id', String(selectedUserId));
    notify('');
    try { await refresh(); } catch (error) { notify(error.message, 'error'); }
  });
  filterStatus.addEventListener('change', renderItems);

  document.body.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-request],button[data-approve],button[data-reject],button[data-report-return],button[data-confirm-return]');
    if (!button) return;
    button.disabled = true;
    try {
      if (button.dataset.request) {
        await api(`/api/items/${button.dataset.request}/requests`, { method: 'POST', body: JSON.stringify({ user_id: selectedUserId }) });
        notify('Request sent to the item owner.', 'success');
      } else if (button.dataset.approve) {
        const dueDate = button.parentElement.querySelector('input').value;
        await api(`/api/requests/${button.dataset.approve}/approve`, {
          method: 'PATCH', body: JSON.stringify({ user_id: selectedUserId, due_date: dueDate })
        });
        notify('Request approved. The loan is now active.', 'success');
      } else if (button.dataset.reject) {
        await api(`/api/requests/${button.dataset.reject}/reject`, {
          method: 'PATCH', body: JSON.stringify({ user_id: selectedUserId })
        });
        notify('Request declined.', 'success');
      } else if (button.dataset.reportReturn) {
        await api(`/api/loans/${button.dataset.reportReturn}/return`, {
          method: 'PATCH', body: JSON.stringify({ user_id: selectedUserId })
        });
        notify('Return reported', 'success');
      } else if (button.dataset.confirmReturn) {
        await api(`/api/loans/${button.dataset.confirmReturn}/confirm-return`, {
          method: 'PATCH', body: JSON.stringify({ user_id: selectedUserId })
        });
        notify('Return confirmed', 'success');
      }
      await refresh();
    } catch (error) {
      notify(error.message, 'error');
      button.disabled = false;
    }
  });

  (async () => {
    try {
      await loadUsers();
      await refresh();
    } catch (error) {
      notify(`${error.message}. Start the app with “make run”.`, 'error');
    }
  })();
})();
