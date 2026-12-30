// Disable copy, cut, paste, and right-click context menu across the site
document.addEventListener('copy', (e) => e.preventDefault());
document.addEventListener('cut', (e) => e.preventDefault());
document.addEventListener('paste', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => {
    if (!['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
        e.preventDefault();
    }
});

let currentUser = localStorage.getItem('currentUser');
let isAdmin = localStorage.getItem('isAdmin') === 'true';
let isProsecutor = localStorage.getItem('isProsecutor') === 'true';

// Use for any stored text that goes into innerHTML
function esc(text) {
    return String(text ?? '').replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
}

// All server calls go through here. When the login has expired, return to the login box.
async function api(path, body) {
    const res = await fetch(`/api${path}`, body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (res.status === 401 && path !== '/login' && currentUser) {
        clearAccount();
        await showNotice({ title: 'Please log in again', message: 'Your login has expired.', ok: 'Go to login' });
        if (document.getElementById('login-modal')) showModal('login-modal');
        else window.location.href = 'index.html#login';
    }
    return res.json();
}

const rupees = amount => `₹${Number(amount).toLocaleString('en-IN')}`;

// Show the menu that fits who is logged in: visitor, client, lawyer or admin
function applyAccountUI() {
    const show = (id, on) => document.getElementById(id)?.classList.toggle('hidden', !on);
    show('user-controls', !currentUser);
    show('logged-in-controls', currentUser);
    show('logout-pill-btn', currentUser);
    show('btn-secure', !isProsecutor);
    show('btn-my-cases', !isProsecutor);
    show('btn-file-case', !isProsecutor);
    show('btn-prosecutor', !isProsecutor);
    show('btn-profile', isProsecutor);
    show('btn-lawyer-cases', isProsecutor);
    show('btn-messages', !isAdmin);
}

// =========================================================
// In-site alerts: replace alert(), confirm() and browser validation bubbles
// =========================================================
function icon(name) {
    return `<svg class="icon" aria-hidden="true"><use href="svgs/icons.svg#${name}"/></svg>`;
}

const SUCCESS_TICK = `
    <svg class="tick" viewBox="0 0 96 96" aria-hidden="true">
        <circle class="tick-disc" cx="48" cy="48" r="44"/>
        <circle class="tick-ring" cx="48" cy="48" r="44" pathLength="1"/>
        <path class="tick-check" d="M30 50l12 12 24-26" pathLength="1"/>
    </svg>`;

// Resolves true when accepted (or auto-closed), false when cancelled or dismissed.
function showNotice({ kind = 'error', title, message = '', ok = 'OK', cancel = '', autoClose = 0 }) {
    return new Promise((resolve) => {
        const dialog = document.createElement('dialog');
        dialog.className = `notice notice-${kind}`;
        dialog.setAttribute('role', 'alertdialog');
        dialog.setAttribute('aria-labelledby', 'notice-title');
        dialog.setAttribute('aria-describedby', 'notice-message');
        const mark = kind === 'success'
            ? SUCCESS_TICK
            : `<span class="notice-mark">${icon(kind === 'confirm' ? 'question' : 'alert')}</span>`;
        dialog.innerHTML = `${mark}
            <h2 id="notice-title"></h2>
            <p id="notice-message"></p>
            <form method="dialog">
                ${cancel ? '<button class="btn btn-quiet" value="cancel"></button>' : ''}
                <button class="btn" value="ok" autofocus></button>
            </form>`;
        dialog.querySelector('h2').textContent = title;
        dialog.querySelector('p').textContent = message;
        dialog.querySelector('[value="ok"]').textContent = ok;
        if (cancel) dialog.querySelector('[value="cancel"]').textContent = cancel;

        const timer = autoClose ? setTimeout(() => dialog.close('ok'), autoClose) : null;
        dialog.addEventListener('close', () => {
            clearTimeout(timer);
            dialog.remove();
            resolve(dialog.returnValue === 'ok');
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    });
}

function clearFieldError(field) {
    document.getElementById(`${field.id}-error`)?.remove();
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
}

document.addEventListener('invalid', (e) => {
    e.preventDefault();
    const field = e.target;
    clearFieldError(field);
    const error = document.createElement('p');
    error.id = `${field.id}-error`;
    error.className = 'field-error';
    error.textContent = field.validity.patternMismatch && field.title ? field.title : field.validationMessage;
    field.after(error);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', error.id);
    if (field.form.querySelector('input:invalid, select:invalid, textarea:invalid') === field) field.focus();
}, true);

document.addEventListener('input', (e) => {
    if (e.target.getAttribute('aria-invalid') && e.target.validity.valid) clearFieldError(e.target);
});

document.addEventListener('reset', (e) => {
    e.target.querySelectorAll('[aria-invalid]').forEach(clearFieldError);
});

let bufferTimer = null;

function getRandomBufferMs() {
    // ~25% chance of 0ms (no buffer), otherwise random up to 2000ms (e.g. 0.5s, 1s, 1.5s, 2s)
    if (Math.random() < 0.25) return 0;
    return Math.floor(400 + Math.random() * 1600);
}

function waitRandomBuffer() {
    return new Promise((resolve) => {
        const overlay = document.getElementById('buffer-overlay');
        const delay = getRandomBufferMs();

        if (bufferTimer) {
            clearTimeout(bufferTimer);
            bufferTimer = null;
        }

        if (!overlay || delay === 0) {
            if (overlay) {
                overlay.classList.add('hidden');
                overlay.classList.remove('fading-out');
            }
            resolve();
            return;
        }

        overlay.classList.remove('hidden', 'fading-out');
        bufferTimer = setTimeout(() => {
            overlay.classList.add('fading-out');
            resolve();
            setTimeout(() => {
                overlay.classList.add('hidden');
                overlay.classList.remove('fading-out');
            }, 260);
        }, delay);
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    const page = document.body.dataset.page;
    applyAccountUI();
    if (currentUser) {
        if (!isProsecutor) loadMyCases(false);
        const chatWith = new URLSearchParams(location.search).get('chat');
        if (chatWith && document.getElementById('messages-section')) openChat(chatWith, new URLSearchParams(location.search).get('name') || chatWith);
    } else {
        // file-case.html and prosecutors.html need an account
        if (page === 'file-case' || page === 'prosecutors') {
            await showNotice({ title: 'Please log in first', message: 'You need an account to use this page.', ok: 'Go to login' });
            window.location.href = 'index.html#login';
            return;
        }
    }

    if (page === 'prosecutors') loadUserCasesAndProsecutors();
    if (page === 'admin') {
        if (!isAdmin) {
            await showNotice({ title: 'Department access only', message: 'Log in with a department ID to open this dashboard.' });
            window.location.href = 'index.html';
            return;
        }
        loadAllCases();
    }
    if (location.hash.startsWith('#rights-') && document.getElementById('rights-section')) showSection('rights-section');
    if (location.hash === '#login' && !currentUser) showModal('login-modal');
});

function showModal(id) {
    document.getElementById(id).showModal();
}

function hideModal(id) {
    document.getElementById(id).close();
}

function showSection(sectionId) {
    const sections = document.querySelectorAll('.content-section');
    sections.forEach(s => s.classList.add('hidden'));

    if (sectionId !== 'messages-section') closeChat();
    const target = document.getElementById(sectionId);
    if (target) {
        target.classList.remove('hidden');
    }

    document.querySelectorAll('.menu-item').forEach(item => {
        const isActive = item.dataset.section === sectionId;
        item.classList.toggle('active', isActive);
        if (isActive) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });

    if (sectionId === 'rights-section') {
        loadRights();
    } else if (sectionId === 'my-cases-section') {
        loadMyCases(true);
    } else if (sectionId === 'profile-section') {
        loadProfile();
    } else if (sectionId === 'messages-section') {
        loadChats();
    } else if (sectionId === 'lawyer-cases-section') {
        loadLawyerCases();
    } else if (sectionId === 'prosecutors-section') {
        loadUserCasesAndProsecutors();
    } else if (sectionId === 'admin-section') {
        loadAllCases();
    }
}

function showResult(boxId, message, isError = false) {
    const box = document.getElementById(boxId);
    if (!box) return;
    box.innerHTML = message;
    box.className = 'result-box ' + (isError ? 'error' : '');
    box.classList.remove('hidden');
}

async function checkCaseStatus() {
    const progressId = document.getElementById('progress-id-input').value.trim();
    if (!progressId) return showNotice({ title: 'Enter a Progress ID', message: 'It starts with PG- and was shown when the case was filed.' });

    const btn = document.querySelector('.search-btn');
    const oldText = btn.innerText;
    btn.innerText = "Checking...";

    try {
        await waitRandomBuffer();
        const data = await api(`/case-status/${encodeURIComponent(progressId)}`);

        if (data.success) {
            let hearingStr = data.next_hearing_date ? `<br><strong>Next Hearing:</strong> <span>${data.next_hearing_date}</span>` : '';
            showResult('status-result', `<strong>Case Phase Status:</strong> <span>${data.status}</span>${hearingStr}<br><br><small>(Only the status phase is visible. Description details remain hidden for unauthorized users)</small>`);
        } else {
            showResult('status-result', `${data.message}`, true);
        }
    } catch (err) {
        showResult('status-result', `Connection Error`, true);
    }

    btn.innerText = oldText;
}

async function checkCaseDetails() {
    const progressId = document.getElementById('secure-progress-id-input').value.trim();
    if (!progressId) return showNotice({ title: 'Enter a Progress ID', message: 'It starts with PG- and was shown when the case was filed.' });
    if (!currentUser) return showNotice({ title: 'Please log in first', message: 'Case details are only visible to the person who filed the case.' });

    const btn = document.querySelectorAll('.search-btn')[1];
    const oldText = btn.innerText;
    btn.innerText = "Fetching Details...";

    try {
        await waitRandomBuffer();
        const data = await api(`/case-details/${encodeURIComponent(progressId)}`);

        if (data.success) {
            showResult('details-result', `<strong>Case Description Details:</strong><br><br><div class="detail-block">${esc(data.description).replace(/\n/g, '<br>')}</div>`);
        } else {
            showResult('details-result', `<strong>Access Denied</strong><br>${data.message}`, true);
        }
    } catch (err) {
        showResult('details-result', `Connection Error`, true);
    }

    btn.innerText = oldText;
}

async function handleLogin(e) {
    e.preventDefault();
    const userid = document.getElementById('login-userid').value.trim();
    const password = document.getElementById('login-password').value;

    try {
        const data = await api('/login', { userid, password });

        if (data.success) {
            currentUser = data.userid;
            isAdmin = data.is_admin;
            isProsecutor = Boolean(data.is_prosecutor);
            localStorage.setItem('currentUser', currentUser);
            localStorage.setItem('isAdmin', isAdmin);
            localStorage.setItem('isProsecutor', isProsecutor);

            hideModal('login-modal');

            if (isAdmin) {
                window.location.href = 'admin.html';
                return;
            }

            applyAccountUI();

            document.getElementById('login-form').reset();

            document.getElementById('status-result').classList.add('hidden');
            document.getElementById('details-result').classList.add('hidden');

            if (isProsecutor) showSection('profile-section');
            else loadMyCases();
        } else {
            showNotice({ title: 'Login failed', message: data.message });
        }
    } catch (err) {
        showNotice({ title: 'Could not reach the server', message: 'Check your connection and try again.' });
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const userid = document.getElementById('reg-userid').value.trim();
    const aadhar_number = document.getElementById('reg-aadhar').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const phone = document.getElementById('reg-phone').value.trim();
    const gender = document.getElementById('reg-gender').value;
    const age = Number(document.getElementById('reg-age').value);
    const location = document.getElementById('reg-location').value.trim();
    const password = document.getElementById('reg-password').value;
    const submitBtn = e.target.querySelector('[type="submit"]');
    submitBtn.disabled = true;

    try {
        const data = await api('/register', { userid, aadhar_number, email, phone, gender, age, location, password });

        if (data.success) {
            e.target.reset();
            hideModal('register-modal');
            await showNotice({
                kind: 'success',
                title: 'Your account is successfully created',
                message: 'Taking you to the login page',
                ok: 'Go to login',
                autoClose: 3000
            });
            showModal('login-modal');
            document.getElementById('login-userid').value = userid;
            document.getElementById('login-password').focus();
        } else {
            showNotice({ title: 'Account not created', message: data.message });
        }
    } catch (err) {
        showNotice({ title: 'Could not reach the server', message: 'Check your connection and try again.' });
    } finally {
        submitBtn.disabled = false;
    }
}

function logout() {
    api('/logout', {}).catch(() => {}); // the page logs out even when offline
    clearAccount();
}

function clearAccount() {
    currentUser = null;
    isAdmin = false;
    isProsecutor = false;
    selectedCaseId = '';
    localStorage.removeItem('currentUser');
    localStorage.removeItem('isAdmin');
    localStorage.removeItem('isProsecutor');

    closeChat();
    applyAccountUI();
    document.getElementById('profile-form')?.reset();
    lawyerCases = [];
    document.getElementById('lawyer-cases-list')?.replaceChildren();
    document.getElementById('calendar-grid')?.replaceChildren();
    showSection('default-section');

    const secureProgressInput = document.getElementById('secure-progress-id-input');
    if (secureProgressInput) secureProgressInput.value = '';

    const detailsResult = document.getElementById('details-result');
    if (detailsResult) detailsResult.classList.add('hidden');

    const myCasesList = document.getElementById('my-cases-list');
    if (myCasesList) myCasesList.innerHTML = '';
}

// Case categories and lawyer specialties share these groups.
// '' means no single specialty covers it (Other), so every lawyer is shown.
function getLawGroup(text) {
    const t = (text || '').toLowerCase();
    if (/domestic|family|civil/.test(t)) return 'domestic';
    if (/corporate|business/.test(t)) return 'corporate';
    if (/crim|missing/.test(t)) return 'criminal';
    if (/accident/.test(t)) return 'accident';
    return '';
}

function getCaseTintClass(category) {
    const group = getLawGroup(category);
    return group && `case-tint-${group}`;
}

async function loadMyCases(showBuffer = false) {
    const myCasesList = document.getElementById('my-cases-list');
    if (!myCasesList || !currentUser) return;

    myCasesList.innerHTML = '<p>Loading your cases...</p>';

    try {
        if (showBuffer) await waitRandomBuffer();
        const data = await api('/my-cases');

        if (data.success) {
            if (data.cases.length === 0) {
                myCasesList.innerHTML = '<div class="result-box">No previously filed cases found under this account.</div>';
                return;
            }

            let htmlString = '';
            data.cases.forEach(c => {
                let hearingStr = c.next_hearing_date ? `<strong>Next Hearing:</strong> <span>${c.next_hearing_date}</span><br>` : '';
                let prosStr = c.prosecutor_id ? `<strong>Lawyer:</strong> ${esc(c.prosecutor_name || c.prosecutor_id)}<br>` : '';
                if (c.agreed_cost) prosStr += `<strong>Cost:</strong> ${rupees(c.agreed_cost)} (${paymentLabel(c)})<br>`;
                const tintClass = getCaseTintClass(c.category);
                htmlString += `
                    <div class="result-box ${tintClass}">
                        <strong>Case ID:</strong> ${c.case_id} <br>
                        <strong>Progress ID:</strong> <span>${c.progress_id}</span><br>
                        <strong>Category:</strong> ${esc(c.category || 'Other')} <br>
                        <strong>Status Phase:</strong> ${c.status} <br>
                        ${hearingStr}
                        ${prosStr}
                        <br>
                        <strong>Description Details:</strong><br>
                        <small>${esc(c.description).replace(/\n/g, '<br>')}</small>
                        ${c.prosecutor_id ? `<div class="card-actions">
                            <button type="button" class="btn btn-small btn-quiet" data-id="${esc(c.prosecutor_id)}" data-name="${esc(c.prosecutor_name || c.prosecutor_id)}" onclick="openChat(this.dataset.id, this.dataset.name)">${icon('speech')}Message lawyer</button>
                            ${c.agreed_cost && c.payment_status !== 'paid' ? `<button type="button" class="btn btn-small" data-id="${esc(c.case_id)}" onclick="payForCase(this.dataset.id)">${icon('card')}Pay ${rupees(c.agreed_cost)}</button>` : ''}
                        </div>` : ''}
                    </div>
                `;
            });
            myCasesList.innerHTML = htmlString;
        } else {
            myCasesList.innerHTML = '<div class="result-box error">Failed to load cases.</div>';
        }
    } catch (err) {
        myCasesList.innerHTML = '<div class="result-box error">Connection Error fetching cases.</div>';
    }
}

async function submitNewCase(e) {
    e.preventDefault();

    if (!currentUser) {
        showNotice({ title: 'Please log in first', message: 'You need an account to file a case.' });
        return;
    }

    const btn = document.getElementById('submit-case-btn');
    const oldText = btn.innerText;
    btn.innerText = "Submitting...";
    btn.disabled = true;

    const payload = {
        category: document.getElementById('fc-category').value,
        victim_name: document.getElementById('fc-victim').value.trim(),
        phone_number: document.getElementById('fc-phone').value.trim(),
        relationship: document.getElementById('fc-relation').value.trim(),
        description: document.getElementById('fc-desc').value.trim()
    };

    try {
        const data = await api('/file-case', payload);

        if (data.success) {
            document.getElementById('file-case-form').reset();
            selectedCaseId = data.case_id;
            showResult('new-case-result', `<strong>Case Filed Successfully!</strong><br><br>
            Your Unique Case ID: <span>${data.case_id}</span><br>
            Your Tracking Progress ID: <span>${data.progress_id}</span><br><br>
            <small>You can find both IDs again under My Filed Cases.</small>
            <a class="btn full-width" href="prosecutors.html?case=${data.case_id}" onclick="return openLawyers()">${icon('lawyer')}Find a lawyer for this case</a>`);
            loadMyCases();
        } else {
            showResult('new-case-result', `${data.message}`, true);
        }
    } catch (err) {
        showResult('new-case-result', `Connection Error`, true);
    }

    btn.innerText = oldText;
    btn.disabled = false;
}

function toggleWhyProject() {
    const pill = document.getElementById('why-project-pill');
    if (!pill) return;
    const isOpen = pill.classList.toggle('open');
    document.getElementById('why-project-toggle').setAttribute('aria-expanded', String(isOpen));
    const content = pill.querySelector('.why-project-content');
    if (content) content.setAttribute('aria-hidden', String(!isOpen));
}

function toggleFilterPopup(e) {
    if (e) e.stopPropagation();
    const popup = document.getElementById('pros-filter-popup');
    const backdrop = document.getElementById('pros-filter-backdrop');
    const toggleBtn = document.getElementById('pros-filter-toggle');
    if (!popup) return;

    const isHidden = popup.classList.toggle('hidden');
    if (backdrop) {
        backdrop.classList.toggle('hidden', isHidden);
    }
    if (!isHidden && toggleBtn && window.innerWidth > 768) {
        const rect = toggleBtn.getBoundingClientRect();
        popup.style.top = `${Math.round(rect.bottom + 10)}px`;
        popup.style.right = `${Math.max(16, Math.round(window.innerWidth - rect.right))}px`;
        popup.style.left = 'auto';
    } else if (window.innerWidth <= 768) {
        popup.style.top = '';
        popup.style.right = '';
        popup.style.left = '';
    }
}

// Tap/click outside any expanded element (navbar, info pill, or filter popup) to minimise it back
document.addEventListener('click', (e) => {
    const sidebar = document.getElementById('sidebar');
    const sidebarStack = document.getElementById('sidebar-stack');
    if (sidebar && !sidebar.classList.contains('collapsed') && sidebarStack && !sidebarStack.contains(e.target)) {
        toggleSidebar();
    }

    const whyPill = document.getElementById('why-project-pill');
    if (whyPill && whyPill.classList.contains('open') && !whyPill.contains(e.target)) {
        toggleWhyProject();
    }

    const filterPopup = document.getElementById('pros-filter-popup');
    const filterBackdrop = document.getElementById('pros-filter-backdrop');
    const filterToggle = document.getElementById('pros-filter-toggle');
    if (filterPopup && !filterPopup.classList.contains('hidden') && !filterPopup.contains(e.target) && (!filterToggle || !filterToggle.contains(e.target))) {
        filterPopup.classList.add('hidden');
        if (filterBackdrop) filterBackdrop.classList.add('hidden');
    }
});

function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const stack = document.getElementById('sidebar-stack');
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    const mainContent = document.querySelector('.main-content-area');
    if (sidebar) {
        sidebar.classList.toggle('collapsed');
        const isCollapsed = sidebar.classList.contains('collapsed');
        if (stack) {
            stack.classList.toggle('collapsed-stack', isCollapsed);
        }
        if (mainContent) {
            mainContent.classList.toggle('sidebar-expanded', !isCollapsed);
        }
        if (toggleBtn) {
            toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
            toggleBtn.title = isCollapsed ? 'Expand Sidebar' : 'Collapse to Pill';
        }
    }
}

// Open the whole menu when the cursor comes near the left edge, close it when the cursor leaves.
// Only crossing the line acts, so the Jai Hind button and keyboard can still open or close it.
(function initMenuProximity() {
    const NEAR_PX = 28; // how close to the menu counts as near
    const stack = document.getElementById('sidebar-stack');
    if (!stack) return;
    let wasNear = false;

    // Brighten each option by how close the cursor is to it
    const BRIGHTEN_PX = 180; // distance at which an option starts to brighten
    const options = stack.querySelectorAll('.menu-item');
    let frame = 0;
    function brighten(x, y) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            // Measure everything first, then write, so the browser lays out only once
            const values = [...options].map(option => {
                const r = option.getBoundingClientRect();
                const distance = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
                return Math.max(0, 1 - distance / BRIGHTEN_PX);
            });
            options.forEach((option, i) => option.style.setProperty('--near', values[i].toFixed(2)));
        });
    }

    function update(near) {
        const collapsed = stack.classList.contains('collapsed-stack');
        if (near !== wasNear && near === collapsed) toggleSidebar();
        wasNear = near;
    }

    document.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse' || window.innerWidth <= 768) return;
        brighten(e.clientX, e.clientY);
        // Fixed widths from style.css, so the line doesn't move during the animation
        const menuRight = stack.offsetLeft + (stack.classList.contains('collapsed-stack') ? 68 : 276);
        update(e.clientX <= menuRight + NEAR_PX);
    });
    // Tabbing into the options opens the menu so their names show; tabbing out closes it
    let openedByFocus = false;
    document.getElementById('sidebar').addEventListener('focusin', (e) => {
        if (window.innerWidth <= 768 || !e.target.matches(':focus-visible') || !stack.classList.contains('collapsed-stack')) return;
        openedByFocus = true;
        toggleSidebar();
    });
    stack.addEventListener('focusout', (e) => {
        if (!openedByFocus || stack.contains(e.relatedTarget)) return;
        openedByFocus = false;
        if (!stack.classList.contains('collapsed-stack')) toggleSidebar();
    });
    document.documentElement.addEventListener('mouseleave', () => {
        brighten(Infinity, 0);
        if (window.innerWidth > 768) update(false);
    });
})();

