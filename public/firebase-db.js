import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-analytics.js";
import {
    getFirestore,
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    query,
    where
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyDtiVj_boaBzbgjCw43RrkfKjIMz6iCbpc",
    authDomain: "ptr-prosecutor-now.firebaseapp.com",
    projectId: "ptr-prosecutor-now",
    storageBucket: "ptr-prosecutor-now.firebasestorage.app",
    messagingSenderId: "149859763076",
    appId: "1:149859763076:web:d7d4ebcb55975914fe53d1",
    measurementId: "G-LEQJFY6HCV"
};

const app = initializeApp(firebaseConfig);
let analytics = null;
try {
    analytics = getAnalytics(app);
} catch (e) {
    // Analytics may be blocked by browser extensions
}
const db = getFirestore(app);

let seedPromise = null;

async function ensureSeedData() {
    if (seedPromise) return seedPromise;
    seedPromise = (async () => {
        try {
            // Seed default admin & demo users if missing
            const adminSnap = await getDoc(doc(db, "users", "jd1"));
            if (!adminSnap.exists()) {
                await setDoc(doc(db, "users", "jd1"), {
                    userid: "jd1",
                    aadhar_number: "N/A",
                    password: "123",
                    is_admin: true
                });
                for (let i = 1; i <= 5; i++) {
                    await setDoc(doc(db, "users", `user${i}`), {
                        userid: `user${i}`,
                        aadhar_number: `1234567890${i.toString().padStart(2, "0")}`,
                        password: "123",
                        is_admin: false
                    });
                }
            }

            // Seed default cases if empty
            const casesSnap = await getDocs(collection(db, "cases"));
            if (casesSnap.empty) {
                await setDoc(doc(db, "cases", "IND-1001"), {
                    case_id: "IND-1001",
                    progress_id: "PG-001X",
                    status: "Beginning",
                    category: "Domestic Law",
                    date_filed: "2026-03-01T10:00:00.000Z",
                    description: "Initial filing of public interest litigation against alleged illegal construction. Waiting for the first bench assignation.",
                    owner_userid: "user1",
                    prosecutor_id: null
                });
                await setDoc(doc(db, "cases", "IND-1002"), {
                    case_id: "IND-1002",
                    progress_id: "PG-002Y",
                    status: "Hearing",
                    category: "Corporate",
                    date_filed: "2026-03-02T14:30:00.000Z",
                    description: "Second hearing regarding the civil contract dispute. Both parties have submitted their evidence and final arguments are underway.",
                    owner_userid: "user2",
                    prosecutor_id: null
                });
            }

            // Seed default prosecutors if empty
            const prosSnap = await getDocs(collection(db, "prosecutors"));
            if (prosSnap.empty) {
                const defaultPros = [
                    { id: "P-001", name: "Adv. Vikram Sharma", specialty: "Criminal Law", experience: "12 Years", available: true },
                    { id: "P-002", name: "Adv. Priya Desai", specialty: "Family & Divorce", experience: "8 Years", available: true },
                    { id: "P-003", name: "Adv. Rohan Mehta", specialty: "Business & Corporate", experience: "15 Years", available: true }
                ];
                for (const p of defaultPros) {
                    await setDoc(doc(db, "prosecutors", p.id), p);
                }
            }
        } catch (err) {
            console.warn("Firestore seed check:", err.message);
        }
    })();
    return seedPromise;
}

function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json" }
    });
}

