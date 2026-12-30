const crypto = require('crypto');
const path = require('path');
const express = require('express');
const auth = require('./auth');
const payments = require('./payments');
const { LIVE, getStore } = require('./store');

const app = express();
app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody ??= buf; } }));
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

const AVAILABILITY = ['available', 'busy', 'unavailable'];
const CASE_STATUS = ['Beginning', 'Hearing', 'Closed'];

// ---------- Helpers ----------
const text = (value, max) => String(value ?? '').trim().slice(0, max);
const fail = (res, status, message) => res.status(status).json({ success: false, message });

function sessionSecret() {
    if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
    if (LIVE) throw new Error('SESSION_SECRET is not set');
    return 'local-development-only';
}

function currentSession(req) {
    // Firebase Hosting only forwards a cookie named __session
    const cookie = (req.headers.cookie || '').split('; ').find(c => c.startsWith('__session='));
    return auth.readSession(cookie?.slice('__session='.length), sessionSecret());
}

// role: 'client', 'lawyer', 'admin', or nothing for anyone logged in
const allow = (role) => (req, res, next) => {
    req.user = currentSession(req);
    if (!req.user) return fail(res, 401, 'Please log in again');
    if (role && req.user.role !== role) return fail(res, 403, 'Your account cannot do this');
    next();
};

function newId(prefix) {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return prefix + Array.from({ length: 8 }, () => letters[crypto.randomInt(letters.length)]).join('');
}

// Returns the cleaned profile, or null when something is missing or out of range
function cleanProfile(body) {
    const years = Number(body.experience_years);
    const cost = Number(body.typical_case_cost_inr);
    const profile = {
        name: text(body.name, 80),
        gender: text(body.gender, 10),
        city: text(body.city, 60),
        state: text(body.state, 60),
        experience_years: years,
        experience: `${years} ${years === 1 ? 'Year' : 'Years'}`,
        typical_case_cost_inr: cost,
        profile_complete: true
    };
    const valid = profile.name && ['Female', 'Male', 'Other'].includes(profile.gender) && profile.city && profile.state
        && text(body.experience_years, 9) !== '' && Number.isInteger(years) && years >= 0 && years <= 70
        && Number.isInteger(cost) && cost >= 1 && cost <= 100000000;
    return valid ? profile : null;
}

const availabilityOf = lawyer => lawyer.availability || (lawyer.available === false ? 'unavailable' : 'available');

// ---------- Accounts ----------
// ponytail: per-instance counter, move to Firestore if the function ever scales past a few instances
const failedLogins = new Map();

app.post('/api/login', async (req, res) => {
    const userid = text(req.body?.userid, 60);
    const password = String(req.body?.password ?? '').slice(0, 200);
    if (!userid || userid.includes('/') || !password) return fail(res, 401, 'Invalid credentials');
    const tries = failedLogins.get(userid);
    if (tries?.count >= 8 && Date.now() - tries.at < 15 * 60 * 1000) return fail(res, 429, 'Too many attempts. Try again in 15 minutes');

    const db = getStore();
    const user = await db.get('users', userid);
    if (!user || !auth.checkPassword(password, user.password)) {
        if (failedLogins.size > 10000) failedLogins.clear();
        failedLogins.set(userid, { count: (tries?.count || 0) + 1, at: Date.now() });
        return fail(res, 401, 'Invalid credentials');
    }
    // The starter admin password was public, so it must be replaced before it works on the live site
    if (LIVE && user.is_admin && password.length < 10) return fail(res, 403, 'Set a new admin password first. See the README');
    failedLogins.delete(userid);
    if (!auth.isHashed(user.password)) await db.update('users', userid, { password: auth.hashPassword(password) });

    const role = user.is_admin ? 'admin' : user.is_prosecutor ? 'lawyer' : 'client';
    res.cookie('__session', auth.signSession({ id: userid, role }, sessionSecret()), {
        httpOnly: true, secure: LIVE, sameSite: 'lax', maxAge: auth.WEEK_S * 1000, encode: String
    });
    res.json({ success: true, userid, is_admin: role === 'admin', is_prosecutor: role === 'lawyer' });
});

app.post('/api/logout', (req, res) => {
    res.clearCookie('__session');
    res.json({ success: true });
});