// =========================================================
// Embedded Prosecutor Recruitment & Admin Dashboard Logic
// =========================================================
let allProsecutorsData = [];
let userCases = [];

const STATUS_LABELS = { available: 'Available', busy: 'Busy', unavailable: 'Not available' };

function statusBadge(status) {
    return `<span class="lawyer-status is-${status}">${STATUS_LABELS[status]}</span>`;
}
let selectedCaseId = new URLSearchParams(location.search).get('case') || '';

// In the portal, switch section. On file-case.html, let the link open prosecutors.html.
function openLawyers() {
    if (!document.getElementById('prosecutors-section')) return true;
    showSection('prosecutors-section');
    return false;
}

function onCaseSelected() {
    selectedCaseId = document.getElementById('user-cases-select').value;
    const chosen = userCases.find(c => c.case_id === selectedCaseId);
    const group = getLawGroup(chosen?.category);
    // Fall back to everyone when no lawyer of that type is listed yet
    const hasMatch = allProsecutorsData.some(p => getLawGroup(p.specialty) === group);
    document.getElementById('pros-type').value = group && hasMatch ? group : 'all';
    filterAndRenderProsecutors();
}

function showAllLawyers() {
    document.getElementById('pros-type').value = 'all';
    filterAndRenderProsecutors();
}

