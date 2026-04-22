import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCwAw6FHBIXkBU9lCo2oRc9B6exRic5Pbw",
  authDomain: "gen-lang-client-0833447544.firebaseapp.com",
  projectId: "gen-lang-client-0833447544",
  storageBucket: "gen-lang-client-0833447544.firebasestorage.app",
  messagingSenderId: "506826659602",
  appId: "1:506826659602:web:a37bddef8254ff762d85cb"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Services
export const auth = getAuth(app);
export const db = getFirestore(app);
export default app;
