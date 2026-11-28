let currentUser = localStorage.getItem('currentUser');
let isAdmin = localStorage.getItem('isAdmin') === 'true';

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

document.addEventListener('DOMContentLoaded', () => {
    if (currentUser) {
        const userControls = document.getElementById('user-controls');
        if (userControls) userControls.classList.add('hidden');

        const loggedInControls = document.getElementById('logged-in-controls');
        if (loggedInControls) loggedInControls.classList.remove('hidden');

        const logoutPill = document.getElementById('logout-pill-btn');
        if (logoutPill) logoutPill.classList.remove('hidden');

        const welcomeMsg = document.getElementById('welcome-msg');
        if (welcomeMsg) welcomeMsg.innerText = `Welcome, ${currentUser}`;

        const adminBtn = document.getElementById('btn-admin');
        const fileBtn = document.getElementById('btn-file-case');
        const prosBtn = document.getElementById('btn-prosecutor');

        if (isAdmin && adminBtn) {
            adminBtn.classList.remove('hidden');
            if (fileBtn) fileBtn.classList.add('hidden');
            if (prosBtn) prosBtn.classList.add('hidden');
        } else {
            if (adminBtn) adminBtn.classList.add('hidden');
            if (fileBtn) fileBtn.classList.remove('hidden');
            if (prosBtn) prosBtn.classList.remove('hidden');
        }

        if (!window.location.pathname.includes('file-case.html')) {
            loadMyCases(false);
        }
    } else {
        // If not logged in and on the file-case page, redirect back
        if (window.location.pathname.includes('file-case.html')) {
            alert("You must be logged in to file a case.");
            window.location.href = 'index.html';
        }
    }
});

function showModal(id) {
    document.getElementById(id).classList.remove('hidden');
}

function hideModal(id) {
    document.getElementById(id).classList.add('hidden');
}

function showSection(sectionId) {
    const sections = document.querySelectorAll('.content-section');
    sections.forEach(s => s.classList.add('hidden'));

    const target = document.getElementById(sectionId);
    if (target) {
        target.classList.remove('hidden');
    }

    if (sectionId === 'my-cases-section') {
        loadMyCases(true);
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
    if (!progressId) return alert('Please enter a Progress ID');

    const btn = document.querySelector('.search-btn');
    const oldText = btn.innerText;
    btn.innerText = "Checking...";

    try {
        await waitRandomBuffer();
        const response = await fetch(`/api/case-status/${progressId}`);
        const data = await response.json();

        if (data.success) {
            let hearingStr = data.next_hearing_date ? `<br><strong>Next Hearing:</strong> <span style="font-size:1.1rem; color:var(--primary-color);">${data.next_hearing_date}</span>` : '';
            showResult('status-result', `<strong>Case Phase Status:</strong> <span style="font-size:1.1rem; color:var(--text-color);">${data.status}</span>${hearingStr}<br><br><small style="color: #475569;">(Only the status phase is visible. Description details remain hidden for unauthorized users)</small>`);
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
    if (!progressId) return alert('Please enter your Progress ID');
    if (!currentUser) return alert('You must be logged in to view details');

    const btn = document.querySelectorAll('.search-btn')[1];
    const oldText = btn.innerText;
    btn.innerText = "Fetching Details...";

    try {
        await waitRandomBuffer();
        const response = await fetch(`/api/case-details/${progressId}/${currentUser}`);
        const data = await response.json();

        if (data.success) {
            showResult('details-result', `<strong>Case Description Details:</strong><br><br><div style="background: rgba(0,0,0,0.03); padding: 15px; border-radius: 8px; border-left: 3px solid var(--primary-color);">${data.description.replace(/\n/g, '<br>')}</div>`);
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
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userid, password })
        });
        const data = await response.json();

        if (data.success) {
            currentUser = data.userid;
            isAdmin = data.is_admin;
            localStorage.setItem('currentUser', currentUser);
            localStorage.setItem('isAdmin', isAdmin);

            hideModal('login-modal');

            if (isAdmin) {
                window.location.href = 'admin.html';
                return;
            }

            document.getElementById('user-controls').classList.add('hidden');
            document.getElementById('logged-in-controls').classList.remove('hidden');
            const logoutPill = document.getElementById('logout-pill-btn');
            if (logoutPill) logoutPill.classList.remove('hidden');
            const welcomeMsg = document.getElementById('welcome-msg');
            if (welcomeMsg) welcomeMsg.innerText = `Welcome, ${currentUser}`;

            const fileBtn = document.getElementById('btn-file-case');
            const prosBtn = document.getElementById('btn-prosecutor');
            if (fileBtn) fileBtn.classList.remove('hidden');
            if (prosBtn) prosBtn.classList.remove('hidden');

            document.getElementById('login-form').reset();

            document.getElementById('status-result').classList.add('hidden');
            document.getElementById('details-result').classList.add('hidden');

            if (!window.location.pathname.includes('file-case.html')) {
                loadMyCases();
            }
        } else {
            alert(data.message || 'Login Failed');
        }
    } catch (err) {
        alert('Server Error');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const userid = document.getElementById('reg-userid').value.trim();
    const aadhar_number = document.getElementById('reg-aadhar').value.trim();
    const password = document.getElementById('reg-password').value;

    try {
        const response = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userid, aadhar_number, password })
        });
        const data = await response.json();

        if (data.success) {
            alert('Registration successful! You can now log in.');
            hideModal('register-modal');
            showModal('login-modal');
            document.getElementById('register-form').reset();
            document.getElementById('login-userid').value = userid;
        } else {
            alert(data.message || 'Registration Failed');
        }
    } catch (err) {
        alert('Server Error');
    }
}