function updateMatchRow(typeFilter, count) {
    const text = document.getElementById('pros-match');
    if (!text) return;
    const chosen = userCases.find(c => c.case_id === selectedCaseId);
    const type = { criminal: 'criminal ', domestic: 'family and civil ', corporate: 'corporate ', accident: 'accident ' }[typeFilter] || '';
    const suffix = chosen ? ` for case ${chosen.case_id} (${chosen.category || 'Other'})` : '';
    text.textContent = `${count} ${type}${count === 1 ? 'lawyer' : 'lawyers'}${suffix}`;
    document.getElementById('pros-show-all').classList.toggle('hidden', typeFilter === 'all');
}

function updateCostLabel() {
    const slider = document.getElementById('pros-cost-range');
    const label = document.getElementById('pros-cost-label');
    if (slider && label) {
        label.innerText = `₹${Number(slider.value).toLocaleString('en-IN')}`;
    }
}

function resetProsecutorFilters() {
    const searchEl = document.getElementById('pros-search');
    const typeEl = document.getElementById('pros-type');
    const genderEl = document.getElementById('pros-gender');
    const placeEl = document.getElementById('pros-place');
    const expEl = document.getElementById('pros-exp');
    const ratingEl = document.getElementById('pros-rating');
    const sortEl = document.getElementById('pros-sort');
    const costEl = document.getElementById('pros-cost-range');

    if (searchEl) searchEl.value = '';
    if (typeEl) typeEl.value = 'all';
    if (genderEl) genderEl.value = 'all';
    if (placeEl) placeEl.value = 'all';
    if (expEl) expEl.value = '0';
    if (ratingEl) ratingEl.value = '0';
    if (sortEl) sortEl.value = 'default';
    if (costEl) {
        costEl.value = costEl.max;
        updateCostLabel();
    }
    filterAndRenderProsecutors(true);
}

