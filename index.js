// Cloud Functions entry point. Firebase Hosting sends /api/** here (see firebase.json).
const { onRequest } = require('firebase-functions/v2/https');
const { app } = require('./server');

exports.api = onRequest({
    region: 'asia-south1',
    maxInstances: 5,
    secrets: ['SESSION_SECRET', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']
}, app);
