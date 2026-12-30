// Data access. Cloud Firestore when deployed (or USE_FIRESTORE=1), otherwise a local JSON file for development.
const fs = require('fs');
const path = require('path');
const { hashPassword } = require('./auth');

const LIVE = Boolean(process.env.K_SERVICE) || process.env.USE_FIRESTORE === '1';

function firestoreStore() {
    const { initializeApp } = require('firebase-admin/app');
    const { getFirestore } = require('firebase-admin/firestore');
    initializeApp();
    const db = getFirestore();
    const rows = snap => snap.docs.map(d => d.data());
    return {
        get: async (col, id) => (await db.collection(col).doc(id).get()).data(),
        all: async (col) => rows(await db.collection(col).get()),
        where: async (col, field, value) => rows(await db.collection(col).where(field, '==', value).get()),
        set: (col, id, data) => db.collection(col).doc(id).set(data),
        update: (col, id, patch) => db.collection(col).doc(id).update(patch),
        // False when the id is already taken
        create: (col, id, data) => db.collection(col).doc(id).create(data).then(() => true, err => {
            if (err.code === 6) return false;
            throw err;
        }),
        addMessage: (chatId, msg) => db.collection('chats').doc(chatId).collection('messages').add(msg),
        messages: async (chatId, after) => rows(await db.collection('chats').doc(chatId).collection('messages')
            .where('at', '>', after).orderBy('at').limitToLast(200).get())
    };
}

function localStore() {
    const file = process.env.LOCAL_DATA_FILE || path.join(__dirname, '.local-data.json');
    let data;
    const load = () => {
        if (data) return data;
        if (fs.existsSync(file)) return data = JSON.parse(fs.readFileSync(file, 'utf8'));
        data = { users: {}, cases: {}, prosecutors: {}, payments: {}, chats: {}, messages: {} };
        const demo = hashPassword('123');
        const lawyerPassword = hashPassword('123456');
        data.users.jd1 = { userid: 'jd1', aadhar_number: 'N/A', password: demo, is_admin: true };
        for (let i = 1; i <= 15; i++) {
            data.users[`user${i}`] = { userid: `user${i}`, aadhar_number: `1234567890${String(i).padStart(2, '0')}`, password: demo };
        }
        const lawyers = path.join(__dirname, 'lawyers.json');
        if (fs.existsSync(lawyers)) JSON.parse(fs.readFileSync(lawyers, 'utf8')).forEach(p => { data.prosecutors[p.id] = p; });
        [['p1', 'Criminal'], ['p2', 'Family & Divorce'], ['p3', 'Business & Corporate'], ['p4', 'Civil Dispute'], ['p5', 'Accident']].forEach(([id, specialty]) => {
            data.users[id] = { userid: id, aadhar_number: 'N/A', password: lawyerPassword, is_prosecutor: true };
            data.prosecutors[id] = { id, name: id, specialty, profile_complete: false };
        });
        data.cases['IND-1001'] = { case_id: 'IND-1001', progress_id: 'PG-001X', status: 'Beginning', category: 'Other', date_filed: '2026-03-01T10:00:00.000Z', description: 'Public interest litigation against alleged illegal construction. Waiting for the first bench assignation.', owner_userid: 'user1', prosecutor_id: null };
        data.cases['IND-1002'] = { case_id: 'IND-1002', progress_id: 'PG-002Y', status: 'Hearing', category: 'Civil Dispute', date_filed: '2026-03-02T14:30:00.000Z', description: 'Second hearing regarding the civil contract dispute. Both parties have submitted their evidence.', owner_userid: 'user2', prosecutor_id: null };
        return data;
    };
    const save = () => fs.writeFileSync(file, JSON.stringify(data));
    const copy = x => x && structuredClone(x);
    const own = (col, id) => (Object.hasOwn(load()[col], id) ? data[col][id] : undefined);
    return {
        get: async (col, id) => copy(own(col, id)),
        all: async (col) => copy(Object.values(load()[col])),
        where: async (col, field, value) => copy(Object.values(load()[col]).filter(x => x[field] === value)),
        set: async (col, id, value) => { load()[col][id] = copy(value); save(); },
        update: async (col, id, patch) => {
            if (!own(col, id)) throw new Error(`${col}/${id} not found`);
            Object.assign(data[col][id], copy(patch));
            save();
        },
        create: async (col, id, value) => {
            if (own(col, id)) return false;
            data[col][id] = copy(value);
            save();
            return true;
        },
        addMessage: async (chatId, msg) => { (load().messages[chatId] ??= []).push(msg); save(); },
        messages: async (chatId, after) => (load().messages[chatId] || []).filter(m => m.at > after).slice(-200)
    };
}

let store;
module.exports = { LIVE, getStore: () => (store ??= LIVE ? firestoreStore() : localStore()) };