const LAW_ICONS = { criminal: 'scale', domestic: 'people', corporate: 'building', accident: 'injury' };

async function filterAndRenderProsecutors(withBuffer = false) {
    const prosList = document.getElementById('prosecutors-list');
    if (!prosList) return;

    if (withBuffer) {
        await waitRandomBuffer();
    }

    const search = (document.getElementById('pros-search')?.value || '').trim().toLowerCase();
    const typeFilter = document.getElementById('pros-type')?.value || 'all';
    const genderFilter = document.getElementById('pros-gender')?.value || 'all';
    const placeFilter = document.getElementById('pros-place')?.value || 'all';
    const minExp = Number(document.getElementById('pros-exp')?.value || 0);
    const minRating = Number(document.getElementById('pros-rating')?.value || 0);
    const maxCost = Number(document.getElementById('pros-cost-range')?.value || 9999999);
    const sortBy = document.getElementById('pros-sort')?.value || 'default';

    let filtered = allProsecutorsData.filter(p => {
        if (search && !(p.name || '').toLowerCase().includes(search)) return false;
        if (typeFilter !== 'all' && getLawGroup(p.specialty) !== typeFilter) return false;
        if (genderFilter !== 'all' && (p.gender || '').toLowerCase() !== genderFilter.toLowerCase()) return false;
        if (placeFilter !== 'all') {
            const place = p.state ? `${p.city}, ${p.state}` : (p.city || '');
            if (place !== placeFilter && p.state !== placeFilter) return false;
        }
        const expNum = p.experience_years !== undefined ? Number(p.experience_years) : parseInt(p.experience || '0', 10);
        if (expNum < minExp) return false;
        if ((p.rating || 0) < minRating) return false;
        if (p.typical_case_cost_inr !== undefined && Number(p.typical_case_cost_inr) > maxCost) return false;
        return true;
    });

    if (sortBy === 'cost-asc') {
        filtered.sort((a, b) => (a.typical_case_cost_inr || 0) - (b.typical_case_cost_inr || 0));
    } else if (sortBy === 'cost-desc') {
        filtered.sort((a, b) => (b.typical_case_cost_inr || 0) - (a.typical_case_cost_inr || 0));
    } else if (sortBy === 'rating-desc') {
        filtered.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === 'exp-desc') {
        filtered.sort((a, b) => (b.experience_years || 0) - (a.experience_years || 0));
    } else if (sortBy === 'name-asc') {
        filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }

    const countBadge = document.getElementById('pros-count-badge');
    if (countBadge) {
        countBadge.innerText = `${filtered.length} found`;
    }

    updateMatchRow(typeFilter, filtered.length);

    if (filtered.length === 0) {
        prosList.innerHTML = `<div class="result-box">${search ? `No lawyer named "${esc(search)}" here.` : 'No lawyers match your filters.'}${typeFilter === 'all' ? '' : ' Try "Show all lawyers".'}</div>`;
        return;
    }

    let html = '';
    filtered.forEach(p => {
        const group = getLawGroup(p.specialty);

        const place = [p.city, p.state].filter(Boolean).join(', ');

        html += `
            <div class="prosecutor-card">
                <div class="prosecutor-head">
                    <span class="rights-icon">${icon(LAW_ICONS[group] || 'profile')}</span>
                    <div>
                        <h3>${esc(p.name)}</h3>
                        <p>${esc(p.specialty)}</p>
                    </div>
                </div>
                <div class="prosecutor-info">
                    <p>${[p.experience && `${p.experience} experience`, p.gender].filter(Boolean).map(esc).join(' &middot; ')}</p>
                    ${place ? `<p>${esc(place)}</p>` : ''}
                    ${p.rating ? `<p>Rated ${esc(p.rating)}/5</p>` : ''}
                </div>
                <div class="prosecutor-terms">
                    <strong>${p.typical_case_cost_inr ? rupees(p.typical_case_cost_inr) : 'Cost not set'}</strong>
                    ${statusBadge(p.availability)}
                </div>
                <div class="card-actions">
                    <button type="button" class="btn btn-quiet" data-id="${esc(p.id)}" data-name="${esc(p.name)}" onclick="openChat(this.dataset.id, this.dataset.name)">${icon('speech')}Message</button>
                    <button type="button" class="btn" ${p.availability === 'unavailable' ? 'disabled' : ''} onclick="recruitProsecutor('${esc(p.id)}')">Hire</button>
                </div>
            </div>
        `;
    });
    prosList.innerHTML = html;
}

