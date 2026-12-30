// Run with: npm test. Uses a temporary data file and a fake Razorpay, so nothing real is touched.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-'));
const captured = { status: 'captured' };
let orders = 0;
const razorpay = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; }).on('end', () => {
        const b = body ? JSON.parse(body) : {};
        const reply = req.url === '/orders' ? { id: `order_${++orders}`, amount: b.amount }
            : req.url.endsWith('/capture') ? { order_id: 'order_1', amount: b.amount, status: 'captured' }
                : { order_id: 'order_1', amount: 2500000, status: captured.status };
        res.setHeader('Content-Type', 'application/json').end(JSON.stringify(reply));
    });
}).listen(0);

Object.assign(process.env, {
    LOCAL_DATA_FILE: path.join(dir, 'data.json'), RAZORPAY_API_URL: `http://localhost:${razorpay.address().port}`,
    RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'secret', RAZORPAY_WEBHOOK_SECRET: 'hook'
});
const { app } = require('./server');
const { hmac } = require('./auth');
const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
test.after(() => { server.close(); razorpay.close(); fs.rmSync(dir, { recursive: true }); });

const send = async (cookie, url, body, headers = {}) => {
    const res = await fetch(base + url, {
        method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', cookie: cookie || '', ...headers },
        body: body && JSON.stringify(body)
    });
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], ...await res.json() };
};
const login = async (userid, password) => (await send('', '/login', { userid, password })).cookie;
const profile = { name: 'Adv. Asha', gender: 'Female', city: 'Pune', state: 'MH', experience_years: '8', typical_case_cost_inr: '25000' };
const newCase = { category: 'Criminal', victim_name: 'V', phone_number: '9876543210', relationship: 'Self', description: 'd' };

test('hire, pay and chat, with everyone kept to their own data', async () => {
    const [client, other, lawyer, admin] = await Promise.all([login('user1', '123'), login('user2', '123'), login('p1', '123456'), login('jd1', '123')]);
    assert.ok(client && other && lawyer && admin);

    // Access control
    assert.equal((await send('', '/my-cases')).status, 401);
    assert.equal((await send(client.slice(0, -2) + 'zz', '/my-cases')).status, 401, 'forged cookie');
    assert.equal((await send(client, '/all-cases')).status, 403);
    assert.equal((await send(client, '/prosecutor-profile', profile)).status, 403);

    // Profile and status
    assert.equal((await send(lawyer, '/prosecutor-profile', { ...profile, typical_case_cost_inr: '-5' })).status, 400);
    assert.equal((await send(lawyer, '/prosecutor-profile', profile)).status, 200);
    const { case_id, progress_id } = await send(client, '/file-case', newCase);
    assert.equal((await send(other, `/case-details/${progress_id}`)).status, 403);
    await send(lawyer, '/prosecutor-availability', { availability: 'unavailable' });
    assert.equal((await send(client, '/assign-prosecutor', { case_id, prosecutor_id: 'p1' })).status, 409);
    assert.equal((await send(lawyer, '/prosecutor-availability', { availability: 'on holiday' })).status, 400);
    await send(lawyer, '/prosecutor-availability', { availability: 'busy' });
    const listed = (await send(client, '/prosecutors')).prosecutors.find(p => p.id === 'p1');
    assert.equal(listed.availability, 'busy');

    // Hire: price is fixed from the server's copy
    assert.equal((await send(other, '/assign-prosecutor', { case_id, prosecutor_id: 'p1' })).status, 403);
    assert.equal((await send(client, '/assign-prosecutor', { case_id, prosecutor_id: 'p1', agreed_cost: 1 })).agreed_cost, 25000);
    await send(lawyer, '/prosecutor-profile', { ...profile, typical_case_cost_inr: '99000' });

    // Pay
    assert.equal((await send(other, '/payments/order', { case_id })).status, 403);
    const order = await send(client, '/payments/order', { case_id });
    assert.equal(order.amount, 2500000);
    assert.equal((await send(client, '/payments/order', { case_id })).order_id, order.order_id, 'same order reused');
    const proof = { razorpay_order_id: order.order_id, razorpay_payment_id: 'pay_1', razorpay_signature: hmac(`${order.order_id}|pay_1`, 'secret') };
    assert.equal((await send(client, '/payments/verify', { ...proof, razorpay_signature: 'forged' })).status, 400);
    assert.equal((await send(other, '/payments/verify', proof)).status, 404);
    captured.status = 'failed';
    assert.equal((await send(client, '/payments/verify', proof)).status, 402);
    captured.status = 'authorized';
    assert.equal((await send(client, '/payments/verify', proof)).status, 200);
    const seen = (await send(lawyer, '/prosecutor-cases')).cases[0];
    assert.deepEqual([seen.payment_status, seen.agreed_cost], ['paid', 25000]);
    assert.equal((await send(client, '/payments/order', { case_id })).status, 409, 'no double payment');
    assert.equal((await send(client, '/assign-prosecutor', { case_id, prosecutor_id: 'L-001' })).status, 409);

    // Webhook alone also marks a case paid, only with a valid signature
    const second = await send(client, '/file-case', newCase);
    await send(client, '/assign-prosecutor', { case_id: second.case_id, prosecutor_id: 'p1' });
    const order2 = await send(client, '/payments/order', { case_id: second.case_id });
    const event = { event: 'order.paid', payload: { payment: { entity: { id: 'pay_2', order_id: order2.order_id } } } };
    assert.equal((await send('', '/payments/webhook', event, { 'x-razorpay-signature': 'nope' })).status, 400);
    assert.equal((await send('', '/payments/webhook', event, { 'x-razorpay-signature': hmac(JSON.stringify(event), 'hook') })).status, 200);
    const mine = (await send(client, '/my-cases')).cases.find(c => c.case_id === second.case_id);
    assert.equal(mine.payment_status, 'paid');

    // Chat
    assert.equal((await send(lawyer, '/chats/user2', { text: 'hi' })).status, 403, 'lawyer cannot start');
    assert.equal((await send(client, '/chats/p1', { text: '   ' })).status, 400);
    const first = await send(client, '/chats/p1', { text: 'Can you take my case?' });
    assert.equal((await send(lawyer, '/chats')).chats[0].unread, true);
    assert.equal((await send(lawyer, '/chats/user1')).messages.length, 1);
    assert.equal((await send(lawyer, '/chats')).chats[0].unread, false);
    await send(lawyer, '/chats/user1', { text: 'Yes' });
    assert.deepEqual((await send(client, `/chats/p1?after=${first.message.at}`)).messages.map(m => m.text), ['Yes']);
    assert.equal((await send(other, '/chats/p1')).messages.length, 0, 'other client sees nothing');
    assert.equal((await send(admin, '/chats')).status, 403);
});