function logout() {
    currentUser = null;
    isAdmin = false;
    localStorage.removeItem('currentUser');
    localStorage.removeItem('isAdmin');

    const userControls = document.getElementById('user-controls');
    if (userControls) userControls.classList.remove('hidden');

    const loggedInControls = document.getElementById('logged-in-controls');
    if (loggedInControls) loggedInControls.classList.add('hidden');

    const logoutPill = document.getElementById('logout-pill-btn');
    if (logoutPill) logoutPill.classList.add('hidden');

    showSection('default-section');

    const secureProgressInput = document.getElementById('secure-progress-id-input');
    if (secureProgressInput) secureProgressInput.value = '';

    const detailsResult = document.getElementById('details-result');
    if (detailsResult) detailsResult.classList.add('hidden');

    const myCasesList = document.getElementById('my-cases-list');
    if (myCasesList) myCasesList.innerHTML = '';
}

function getCaseTintClass(category) {
    const cat = (category || '').toLowerCase();
    if (cat.includes('domestic') || cat.includes('family') || cat.includes('civil')) {
        return 'case-tint-domestic';
    }
    if (cat.includes('corporate') || cat.includes('business')) {
        return 'case-tint-corporate';
    }
    if (cat.includes('crim')) {
        return 'case-tint-criminal';
    }
    return '';
}

