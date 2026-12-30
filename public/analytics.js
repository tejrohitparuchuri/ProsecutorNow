// Page analytics only. Data goes through the server (/api), never straight to the database.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-analytics.js";

const firebaseConfig = {
    apiKey: "AIzaSyDtiVj_boaBzbgjCw43RrkfKjIMz6iCbpc",
    authDomain: "ptr-prosecutor-now.firebaseapp.com",
    projectId: "ptr-prosecutor-now",
    storageBucket: "ptr-prosecutor-now.firebasestorage.app",
    messagingSenderId: "149859763076",
    appId: "1:149859763076:web:d7d4ebcb55975914fe53d1",
    measurementId: "G-LEQJFY6HCV"
};

if (location.hostname !== "localhost") getAnalytics(initializeApp(firebaseConfig));