async function loadUserCasesAndProsecutors() {
    if (!currentUser) return;
    try {
        await waitRandomBuffer();
        const caseData = await api('/my-cases');

        const selectElement = document.getElementById('user-cases-select');
        if (selectElement && caseData.success) {
            const userCasesData = userCases = caseData.cases;
            if (userCasesData.length === 0) {
                selectElement.innerHTML = '<option value="">No filed cases found. File a case first.</option>';
                selectElement.disabled = true;
            } else {
                selectElement.disabled = false;
                selectElement.innerHTML = '<option value="" disabled selected>-- Select a Case --</option>';
                userCasesData.forEach(c => {
                    const option = document.createElement('option');
                    option.value = c.case_id;
                    option.innerText = `Case ID: ${c.case_id} (${c.category || 'Other'}) - ${c.status}`;
                    selectElement.appendChild(option);
                });
                if (userCases.some(c => c.case_id === selectedCaseId)) selectElement.value = selectedCaseId;
            }
        }

        const prosData = await api('/prosecutors');

        if (prosData.success) {
            // Lawyers appear once they have filled in their profile
            allProsecutorsData = (prosData.prosecutors || []).filter(p => p.profile_complete !== false);

            // Populate unique places dropdown
            const placeSelect = document.getElementById('pros-place');
            if (placeSelect) {
                const places = Array.from(new Set(
                    allProsecutorsData
                        .map(p => (p.city && p.state ? `${p.city}, ${p.state}` : p.city || ''))
                        .filter(Boolean)
                )).sort();
                placeSelect.innerHTML = '<option value="all">All Places</option>' +
                    places.map(pl => `<option value="${esc(pl)}">${esc(pl)}</option>`).join('');
            }

            // Configure cost slider bounds from dataset
            const costSlider = document.getElementById('pros-cost-range');
            if (costSlider && allProsecutorsData.length > 0) {
                const costs = allProsecutorsData.map(p => Number(p.typical_case_cost_inr || 0)).filter(c => c > 0);
                if (costs.length > 0) {
                    const minC = Math.min(...costs);
                    const maxC = Math.max(...costs);
                    costSlider.min = minC;
                    // Round up to a full step, or the slider would stop below the highest cost
                    costSlider.max = minC + Math.ceil((maxC - minC) / costSlider.step) * costSlider.step;
                    costSlider.value = costSlider.max;
                    updateCostLabel();
                }
            }

            if (selectedCaseId) onCaseSelected();
            else filterAndRenderProsecutors(false);
        }
    } catch (e) {
        console.error(e);
        showNotice({ title: 'Could not reach the server', message: 'Check your connection and try again.' });
    }
}