async function handleApiRequest(urlPath, options = {}) {
    await ensureSeedData();
    const method = (options.method || "GET").toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};

    // GET /api/case-status/:progressId
    if (method === "GET" && urlPath.startsWith("/api/case-status/")) {
        const progressId = decodeURIComponent(urlPath.replace("/api/case-status/", ""));
        const q = query(collection(db, "cases"), where("progress_id", "==", progressId));
        const snap = await getDocs(q);
        if (!snap.empty) {
            const c = snap.docs[0].data();
            return jsonResponse({ success: true, status: c.status, next_hearing_date: c.next_hearing_date || null });
        }
        return jsonResponse({ success: false, message: "Case not found for the given Progress ID" }, 404);
    }

    // POST /api/login
    if (method === "POST" && urlPath === "/api/login") {
        const { userid, password } = body;
        const userSnap = await getDoc(doc(db, "users", userid));
        if (userSnap.exists() && userSnap.data().password === password) {
            const u = userSnap.data();
            return jsonResponse({
                success: true,
                message: "Logged in successfully",
                userid: u.userid,
                is_admin: Boolean(u.is_admin)
            });
        }
        return jsonResponse({ success: false, message: "Invalid credentials" }, 401);
    }

    // POST /api/register
    if (method === "POST" && urlPath === "/api/register") {
        const { userid, aadhar_number, email, phone, gender, age, location, password } = body;
        const userSnap = await getDoc(doc(db, "users", userid));
        const aadharQ = query(collection(db, "users"), where("aadhar_number", "==", aadhar_number));
        const aadharSnap = await getDocs(aadharQ);
        if (userSnap.exists() || !aadharSnap.empty) {
            return jsonResponse({ success: false, message: "User ID or Aadhar already exists" }, 400);
        }
        await setDoc(doc(db, "users", userid), {
            userid,
            aadhar_number,
            email: email || "",
            phone: phone || "",
            gender: gender || "",
            age: age || null,
            location: location || "",
            password,
            is_admin: false
        });
        return jsonResponse({ success: true, message: "User registered successfully" });
    }

    // POST /api/file-case
    if (method === "POST" && urlPath === "/api/file-case") {
        const { userid, category, victim_name, phone_number, relationship, description } = body;
        const generateId = (prefix) => prefix + Math.random().toString(36).substring(2, 8).toUpperCase();
        const case_id = generateId("IND-");
        const progress_id = generateId("PG-");
        const fullDescription = `Category: ${category}\nVictim: ${victim_name}\nPhone: ${phone_number}\nRelationship: ${relationship}\n\nAdditional Details:\n${description}`;

        await setDoc(doc(db, "cases", case_id), {
            case_id,
            progress_id,
            status: "Beginning",
            category,
            date_filed: new Date().toISOString(),
            description: fullDescription,
            owner_userid: userid,
            prosecutor_id: null
        });
        return jsonResponse({ success: true, progress_id, case_id, message: "Case filed successfully." });
    }

    // GET /api/case-details/:progressId/:userid
    if (method === "GET" && urlPath.startsWith("/api/case-details/")) {
        const parts = urlPath.replace("/api/case-details/", "").split("/");
        const progressId = decodeURIComponent(parts[0] || "");
        const userid = decodeURIComponent(parts[1] || "");
        const q = query(
            collection(db, "cases"),
            where("progress_id", "==", progressId),
            where("owner_userid", "==", userid)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
            return jsonResponse({ success: true, description: snap.docs[0].data().description });
        }
        return jsonResponse({
            success: false,
            message: "Cannot fetch description. Case either doesn't exist or doesn't belong to you."
        }, 403);
    }

    // GET /api/my-cases/:userid
    if (method === "GET" && urlPath.startsWith("/api/my-cases/")) {
        const userid = decodeURIComponent(urlPath.replace("/api/my-cases/", ""));
        const q = query(collection(db, "cases"), where("owner_userid", "==", userid));
        const snap = await getDocs(q);
        const cases = snap.docs.map(d => d.data());
        return jsonResponse({ success: true, cases });
    }

    // GET /api/all-cases
    if (method === "GET" && urlPath === "/api/all-cases") {
        const snap = await getDocs(collection(db, "cases"));
        const cases = snap.docs.map(d => d.data());
        return jsonResponse({ success: true, cases });
    }

    // POST /api/update-case-status
    if (method === "POST" && urlPath === "/api/update-case-status") {
        const { case_id, status, next_hearing_date } = body;
        const ref = doc(db, "cases", case_id);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
            return jsonResponse({ success: false, message: "Case not found" }, 404);
        }
        const updatePayload = { status };
        if (next_hearing_date !== undefined) {
            updatePayload.next_hearing_date = next_hearing_date;
        }
        await updateDoc(ref, updatePayload);
        return jsonResponse({ success: true, message: "Status updated successfully" });
    }

    // GET /api/prosecutors
    if (method === "GET" && urlPath === "/api/prosecutors") {
        const snap = await getDocs(collection(db, "prosecutors"));
        const prosecutors = snap.docs.map(d => d.data());
        return jsonResponse({ success: true, prosecutors });
    }

    // POST /api/assign-prosecutor
    if (method === "POST" && urlPath === "/api/assign-prosecutor") {
        const { case_id, prosecutor_id, userid } = body;
        const caseRef = doc(db, "cases", case_id);
        const caseSnap = await getDoc(caseRef);
        if (!caseSnap.exists() || caseSnap.data().owner_userid !== userid) {
            return jsonResponse({ success: false, message: "Case not found or unauthorized access" }, 403);
        }
        const prosSnap = await getDoc(doc(db, "prosecutors", prosecutor_id));
        if (!prosSnap.exists()) {
            return jsonResponse({ success: false, message: "Prosecutor not found" }, 404);
        }
        await updateDoc(caseRef, { prosecutor_id });
        return jsonResponse({ success: true, message: "Prosecutor recruited successfully for the case." });
    }

    return jsonResponse({ success: false, message: "Unknown API route" }, 404);
}

// Route /api/* calls to Cloud Firestore so the app runs purely on Firebase Hosting
const nativeFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (url && url.startsWith("/api/")) {
        try {
            return await handleApiRequest(url, init);
        } catch (err) {
            console.error("Firestore API error:", err);
            return jsonResponse({ success: false, message: err.message || "Firestore error" }, 500);
        }
    }
    return nativeFetch(input, init);
};

export { app, analytics, db };