app.post('/api/register', async (req, res) => {
    const b = req.body || {};
    const userid = text(b.userid, 40);
    const aadhar_number = text(b.aadhar_number, 12);
    const password = String(b.password ?? '');
    if (!/^[\w.-]{2,40}$/.test(userid)) return fail(res, 400, 'User ID can use letters, numbers, dots, dashes and underscores');
    if (!/^\d{12}$/.test(aadhar_number)) return fail(res, 400, 'Aadhar number must be exactly 12 digits');
    if (password.length < 8 || password.length > 200) return fail(res, 400, 'Password must be at least 8 characters');

    const db = getStore();
    const taken = 'User ID or Aadhar already exists';
    if ((await db.where('users', 'aadhar_number', aadhar_number)).length) return fail(res, 400, taken);
    const created = await db.create('users', userid, {
        userid, aadhar_number, email: text(b.email, 120), phone: text(b.phone, 20), gender: text(b.gender, 10),
        age: Number(b.age) || null, location: text(b.location, 120), password: auth.hashPassword(password)
    });
    if (!created) return fail(res, 400, taken);
    res.json({ success: true, message: 'User registered successfully' });
});

// ---------- Cases ----------
app.get('/api/case-status/:progressId', async (req, res) => {
    const [c] = await getStore().where('cases', 'progress_id', req.params.progressId);
    if (!c) return fail(res, 404, 'Case not found for the given Progress ID');
    res.json({ success: true, status: c.status, next_hearing_date: c.next_hearing_date || null });
});

app.post('/api/file-case', allow('client'), async (req, res) => {
    const b = req.body;
    const category = text(b.category, 40);
    const victim = text(b.victim_name, 100);
    const phone = text(b.phone_number, 15);
    const relationship = text(b.relationship, 50);
    const details = text(b.description, 5000);
    if (!category || !victim || !phone || !relationship || !details) return fail(res, 400, 'Fill in every field');
    const case_id = newId('IND-');
    const progress_id = newId('PG-');
    await getStore().set('cases', case_id, {
        case_id, progress_id, status: 'Beginning', category, date_filed: new Date().toISOString(),
        description: `Category: ${category}\nVictim: ${victim}\nPhone: ${phone}\nRelationship: ${relationship}\n\nAdditional Details:\n${details}`,
        owner_userid: req.user.id, prosecutor_id: null
    });
    res.json({ success: true, progress_id, case_id });
});

app.get('/api/case-details/:progressId', allow(), async (req, res) => {
    const [c] = await getStore().where('cases', 'progress_id', req.params.progressId);
    if (!c || c.owner_userid !== req.user.id) return fail(res, 403, "Case either doesn't exist or doesn't belong to you.");
    res.json({ success: true, description: c.description });
});

app.get('/api/my-cases', allow(), async (req, res) => {
    res.json({ success: true, cases: await getStore().where('cases', 'owner_userid', req.user.id) });
});

app.get('/api/all-cases', allow('admin'), async (req, res) => {
    res.json({ success: true, cases: await getStore().all('cases') });
});

app.post('/api/update-case-status', allow('admin'), async (req, res) => {
    const { case_id, status } = req.body;
    const date = text(req.body.next_hearing_date, 10);
    if (!CASE_STATUS.includes(status) || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) return fail(res, 400, 'Invalid status or date');
    const db = getStore();
    if (!await db.get('cases', text(case_id, 60) || '-')) return fail(res, 404, 'Case not found');
    await db.update('cases', case_id, { status, next_hearing_date: date });
    res.json({ success: true });
});

// ---------- Lawyers ----------
app.get('/api/prosecutors', allow(), async (req, res) => {
    const lawyers = (await getStore().all('prosecutors')).filter(p => p.profile_complete !== false);
    res.json({ success: true, prosecutors: lawyers.map(({ email, phone, age, ...p }) => ({ ...p, availability: availabilityOf(p) })) });
});

app.get('/api/prosecutor-profile', allow('lawyer'), async (req, res) => {
    const profile = await getStore().get('prosecutors', req.user.id);
    if (!profile) return fail(res, 404, 'Lawyer account not found');
    res.json({ success: true, profile: { ...profile, availability: availabilityOf(profile) } });
});

app.post('/api/prosecutor-profile', allow('lawyer'), async (req, res) => {
    const profile = cleanProfile(req.body);
    if (!profile) return fail(res, 400, 'Fill in every field with valid details');
    await getStore().update('prosecutors', req.user.id, profile);
    res.json({ success: true });
});

app.post('/api/prosecutor-availability', allow('lawyer'), async (req, res) => {
    const { availability } = req.body;
    if (!AVAILABILITY.includes(availability)) return fail(res, 400, 'Unknown status');
    await getStore().update('prosecutors', req.user.id, { availability });
    res.json({ success: true });
});