async function recruitProsecutor(prosecutorId) {
    const selectElement = document.getElementById('user-cases-select');
    const caseId = selectElement ? selectElement.value : '';

    if (!caseId) {
        showNotice({ title: 'Select a case first', message: 'Choose which case this lawyer should take, then recruit them.' });
        return;
    }

    const lawyer = allProsecutorsData.find(p => p.id === prosecutorId);
    const accepted = await showNotice({
        kind: 'confirm',
        title: `Hire ${lawyer?.name || 'this lawyer'}?`,
        message: `They will be assigned to case ${caseId}.${lawyer?.typical_case_cost_inr ? ` Their cost is ${rupees(lawyer.typical_case_cost_inr)}.` : ''}${lawyer?.availability === 'busy' ? ' They are busy right now, so replies may take longer.' : ''}`,
        ok: 'Hire',
        cancel: 'Cancel'
    });
    if (!accepted) return;

    try {
        const data = await api('/assign-prosecutor', {
                case_id: caseId,
                prosecutor_id: prosecutorId
            });
        if (data.success) {
            const payNow = await showNotice({
                kind: 'success',
                title: 'Lawyer hired',
                message: `${lawyer?.name || 'Your lawyer'} is assigned to case ${caseId}.${data.agreed_cost ? ' You can also pay later from My Filed Cases.' : ''}`,
                ok: data.agreed_cost ? `Pay ${rupees(data.agreed_cost)}` : 'OK',
                cancel: data.agreed_cost ? 'Pay later' : ''
            });
            if (payNow && data.agreed_cost) await payForCase(caseId);
            loadMyCases();
        } else {
            showNotice({ title: 'Lawyer not hired', message: data.message });
        }
    } catch (e) {
        showNotice({ title: 'Could not reach the server', message: 'Check your connection and try again.' });
    }
}

// ---------- Lawyer's own profile ----------
const PROFILE_FIELDS = ['name', 'gender', 'experience_years', 'city', 'state', 'typical_case_cost_inr'];

async function loadProfile() {
    try {
        const data = await api('/prosecutor-profile');
        if (!data.success) throw new Error(data.message);
        const p = data.profile;
        document.getElementById('profile-specialty').textContent = p.specialty;
        document.getElementById('profile-status').textContent = p.profile_complete
            ? 'Your profile is visible to clients.'
            : 'Clients will see you once you fill in and save these details.';
        PROFILE_FIELDS.forEach(f => { document.getElementById(`profile-${f}`).value = p[f] ?? ''; });
        document.querySelector(`[name="availability"][value="${p.availability}"]`).checked = true;
    } catch (err) {
        showNotice({ title: 'Could not load your profile', message: err.message });
    }
}

// Saves as soon as a status is picked
async function setAvailability(input) {
    const label = STATUS_LABELS[input.value];
    const note = document.getElementById('availability-note');
    try {
        const data = await api('/prosecutor-availability', { availability: input.value });
        if (!data.success) throw new Error(data.message);
        note.textContent = `Clients now see you as: ${label}.`;
    } catch (err) {
        note.textContent = '';
        await showNotice({ title: 'Status not changed', message: 'Check your connection and try again.' });
        loadProfile();
    }
}

async function saveProfile(e) {
    e.preventDefault();
    const btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true;
    const profile = {};
    PROFILE_FIELDS.forEach(f => { profile[f] = document.getElementById(`profile-${f}`).value.trim(); });
    try {
        const data = await api('/prosecutor-profile', profile);
        if (data.success) {
            loadProfile();
            showNotice({ kind: 'success', title: 'Profile saved', message: 'Clients can now find and recruit you.' });
        } else {
            showNotice({ title: 'Profile not saved', message: data.message });
        }
    } catch (err) {
        showNotice({ title: 'Could not reach the server', message: 'Check your connection and try again.' });
    } finally {
        btn.disabled = false;
    }
}

// ---------- Lawyer's cases and hearing calendar ----------
let lawyerCases = [];
let calendarMonth = new Date();
let calendarDay = ''; // 'YYYY-MM-DD' when a day is picked, '' for all cases

