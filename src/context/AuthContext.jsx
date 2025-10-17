import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';
import { getFirestore, doc, setDoc } from 'firebase/firestore';
import { auth } from '../firebase/config.js';
import { defaultDictionary } from '../constants/dictionary.js';
import { AuthContext } from './AuthContext.js';

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [role, setRole] = useState(null); // 'farmer' | 'buyer'
    const [loading, setLoading] = useState(true);
    const [language, setLanguage] = useState('en');
    const [dictionary] = useState(defaultDictionary);



    useEffect(() => {
        const unsub = onAuthStateChanged(auth, (u) => {
            setUser(u);
            if (u?.photoURL === 'farmer' || u?.photoURL === 'buyer') {
                setRole(u.photoURL);
            } else {
                setRole(null);
            }
            setLoading(false);
        });
        return () => unsub();
    }, []);

    const login = async (email, password) => {
        await signInWithEmailAndPassword(auth, email, password);
    };

    const register = async (email, password, chosenRole, extra) => {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        // Use photoURL to store role; use displayName for Name
        await updateProfile(cred.user, { photoURL: chosenRole, displayName: extra?.name || '' });
        // Persist user profile in Firestore
        const db = getFirestore();
        await setDoc(doc(db, 'users', cred.user.uid), {
            // Do not store email/password here per requirement; keep user fields only
            role: chosenRole,
            name: extra?.name || '',
            phone: extra?.phone || '',
            nic: extra?.nic || '',
            location: extra?.location || '',
            createdAt: Date.now(),
        }, { merge: true });
    };

    const logout = async () => {
        await signOut(auth);
        window.location.href = '/login';
    };

    const value = useMemo(() => ({ user, role, loading, login, register, logout, language, setLanguage, dictionary }), [user, role, loading, language, dictionary]);
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}



