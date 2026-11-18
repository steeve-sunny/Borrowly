(function () {
  'use strict';

  const STORAGE_KEY = 'borrowing-system-v1';

  // ---------- State ----------

  // items:  [{ id, name, category }]
  // loans:  [{ id, itemId, borrower, borrowedOn, dueOn, returnedOn }]
  let state = load();

  // ---------- Storage ----------

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return seed();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.items) || !Array.isArray(parsed.loans)) return seed();
      return parsed;
    } catch (err) {
      return seed();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      showMessage(itemMessage, 'Could not save to this browser.', 'error');
    }
  }

  function seed() {
    return {
      items: [
        { id: uid(), name: 'Projector 1', category: 'AV equipment' },
        { id: uid(), name: 'Laptop A', category: 'Computing' },
        { id: uid(), name: 'Camera Kit', category: 'Media' }
      ],
      loans: []
    };
  }

  // ---------- Helpers ----------

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function todayISO() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function isValidISODate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + 'T00:00:00');
    return !isNaN(d) && d.toISOString().slice(0, 10) === value;
  }

  function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function activeLoanFor(itemId) {
    return state.loans.find((l) => l.itemId === itemId && !l.returnedOn) || null;
  }

  function isOverdue(loan) {
    return !loan.returnedOn && loan.dueOn < todayISO();
  }

  function showMessage(el, text, kind) {
    el.textContent = text;
    el.className = 'message ' + (kind || '');
  }

  function setInvalid(input, invalid) {
    input.setAttribute('aria-invalid', invalid ? 'true' : 'false');
  }

  // ---------- DOM references ----------

  const itemForm = document.getElementById('item-form');
  const itemName = document.getElementById('item-name');
  const itemCategory = document.getElementById('item-category');
  const itemMessage = document.getElementById('item-message');

  const loanForm = document.getElementById('loan-form');
  const loanItem = document.getElementById('loan-item');
  const borrowerName = document.getElementById('borrower-name');
  const dueDate = document.getElementById('due-date');
  const loanMessage = document.getElementById('loan-message');

  const filterStatus = document.getElementById('filter-status');
  const itemsBody = document.getElementById('items-body');
  const itemsEmpty = document.getElementById('items-empty');
  const historyBody = document.getElementById('history-body');
  const historyEmpty = document.getElementById('history-empty');

  // ---------- Rendering ----------

  function render() {
    renderItemSelect();
    renderItems();
    renderHistory();
  }

  function renderItemSelect() {
    const available = state.items.filter((i) => !activeLoanFor(i.id));
    const previous = loanItem.value;
    loanItem.innerHTML = available.length
      ? available.map((i) => '<option value="' + escapeHTML(i.id) + '">' + escapeHTML(i.name) + '</option>').join('')
      : '<option value="">No items available</option>';
    if (available.some((i) => i.id === previous)) loanItem.value = previous;
    loanItem.disabled = available.length === 0;
  }

  function renderItems() {
    const filter = filterStatus.value;
    const rows = state.items
      .map((item) => ({ item, loan: activeLoanFor(item.id) }))
      .filter(({ loan }) => {
        if (filter === 'available') return !loan;
        if (filter === 'out') return !!loan;
        return true;
      });

    itemsBody.innerHTML = rows.map(({ item, loan }) => {
      let status;
      if (!loan) {
        status = '<span class="badge available">Available</span>';
      } else if (isOverdue(loan)) {
        status = '<span class="badge overdue">Overdue</span>';
      } else {
        status = '<span class="badge out">Checked out</span>';
      }
      const action = loan
        ? '<button type="button" class="secondary" data-return="' + escapeHTML(loan.id) + '">Return</button>'
        : '<button type="button" class="secondary" data-delete="' + escapeHTML(item.id) + '">Remove</button>';
      return '<tr>' +
        '<td>' + escapeHTML(item.name) + '</td>' +
        '<td>' + escapeHTML(item.category || '—') + '</td>' +
        '<td>' + status + '</td>' +
        '<td>' + (loan ? escapeHTML(loan.borrower) : '—') + '</td>' +
        '<td>' + (loan ? escapeHTML(loan.dueOn) : '—') + '</td>' +
        '<td class="actions">' + action + '</td>' +
        '</tr>';
    }).join('');

    itemsEmpty.hidden = rows.length > 0;
  }

  function renderHistory() {
    const itemName = (id) => (state.items.find((i) => i.id === id) || { name: 'Deleted item' }).name;
    const rows = state.loans.slice().sort((a, b) => b.borrowedOn.localeCompare(a.borrowedOn));
    historyBody.innerHTML = rows.map((l) => '<tr>' +
      '<td>' + escapeHTML(itemName(l.itemId)) + '</td>' +
      '<td>' + escapeHTML(l.borrower) + '</td>' +
      '<td>' + escapeHTML(l.borrowedOn) + '</td>' +
      '<td>' + escapeHTML(l.dueOn) + '</td>' +
      '<td>' + (l.returnedOn ? escapeHTML(l.returnedOn) : '—') + '</td>' +
      '</tr>').join('');
    historyEmpty.hidden = rows.length > 0;
  }

  // ---------- Actions ----------

  function addItem(name, category) {
    state.items.push({ id: uid(), name: name, category: category });
    save();
  }

  function removeItem(itemId) {
    if (activeLoanFor(itemId)) return false;
    state.items = state.items.filter((i) => i.id !== itemId);
    save();
    return true;
  }

  function checkOut(itemId, borrower, dueOn) {
    state.loans.push({
      id: uid(),
      itemId: itemId,
      borrower: borrower,
      borrowedOn: todayISO(),
      dueOn: dueOn,
      returnedOn: null
    });
    save();
  }

  function checkIn(loanId) {
    const loan = state.loans.find((l) => l.id === loanId);
    if (!loan || loan.returnedOn) return;
    loan.returnedOn = todayISO();
    save();
  }

  // ---------- Event handlers ----------

  itemForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = itemName.value.trim();
    const category = itemCategory.value.trim();
    setInvalid(itemName, false);

    if (!name) {
      setInvalid(itemName, true);
      showMessage(itemMessage, 'Please enter an item name.', 'error');
      itemName.focus();
      return;
    }
    if (state.items.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
      setInvalid(itemName, true);
      showMessage(itemMessage, 'An item with that name already exists.', 'error');
      itemName.focus();
      return;
    }

    addItem(name, category);
    itemForm.reset();
    showMessage(itemMessage, 'Added "' + name + '".', 'success');
    render();
  });

  loanForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const itemId = loanItem.value;
    const borrower = borrowerName.value.trim();
    const due = dueDate.value;
    let problem = null;

    setInvalid(borrowerName, false);
    setInvalid(dueDate, false);
    setInvalid(loanItem, false);

    if (!itemId || !state.items.some((i) => i.id === itemId)) {
      problem = 'Choose an available item.';
      setInvalid(loanItem, true);
    } else if (activeLoanFor(itemId)) {
      problem = 'That item is already checked out.';
      setInvalid(loanItem, true);
    } else if (!borrower) {
      problem = 'Please enter the borrower’s name.';
      setInvalid(borrowerName, true);
      borrowerName.focus();
    } else if (!isValidISODate(due)) {
      problem = 'Please enter a valid due date.';
      setInvalid(dueDate, true);
      dueDate.focus();
    } else if (due < todayISO()) {
      problem = 'The due date cannot be in the past.';
      setInvalid(dueDate, true);
      dueDate.focus();
    }

    if (problem) {
      showMessage(loanMessage, problem, 'error');
      return;
    }

    checkOut(itemId, borrower, due);
    const itemName = state.items.find((i) => i.id === itemId).name;
    loanForm.reset();
    showMessage(loanMessage, itemName + ' checked out to ' + borrower + '.', 'success');
    render();
  });

  itemsBody.addEventListener('click', (e) => {
    const returnId = e.target.getAttribute('data-return');
    const deleteId = e.target.getAttribute('data-delete');
    if (returnId) {
      checkIn(returnId);
      render();
    } else if (deleteId) {
      if (!removeItem(deleteId)) {
        showMessage(itemMessage, 'Return the item before removing it.', 'error');
      }
      render();
    }
  });

  filterStatus.addEventListener('change', renderItems);

  // ---------- Init ----------

  dueDate.min = todayISO();
  save();
  render();
})();
