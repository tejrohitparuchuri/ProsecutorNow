// Razorpay over its REST API. Keys come from the environment and never reach the browser (except the public key id).
const crypto = require('crypto');
const { hmac, safeEqual } = require('./auth');
const { LIVE } = require('./store');

const API = process.env.RAZORPAY_API_URL || 'https://api.razorpay.com/v1';

// 'razorpay' with keys, otherwise 'test': a pretend checkout where no money moves.
// The live site never falls back to test mode by itself, or anyone could mark a case paid for free.
function mode() {
    if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) return 'razorpay';
    return !LIVE || process.env.TEST_PAYMENTS === '1' ? 'test' : null;
}

const testId = kind => `test_${kind}_${crypto.randomBytes(8).toString('hex')}`;

async function call(method, path, body) {
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const res = await fetch(API + path, {
        method,
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Razorpay ${path}: ${data.error?.description || res.status}`);
    return data;
}

const createOrder = (rupees, caseId) => call('POST', '/orders', {
    amount: rupees * 100, currency: 'INR', receipt: caseId, notes: { case_id: caseId }
});

const isCheckoutSignatureValid = (orderId, paymentId, signature) =>
    safeEqual(signature, hmac(`${orderId}|${paymentId}`, process.env.RAZORPAY_KEY_SECRET));

const isWebhookSignatureValid = (rawBody, signature) =>
    Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) && safeEqual(signature, hmac(rawBody, process.env.RAZORPAY_WEBHOOK_SECRET));

// True once the money is captured. Accounts without auto-capture leave payments "authorized", so capture those here.
async function settle(paymentId, order) {
    let payment = await call('GET', `/payments/${encodeURIComponent(paymentId)}`);
    if (payment.order_id !== order.order_id || payment.amount !== order.amount) return false;
    if (payment.status === 'authorized') {
        payment = await call('POST', `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: order.amount, currency: 'INR' });
    }
    return payment.status === 'captured';
}

module.exports = { mode, testId, createOrder, isCheckoutSignatureValid, isWebhookSignatureValid, settle };