app.get('/api/prosecutor-cases', allow('lawyer'), async (req, res) => {
    res.json({ success: true, cases: await getStore().where('cases', 'prosecutor_id', req.user.id) });
});

app.post('/api/assign-prosecutor', allow('client'), async (req, res) => {
    const db = getStore();
    const c = await db.get('cases', text(req.body.case_id, 60) || '-');
    if (!c || c.owner_userid !== req.user.id) return fail(res, 403, 'Case not found or unauthorized access');
    if (c.payment_status === 'paid') return fail(res, 409, `${c.prosecutor_name} is already hired and paid for this case`);
    const lawyer = await db.get('prosecutors', text(req.body.prosecutor_id, 60) || '-');
    if (!lawyer || lawyer.profile_complete === false) return fail(res, 404, 'Lawyer not found');
    if (availabilityOf(lawyer) === 'unavailable') return fail(res, 409, `${lawyer.name} is not available right now`);
    // The cost is fixed at hiring, so later profile changes don't alter this case
    const agreed_cost = Number(lawyer.typical_case_cost_inr) || null;
    await db.update('cases', c.case_id, { prosecutor_id: lawyer.id, prosecutor_name: lawyer.name, agreed_cost, payment_status: 'unpaid' });
    res.json({ success: true, agreed_cost });
});

// ---------- Payments ----------
async function markPaid(order, paymentId) {
    const db = getStore();
    await db.update('payments', order.order_id, { status: 'paid', payment_id: paymentId, paid_at: new Date().toISOString() });
    await db.update('cases', order.case_id, {
        payment_status: 'paid', payment_test: Boolean(order.test), payment_id: paymentId,
        prosecutor_id: order.prosecutor_id, prosecutor_name: order.prosecutor_name, agreed_cost: order.amount / 100
    });
}

app.post('/api/payments/order', allow('client'), async (req, res) => {
    const mode = payments.mode();
    if (!mode) return fail(res, 503, 'Online payment is not set up yet. Your lawyer is still hired');
    const db = getStore();
    const c = await db.get('cases', text(req.body.case_id, 60) || '-');
    if (!c || c.owner_userid !== req.user.id) return fail(res, 403, 'Case not found or unauthorized access');
    if (!c.prosecutor_id || !c.agreed_cost) return fail(res, 409, 'Hire a lawyer with a listed cost first');
    if (c.payment_status === 'paid') return fail(res, 409, 'This case is already paid');

    const amount = c.agreed_cost * 100;
    // Reuse the open order, so one case can't be charged twice
    let order = c.order_id && await db.get('payments', c.order_id);
    const test = mode === 'test';
    if (!order || order.status !== 'created' || Boolean(order.test) !== test || order.amount !== amount || order.prosecutor_id !== c.prosecutor_id) {
        const created = test ? { id: payments.testId('order') } : await payments.createOrder(c.agreed_cost, c.case_id);
        order = {
            order_id: created.id, test, case_id: c.case_id, userid: req.user.id, amount, status: 'created',
            prosecutor_id: c.prosecutor_id, prosecutor_name: c.prosecutor_name, created_at: new Date().toISOString()
        };
        await db.set('payments', order.order_id, order);
        await db.update('cases', c.case_id, { order_id: order.order_id });
    }
    res.json({ success: true, test, key: process.env.RAZORPAY_KEY_ID, order_id: order.order_id, amount, lawyer: c.prosecutor_name });
});

app.post('/api/payments/verify', allow('client'), async (req, res) => {
    const orderId = text(req.body.razorpay_order_id, 60);
    const paymentId = text(req.body.razorpay_payment_id, 60);
    const order = orderId && await getStore().get('payments', orderId);
    if (!order || order.userid !== req.user.id) return fail(res, 404, 'Payment not found');
    if (order.status !== 'paid' && order.test) {
        if (payments.mode() !== 'test') return fail(res, 400, 'Test payments are turned off');
        if (req.body.test_result !== 'success') return fail(res, 402, 'The test payment was declined. You can try again');
        await markPaid(order, payments.testId('pay'));
    } else if (order.status !== 'paid') {
        if (!payments.isCheckoutSignatureValid(orderId, paymentId, req.body.razorpay_signature)) return fail(res, 400, 'Payment could not be verified');
        if (!await payments.settle(paymentId, order)) return fail(res, 402, 'Payment is still pending. It will update here once it completes');
        await markPaid(order, paymentId);
    }
    res.json({ success: true });
});