// Hearing dates are stored as plain 'YYYY-MM-DD', so build and compare them as text (no timezone shifts)
function dayKey(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function todayKey() {
    const now = new Date();
    return dayKey(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDay(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
}

function casesOn(key) {
    return lawyerCases.filter(c => c.next_hearing_date === key);
}

async function loadLawyerCases() {
    const list = document.getElementById('lawyer-cases-list');
    list.innerHTML = '<p>Loading your cases...</p>';
    try {
        const data = await api('/prosecutor-cases');
        if (!data.success) throw new Error(data.message);
        // Soonest hearing first, cases without a date last
        lawyerCases = data.cases.sort((a, b) => (a.next_hearing_date || '9999').localeCompare(b.next_hearing_date || '9999'));
        calendarMonth = new Date();
        calendarDay = '';
        renderCalendar();
        renderLawyerCases();
    } catch (err) {
        console.error(err);
        list.innerHTML = '<div class="result-box error">Could not load your cases. Check your connection and open this page again.</div>';
    }
}

function renderCalendar() {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    document.getElementById('calendar-title').textContent = calendarMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

    const cells = Array(new Date(year, month, 1).getDay()).fill('<td></td>');
    const lastDay = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= lastDay; day++) {
        const key = dayKey(year, month, day);
        const count = casesOn(key).length;
        const today = key === todayKey() ? ' aria-current="date"' : '';
        cells.push(count
            ? `<td><button type="button" class="calendar-day" onclick="pickDay('${key}')" aria-pressed="${key === calendarDay}"${today} aria-label="${formatDay(key)}, ${count} ${count === 1 ? 'hearing' : 'hearings'}">${day}<small>${count} ${count === 1 ? 'case' : 'cases'}</small></button></td>`
            : `<td><span class="calendar-day"${today}>${day}</span></td>`);
    }
    while (cells.length % 7) cells.push('<td></td>');
    let rows = '';
    for (let i = 0; i < cells.length; i += 7) rows += `<tr>${cells.slice(i, i + 7).join('')}</tr>`;
    document.getElementById('calendar-grid').innerHTML = rows;

    const next = lawyerCases.find(c => c.next_hearing_date >= todayKey() && c.status !== 'Closed');
    const undated = lawyerCases.filter(c => !c.next_hearing_date && c.status !== 'Closed').length;
    document.getElementById('calendar-summary').textContent =
        (next ? `Next hearing: ${formatDay(next.next_hearing_date)}, case ${next.case_id}.` : 'No upcoming hearings.')
        + (undated ? ` ${undated} ${undated === 1 ? 'case has' : 'cases have'} no hearing date yet.` : '');
}

function moveCalendar(step) {
    calendarMonth = step ? new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + step, 1) : new Date();
    renderCalendar();
}

function pickDay(key) {
    calendarDay = key === calendarDay ? '' : key;
    renderCalendar();
    renderLawyerCases();
    // Redrawing replaced the button, so give keyboard users their place back
    document.querySelector(`.calendar-day[onclick*="${key}"]`)?.focus();
}

function renderLawyerCases() {
    const shown = calendarDay ? casesOn(calendarDay) : lawyerCases;
    document.getElementById('lawyer-cases-count').textContent =
        `${shown.length} ${shown.length === 1 ? 'case' : 'cases'}${calendarDay ? ` on ${formatDay(calendarDay)}` : ''}`;
    document.getElementById('lawyer-cases-all').classList.toggle('hidden', !calendarDay);
    document.getElementById('lawyer-cases-list').innerHTML = shown.map(c => `
        <article class="case-card ${getCaseTintClass(c.category)}">
            <div class="case-header">
                <div>
                    <h4>Case ID: ${esc(c.case_id)}</h4>
                    <small>Progress ID: ${esc(c.progress_id)} | Client: ${esc(c.owner_userid)}</small>
                </div>
                <span class="status-badge bg-${esc(c.status)}">${esc(c.status)}</span>
            </div>
            ${c.agreed_cost ? `<strong>Your cost:</strong> ${rupees(c.agreed_cost)} (${paymentLabel(c)})<br>` : ''}
            <strong>Next hearing:</strong> ${c.next_hearing_date ? esc(formatDay(c.next_hearing_date)) : 'Not scheduled yet'}
            <div class="detail-block">${esc(c.description).replace(/\n/g, '<br>')}</div>
        </article>`).join('')
        || '<div class="result-box">No cases yet. A case appears here when a client recruits you.</div>';
}

// ---------- Payment (Razorpay Checkout) ----------
function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error('Could not open the payment window')); };
        document.head.appendChild(script);
    });
}

// Stands in for Razorpay while no keys are set. It never asks for card or UPI details.
function openTestCheckout(order, caseId) {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.setAttribute('aria-labelledby', 'test-pay-title');
        dialog.innerHTML = `
            <div class="dialog-header">
                <h2 id="test-pay-title">Test checkout</h2>
                <button type="button" class="btn-icon" aria-label="Close">${icon('close')}</button>
            </div>
            <p class="test-pay-note">This is a test. No real money moves, so no card or UPI details are needed.</p>
            <p class="test-pay-amount">${rupees(order.amount / 100)}</p>
            <p class="subtitle">${esc(order.lawyer)}, case ${esc(caseId)}</p>
            <form>
                <fieldset class="availability pay-methods">
                    <legend>Pay with</legend>
                    ${['UPI', 'Card', 'Net banking'].map((name, i) => `<label><input type="radio" name="method" ${i ? '' : 'checked'}><span class="lawyer-status">${name}</span></label>`).join('')}
                </fieldset>
                <button type="submit" class="btn full-width" value="success">Pay ${rupees(order.amount / 100)} (test)</button>
                <button type="submit" class="btn btn-quiet full-width" value="declined">Try a failed payment</button>
            </form>`;
        let result = null;
        dialog.querySelector('.btn-icon').addEventListener('click', () => dialog.close());
        dialog.querySelector('form').addEventListener('submit', (e) => {
            e.preventDefault();
            result = { razorpay_order_id: order.order_id, test_result: e.submitter.value };
            dialog.querySelectorAll('form button').forEach(b => { b.disabled = true; });
            e.submitter.textContent = 'Processing...';
            setTimeout(() => dialog.close(), 1200);
        });
        dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
        document.body.appendChild(dialog);
        dialog.showModal();
    });
}

// "paid", "paid, test" or "not paid yet"
function paymentLabel(c) {
    if (c.payment_status !== 'paid') return 'not paid yet';
    return c.payment_test ? 'paid, test' : 'paid';
}

async function payForCase(caseId) {
    try {
        const order = await api('/payments/order', { case_id: caseId });
        if (!order.success) return showNotice({ title: 'Payment not started', message: order.message });
        if (!order.test) await loadCheckout();
        // Resolves with the signed result, or null when the client closes the window
        const result = order.test ? await openTestCheckout(order, caseId) : await new Promise(resolve => new Razorpay({
            key: order.key,
            order_id: order.order_id,
            amount: order.amount,
            currency: 'INR',
            name: 'Prosecutor Now',
            description: `${order.lawyer}, case ${caseId}`,
            handler: resolve,
            modal: { ondismiss: () => resolve(null) }
        }).open());
        if (!result) return showNotice({ title: 'Payment not completed', message: 'You can pay later from My Filed Cases.' });
        const paid = await api('/payments/verify', result);
        await (paid.success
            ? showNotice({ kind: 'success', title: order.test ? 'Test payment successful' : 'Payment successful', message: `${rupees(order.amount / 100)} ${order.test ? 'marked as paid' : 'paid'} for case ${caseId}.${order.test ? ' No real money was charged.' : ''}` })
            : showNotice({ title: order.test ? 'Payment declined' : 'Payment not confirmed yet', message: paid.message }));
    } catch (err) {
        console.error(err);
        await showNotice({ title: 'Payment problem', message: 'Check My Filed Cases before trying again. If it says paid, the payment went through.' });
    } finally {
        loadMyCases();
    }
}

// ---------- Messages ----------
// ponytail: polls every 5 seconds while a chat is open, switch to live updates if traffic grows
const CHAT_POLL_MS = 5000;
let chatWith = '';
let chatLastAt = 0;
let chatTimer = null;

function closeChat() {
    clearInterval(chatTimer);
    chatTimer = null;
    chatWith = '';
    document.getElementById('chat-panel')?.classList.add('hidden');
}

async function loadChats() {
    const list = document.getElementById('chat-list');
    try {
        const data = await api('/chats');
        if (!data.success) throw new Error(data.message);
        list.innerHTML = data.chats.map(c => `
            <button type="button" class="chat-item" aria-pressed="${c.other === chatWith}" data-id="${esc(c.other)}" data-name="${esc(c.name)}" onclick="openChat(this.dataset.id, this.dataset.name)">
                <strong>${esc(c.name)}</strong>${c.unread && c.other !== chatWith ? '<span class="chat-new">New</span>' : ''}
                <span class="chat-preview">${esc(c.last_text)}</span>
            </button>`).join('')
            || `<p class="subtitle">${isProsecutor ? 'Messages from clients appear here.' : 'No messages yet. Open Recruit Prosecutor and press Message on a lawyer.'}</p>`;
    } catch (err) {
        console.error(err);
        list.innerHTML = '<p class="subtitle">Could not load your messages. Open this page again.</p>';
    }
}