test('test checkout works without Razorpay keys', async () => {
    const { RAZORPAY_KEY_ID } = process.env;
    delete process.env.RAZORPAY_KEY_ID;
    try {
        const [client, other] = await Promise.all([login('user3', '123'), login('user4', '123')]);
        const { case_id } = await send(client, '/file-case', newCase);
        await send(client, '/assign-prosecutor', { case_id, prosecutor_id: 'L-001' });
        const order = await send(client, '/payments/order', { case_id });
        assert.equal(order.test, true);
        const pay = { razorpay_order_id: order.order_id, test_result: 'success' };
        assert.equal((await send(other, '/payments/verify', pay)).status, 404);
        assert.equal((await send(client, '/payments/verify', { ...pay, test_result: 'declined' })).status, 402);
        process.env.RAZORPAY_KEY_ID = RAZORPAY_KEY_ID;
        assert.equal((await send(client, '/payments/verify', pay)).status, 400, 'refused once real payments are on');
        delete process.env.RAZORPAY_KEY_ID;
        assert.equal((await send(client, '/payments/verify', pay)).status, 200);
        const mine = (await send(client, '/my-cases')).cases.find(c => c.case_id === case_id);
        assert.deepEqual([mine.payment_status, mine.payment_test], ['paid', true]);
    } finally {
        process.env.RAZORPAY_KEY_ID = RAZORPAY_KEY_ID;
    }
});

test('accounts', async () => {
    const user = { userid: 'new.user', aadhar_number: '999988887777', password: 'longenough' };
    assert.equal((await send('', '/register', { ...user, password: 'short' })).status, 400);
    assert.equal((await send('', '/register', { ...user, userid: '../p1' })).status, 400);
    assert.equal((await send('', '/register', user)).status, 200);
    assert.equal((await send('', '/register', { ...user, aadhar_number: '111122223333' })).status, 400, 'id taken');
    assert.equal((await send('', '/register', { ...user, userid: 'another' })).status, 400, 'aadhar taken');
    assert.ok(await login('new.user', 'longenough'));
    assert.ok(!fs.readFileSync(process.env.LOCAL_DATA_FILE, 'utf8').includes('longenough'), 'password stored hashed');
    for (let i = 0; i < 8; i++) await login('user9', 'wrong');
    assert.equal((await send('', '/login', { userid: 'user9', password: '123' })).status, 429);
});