// Razorpay calls this too, so a payment still counts if the client closes the page early
app.post('/api/payments/webhook', async (req, res) => {
    if (!payments.isWebhookSignatureValid(req.rawBody || '', req.get('x-razorpay-signature'))) return fail(res, 400, 'Bad signature');
    if (req.body.event === 'order.paid') {
        const payment = req.body.payload.payment.entity;
        const order = await getStore().get('payments', payment.order_id);
        if (order && order.status !== 'paid') await markPaid(order, payment.id);
    }
    res.json({ success: true });
});

// ---------- Messages (one chat per client and lawyer) ----------
async function findChat(req) {
    const other = text(req.params.other, 60);
    const lawyerSide = req.user.role === 'lawyer';
    const client = lawyerSide ? other : req.user.id;
    const lawyer = lawyerSide ? req.user.id : other;
    const id = `${encodeURIComponent(client)}~${encodeURIComponent(lawyer)}`;
    return { id, client, lawyer, side: lawyerSide ? 'lawyer' : 'client', chat: await getStore().get('chats', id) };
}

const chatUsers = [allow(), (req, res, next) => (req.user.role === 'admin' ? fail(res, 403, 'Admins cannot open chats') : next())];

app.get('/api/chats', chatUsers, async (req, res) => {
    const side = req.user.role === 'lawyer' ? 'lawyer' : 'client';
    const chats = await getStore().where('chats', side, req.user.id);
    res.json({
        success: true,
        chats: chats.sort((a, b) => b.last_at - a.last_at).map(c => ({
            other: side === 'lawyer' ? c.client : c.lawyer,
            name: side === 'lawyer' ? c.client : c.lawyer_name,
            last_text: c.last_text,
            last_at: c.last_at,
            unread: c.last_from !== req.user.id && c.last_at > (c[`${side}_seen`] || 0)
        }))
    });
});

app.get('/api/chats/:other', chatUsers, async (req, res) => {
    const { id, side, chat } = await findChat(req);
    if (!chat) return res.json({ success: true, messages: [] });
    const db = getStore();
    const messages = await db.messages(id, Number(req.query.after) || 0);
    if (chat.last_at > (chat[`${side}_seen`] || 0)) await db.update('chats', id, { [`${side}_seen`]: chat.last_at });
    res.json({ success: true, messages });
});

app.post('/api/chats/:other', chatUsers, async (req, res) => {
    const body = text(req.body.text, 2000);
    if (!body) return fail(res, 400, 'Write a message first');
    const db = getStore();
    const { id, client, lawyer, side, chat } = await findChat(req);
    // Keeps messages in order even when two arrive in the same millisecond
    const at = Math.max(Date.now(), (chat?.last_at || 0) + 1);
    const message = { from: req.user.id, text: body, at };
    const latest = { last_text: body.slice(0, 80), last_from: req.user.id, last_at: at, [`${side}_seen`]: at };
    if (chat) {
        await db.addMessage(id, message);
        await db.update('chats', id, latest);
    } else {
        if (side === 'lawyer') return fail(res, 403, 'A client has to message you first');
        const profile = await db.get('prosecutors', lawyer || '-');
        if (!profile || profile.profile_complete === false) return fail(res, 404, 'Lawyer not found');
        await db.set('chats', id, { client, lawyer, lawyer_name: profile.name, ...latest });
        await db.addMessage(id, message);
    }
    res.json({ success: true, message });
});

app.use('/api', (req, res) => fail(res, 404, 'Unknown API route'));
app.use('/api', (err, req, res, next) => {
    if (err.status === 400) return fail(res, 400, 'Invalid request');
    console.error(err);
    fail(res, 500, 'Something went wrong. Please try again');
});

module.exports = { app };

if (require.main === module) {
    app.use(express.static(path.join(__dirname, 'public')));
    const port = process.env.PORT || 3000;
    app.listen(port, (err) => {
        if (err) {
            console.error(err.code === 'EADDRINUSE'
                ? `Port ${port} is already used by another server, so this one did not start.\nStop the other one first: kill $(lsof -t -iTCP:${port} -sTCP:LISTEN)`
                : err);
            process.exit(1);
        }
        console.log(`Prosecutor Now is running on http://localhost:${port}`);
        console.log(`Data: ${LIVE ? 'live Firestore' : 'local file'}. Payments: ${{ razorpay: 'Razorpay', test: 'test checkout, no real money' }[payments.mode()] || 'not set up'}.`);
    });
}