async function openChat(other, name) {
    if (!document.getElementById('messages-section')) {
        window.location.href = `index.html?chat=${encodeURIComponent(other)}&name=${encodeURIComponent(name)}`;
        return;
    }
    clearInterval(chatTimer);
    chatWith = other;
    chatLastAt = 0;
    if (document.getElementById('messages-section').classList.contains('hidden')) showSection('messages-section');
    document.getElementById('chat-title').textContent = name;
    document.getElementById('chat-log').innerHTML = '<p class="subtitle">Say hello and describe what you need help with.</p>';
    document.getElementById('chat-panel').classList.remove('hidden');
    chatTimer = setInterval(() => { if (!document.hidden) refreshChat(); }, CHAT_POLL_MS);
    await refreshChat();
    loadChats();
    document.getElementById('chat-text').focus();
}

async function refreshChat() {
    const other = chatWith;
    try {
        const data = await api(`/chats/${encodeURIComponent(other)}?after=${chatLastAt}`);
        if (data.success && other === chatWith) addMessages(data.messages);
    } catch (err) {
        console.error(err); // the next poll tries again
    }
}

function addMessages(messages) {
    const fresh = messages.filter(m => m.at > chatLastAt);
    if (!fresh.length) return;
    const log = document.getElementById('chat-log');
    if (!chatLastAt) log.replaceChildren();
    fresh.forEach(m => {
        const bubble = document.createElement('p');
        bubble.className = `chat-bubble ${m.from === currentUser ? 'mine' : ''}`;
        bubble.textContent = m.text;
        const time = document.createElement('small');
        time.textContent = new Date(m.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
        bubble.append(time);
        log.append(bubble);
        chatLastAt = m.at;
    });
    log.scrollTop = log.scrollHeight;
}

async function sendMessage(e) {
    e.preventDefault();
    const input = document.getElementById('chat-text');
    const btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
        const data = await api(`/chats/${encodeURIComponent(chatWith)}`, { text: input.value });
        if (!data.success) return showNotice({ title: 'Message not sent', message: data.message });
        input.value = '';
        await refreshChat(); // also picks up anything that arrived meanwhile, in order
        loadChats();
    } catch (err) {
        showNotice({ title: 'Message not sent', message: 'Check your connection and try again.' });
    } finally {
        btn.disabled = false;
        input.focus();
    }
}

let allAdminCases = [];

async function loadAllCases() {
    const container = document.getElementById('admin-cases-container');
    if (!container) return;
    if (!isAdmin) {
        container.innerHTML = '<div class="result-box error">Unauthorized Access. Department ID required.</div>';
        return;
    }

    container.innerHTML = '<p>Loading cases...</p>';
    try {
        await waitRandomBuffer();
        const data = await api('/all-cases');
        if (data.success) {
            allAdminCases = data.cases;
            renderCases();
        } else {
            container.innerHTML = '<div class="result-box error">Failed to load cases.</div>';
        }
    } catch (err) {
        container.innerHTML = '<div class="result-box error">Server Connection Error.</div>';
    }
}

async function renderCases(withBuffer = false) {
    const container = document.getElementById('admin-cases-container');
    const catSelect = document.getElementById('sort-category');
    const dateSelect = document.getElementById('sort-date');
    if (!container || !catSelect || !dateSelect) return;

    if (withBuffer) {
        await waitRandomBuffer();
    }

    const catFilter = catSelect.value;
    const dateSort = dateSelect.value;

    let filtered = allAdminCases.slice();
    if (catFilter !== 'all') {
        filtered = filtered.filter(c => c.category === catFilter);
    }

    filtered.sort((a, b) => {
        const d1 = new Date(a.date_filed || 0);
        const d2 = new Date(b.date_filed || 0);
        return dateSort === 'asc' ? d1 - d2 : d2 - d1;
    });

    if (filtered.length === 0) {
        container.innerHTML = '<div class="result-box">No cases found matching criteria.</div>';
        return;
    }

    let htmlString = '';
    filtered.forEach(c => {
        const formattedDate = c.date_filed ? new Date(c.date_filed).toLocaleString() : 'N/A';
        const tintClass = getCaseTintClass(c.category);
        htmlString += `
            <div class="case-card ${tintClass}">
                <div class="case-header">
                    <div>
                        <h3>Case ID: ${c.case_id}</h3>
                        <small>Progress ID: <strong>${c.progress_id}</strong> | Category: <strong>${esc(c.category || 'N/A')}</strong></small><br>
                        <small>Filed On: ${formattedDate} | Owner: ${esc(c.owner_userid)}</small>
                    </div>
                    <span class="status-badge bg-${c.status}">${c.status}</span>
                </div>
                <div>
                    ${esc(c.description).replace(/\n/g, '<br>')}
                </div>
                <div class="update-bar">
                    <select id="status-select-${c.case_id}" aria-label="Status for case ${c.case_id}" class="custom-select">
                        <option value="Beginning" ${c.status === 'Beginning' ? 'selected' : ''}>Beginning</option>
                        <option value="Hearing" ${c.status === 'Hearing' ? 'selected' : ''}>Hearing</option>
                        <option value="Closed" ${c.status === 'Closed' ? 'selected' : ''}>Closed</option>
                    </select>
                    <input type="date" id="date-select-${c.case_id}" class="custom-select" value="${c.next_hearing_date || ''}" aria-label="Next hearing date for case ${c.case_id}">
                    <button class="btn btn-success" onclick="updateScale('${c.case_id}')">Update Status</button>
                </div>
            </div>
        `;
    });

    container.innerHTML = htmlString;
}

async function updateScale(caseId) {
    const newStatus = document.getElementById(`status-select-${caseId}`).value;
    const newDate = document.getElementById(`date-select-${caseId}`).value;
    try {
        const data = await api('/update-case-status', { case_id: caseId, status: newStatus, next_hearing_date: newDate });
        if (data.success) {
            await showNotice({ kind: 'success', title: 'Case status updated', message: `Case ${caseId} is now ${newStatus}.` });
            loadAllCases();
        } else {
            showNotice({ title: 'Status not updated', message: data.message });
        }
    } catch (e) {
        showNotice({ title: 'Could not reach the server', message: 'Check your connection and try again.' });
    }
}
