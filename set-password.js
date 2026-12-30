// Usage: USE_FIRESTORE=1 node set-password.js jd1   (then type the new password)
const readline = require('readline/promises');
const { getStore, LIVE } = require('./store');
const { hashPassword } = require('./auth');

(async () => {
    const userid = process.argv[2];
    const db = getStore();
    if (!userid || !await db.get('users', userid)) throw new Error('Give an existing user ID, like: node set-password.js jd1');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const password = await rl.question(`New password for ${userid} (${LIVE ? 'live' : 'local'}): `);
    rl.close();
    if (password.length < 10) throw new Error('Use at least 10 characters');
    await db.update('users', userid, { password: hashPassword(password) });
    console.log('Password changed');
})().catch(err => { console.error(err.message); process.exit(1); });