async function loadMyCases(showBuffer = false) {
    const myCasesList = document.getElementById('my-cases-list');
    if (!myCasesList || !currentUser) return;

    myCasesList.innerHTML = '<p>Loading your cases...</p>';

    try {
        if (showBuffer) await waitRandomBuffer();
        const response = await fetch(`/api/my-cases/${currentUser}`);
        const data = await response.json();

        if (data.success) {
            if (data.cases.length === 0) {
                myCasesList.innerHTML = '<div class="result-box">No previously filed cases found under this account.</div>';
                return;
            }

            let htmlString = '';
            data.cases.forEach(c => {
                let hearingStr = c.next_hearing_date ? `<strong>Next Hearing:</strong> <span style="color:var(--primary-color);">${c.next_hearing_date}</span><br>` : '';
                let prosStr = c.prosecutor_id ? `<strong>Prosecutor ID:</strong> <span style="color:var(--text-color);">${c.prosecutor_id}</span><br>` : '';
                const tintClass = getCaseTintClass(c.category);
                htmlString += `
                    <div class="result-box ${tintClass}" style="margin-bottom: 15px;">
                        <strong>Case ID:</strong> ${c.case_id} <br>
                        <strong>Progress ID:</strong> <span style="color:var(--text-color);">${c.progress_id}</span><br>
                        <strong>Category:</strong> ${c.category || 'Other'} <br>
                        <strong>Status Phase:</strong> ${c.status} <br>
                        ${hearingStr}
                        ${prosStr}
                        <hr style="border-color: rgba(0,0,0,0.1); margin: 10px 0;">
                        <strong>Description Details:</strong><br>
                        <small style="color:#475569;">${c.description.replace(/\n/g, '<br>')}</small>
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
        alert("You must be logged in.");
        return;
    }

    const btn = document.getElementById('submit-case-btn');
    const oldText = btn.innerText;
    btn.innerText = "Submitting...";
    btn.disabled = true;

    const payload = {
        userid: currentUser,
        category: document.getElementById('fc-category').value,
        victim_name: document.getElementById('fc-victim').value.trim(),
        phone_number: document.getElementById('fc-phone').value.trim(),
        relationship: document.getElementById('fc-relation').value.trim(),
        description: document.getElementById('fc-desc').value.trim()
    };

    try {
        const response = await fetch('/api/file-case', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await response.json();

        if (data.success) {
            document.getElementById('file-case-form').reset();
            showResult('new-case-result', `<strong>Case Filed Successfully!</strong><br><br>
            Your Unique Case ID: <span style="color:var(--primary-color); font-weight:bold;">${data.case_id}</span><br>
            Your Tracking Progress ID: <span style="color:var(--text-color); font-weight:bold;">${data.progress_id}</span><br><br>
            <small>Please save these IDs. They will not be shown again.</small>`);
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
    pill.setAttribute('aria-expanded', String(isOpen));
    const content = pill.querySelector('.why-project-content');
    if (content) content.setAttribute('aria-hidden', String(!isOpen));
}

function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const stack = document.getElementById('sidebar-stack');
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    const bgAnim = document.querySelector('.background-animation');
    const mainContent = document.querySelector('.main-content-area');
    if (sidebar) {
        sidebar.classList.toggle('collapsed');
        const isCollapsed = sidebar.classList.contains('collapsed');
        if (stack) {
            stack.classList.toggle('collapsed-stack', isCollapsed);
        }
        if (bgAnim) {
            bgAnim.classList.toggle('expanded', !isCollapsed);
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

// Cursor Y-axis light refraction & glow on the left glassmorphic navbar (minimised only)
(function initNavbarLightRefraction() {
    let rafId = null;
    let lastY = window.innerHeight * 0.5;
    let lastX = window.innerWidth * 0.5;

    function updateLight() {
        rafId = null;
        const sidebar = document.getElementById('sidebar');
        const bgAnim = document.querySelector('.background-animation');
        if (!sidebar || !sidebar.classList.contains('collapsed')) return;

        const rect = sidebar.getBoundingClientRect();
        if (rect.height <= 0) return;

        const relY = lastY - rect.top;
        const clampedY = Math.max(-40, Math.min(rect.height + 40, relY));
        const yNorm = Math.max(0, Math.min(1, relY / rect.height));

        // 2D distance from cursor to the navbar pill bounding box
        const dx = Math.max(rect.left - lastX, 0, lastX - rect.right);
        const dy = Math.max(rect.top - lastY, 0, lastY - rect.bottom);
        const dist = Math.hypot(dx, dy);

        // Nonlinear proximity ramp: brighter when close, subtle when far
        const proximity = Math.max(0, 1 - dist / 460);
        const boosted = Math.pow(proximity, 1.5);
        const glowStrength = 0.22 + boosted * 1.45;
        const bgIntensity = 0.2 + boosted * 0.95;

        sidebar.style.setProperty('--cursor-y', `${clampedY.toFixed(1)}px`);
        sidebar.style.setProperty('--cursor-y-norm', yNorm.toFixed(3));
        sidebar.style.setProperty('--glow-strength', glowStrength.toFixed(3));

        if (bgAnim) {
            bgAnim.style.setProperty('--bg-glow-intensity', bgIntensity.toFixed(3));
        }
        document.documentElement.style.setProperty('--bg-glow-intensity', bgIntensity.toFixed(3));
    }

    window.addEventListener('mousemove', (e) => {
        lastX = e.clientX;
        lastY = e.clientY;
        if (!rafId) {
            rafId = requestAnimationFrame(updateLight);
        }
    }, { passive: true });

    document.addEventListener('mouseleave', () => {
        const sidebar = document.getElementById('sidebar');
        const bgAnim = document.querySelector('.background-animation');
        if (sidebar && sidebar.classList.contains('collapsed')) {
            sidebar.style.setProperty('--glow-strength', '0.22');
        }
        if (bgAnim) {
            bgAnim.style.setProperty('--bg-glow-intensity', '0.2');
        }
        document.documentElement.style.setProperty('--bg-glow-intensity', '0.2');
    });
})();

// =========================================================
// Embedded Prosecutor Recruitment & Admin Dashboard Logic
// =========================================================
async function loadUserCasesAndProsecutors() {
    if (!currentUser) return;
    try {
        await waitRandomBuffer();
        const caseRes = await fetch(`/api/my-cases/${currentUser}`);
        const caseData = await caseRes.json();

        const selectElement = document.getElementById('user-cases-select');
        if (selectElement && caseData.success) {
            const userCasesData = caseData.cases;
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
            }
        }

        const prosRes = await fetch('/api/prosecutors');
        const prosData = await prosRes.json();
        const prosList = document.getElementById('prosecutors-list');

        if (prosList && prosData.success) {
            prosList.innerHTML = '';
            prosData.prosecutors.forEach(p => {
                const spec = (p.specialty || '').toLowerCase();
                let tagClass = '';
                let cardTint = '';
                if (spec.includes('domestic') || spec.includes('family') || spec.includes('civil')) {
                    tagClass = 'tag-domestic';
                    cardTint = 'case-tint-domestic';
                } else if (spec.includes('corporate') || spec.includes('business')) {
                    tagClass = 'tag-corporate';
                    cardTint = 'case-tint-corporate';
                } else if (spec.includes('crim')) {
                    tagClass = 'tag-criminal';
                    cardTint = 'case-tint-criminal';
                }

                prosList.innerHTML += `
                    <div class="prosecutor-card ${cardTint}">
                        <div class="prosecutor-info">
                            <h3>${p.name}</h3>
                            <p>Experience: <strong>${p.experience}</strong></p>
                            <span class="specialty-badge ${tagClass}">${p.specialty}</span>
                        </div>
                        <button class="btn btn-primary" onclick="recruitProsecutor('${p.id}')">Recruit for Case</button>
                    </div>
                `;
            });
        }
    } catch (e) {
        console.error(e);
    }
}

async function recruitProsecutor(prosecutorId) {
    const selectElement = document.getElementById('user-cases-select');
    const caseId = selectElement ? selectElement.value : '';

    if (!caseId) {
        alert("Please select a case from the dropdown first before recruiting.");
        return;
    }

    if (!confirm(`Are you sure you want to recruit this prosecutor for Case ID ${caseId}?`)) return;

    try {
        const response = await fetch('/api/assign-prosecutor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                case_id: caseId,
                prosecutor_id: prosecutorId,
                userid: currentUser
            })
        });
        const data = await response.json();
        if (data.success) {
            showResult('hire-result', `<strong>Prosecutor Assigned!</strong><br><br>${data.message}`);
            loadMyCases();
        } else {
            showResult('hire-result', data.message || 'Assignment failed', true);
        }
    } catch (e) {
        showResult('hire-result', 'Connection Error', true);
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
        const res = await fetch('/api/all-cases');
        const data = await res.json();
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
                        <h3 style="margin:0 0 5px 0; color: var(--primary-color);">Case ID: ${c.case_id}</h3>
                        <small style="color: #94a3b8;">Progress ID: <strong>${c.progress_id}</strong> | Category: <strong>${c.category || 'N/A'}</strong></small><br>
                        <small style="color: #94a3b8;">Filed On: ${formattedDate} | Owner: ${c.owner_userid}</small>
                    </div>
                    <span class="status-badge bg-${c.status}">${c.status}</span>
                </div>
                <div style="color: var(--text-color); font-size: 0.95rem; margin-bottom: 10px;">
                    ${c.description.replace(/\n/g, '<br>')}
                </div>
                <div class="update-bar">
                    <select id="status-select-${c.case_id}" class="custom-select" style="max-width:150px; padding: 10px;">
                        <option value="Beginning" ${c.status === 'Beginning' ? 'selected' : ''}>Beginning</option>
                        <option value="Hearing" ${c.status === 'Hearing' ? 'selected' : ''}>Hearing</option>
                        <option value="Closed" ${c.status === 'Closed' ? 'selected' : ''}>Closed</option>
                    </select>
                    <input type="date" id="date-select-${c.case_id}" class="custom-select" style="max-width:170px; padding: 10px;" value="${c.next_hearing_date || ''}" title="Next Hearing Date">
                    <button class="btn btn-success" style="padding: 10px 18px;" onclick="updateScale('${c.case_id}')">Update Status</button>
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
        const res = await fetch('/api/update-case-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ case_id: caseId, status: newStatus, next_hearing_date: newDate })
        });
        const data = await res.json();
        if (data.success) {
            alert('Status officially updated!');
            loadAllCases();
        } else {
            alert(data.message || 'Update failed');
        }
    } catch (e) {
        alert('Error communicating with server');
    }
}
