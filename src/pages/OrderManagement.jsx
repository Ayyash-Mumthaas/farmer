import { useEffect, useState } from 'react';
import { auth } from '../firebase/config.js';
import { listOrdersForUser, cancelOrder, getProduct } from '../utils/db.js';
import { getFirestore, doc, getDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.jsx';


export default function OrderManagement() {
    const { role } = useAuth();
    const [orders, setOrders] = useState([]);
    const [farmerNameByUid, setFarmerNameByUid] = useState({});
    const [productOwnerById, setProductOwnerById] = useState({});
    useEffect(() => {
        const uid = auth.currentUser?.uid;
        if (uid) {
            listOrdersForUser(uid).then(setOrders);
        }
    }, []);

    

    useEffect(() => {
        const loadFarmerNames = async () => {
            const uidsFromOrders = orders.map(o => o.farmerUid).filter(Boolean);
            const uidsFromProducts = orders.map(o => productOwnerById[o.productId]?.ownerUid).filter(Boolean);
            const allUids = Array.from(new Set([...uidsFromOrders, ...uidsFromProducts]));
            if (!allUids.length) return;
            const db = getFirestore();
            const entries = await Promise.all(allUids.map(async (uid) => {
                try {
                    const snap = await getDoc(doc(db, 'users', uid));
                    const data = snap.exists() ? snap.data() : null;
                    const name = (data?.name || data?.displayName || 'Unknown');
                    return [uid, name];
                } catch {
                    return [uid, 'Unknown'];
                }
            }));
            setFarmerNameByUid(Object.fromEntries(entries));
        };
        loadFarmerNames();
    }, [orders, productOwnerById]);

    useEffect(() => {
        const loadProducts = async () => {
            const ids = Array.from(new Set(orders.map(o => o.productId).filter(Boolean)));
            if (!ids.length) return;
            const entries = await Promise.all(ids.map(async (pid) => {
                try {
                    const p = await getProduct(pid);
                    if (p) {
                        return [pid, { ownerUid: p.ownerUid || null, ownerName: p.ownerName || null }];
                    }
                    return [pid, { ownerUid: null, ownerName: null }];
                } catch {
                    return [pid, { ownerUid: null, ownerName: null }];
                }
            }));
            setProductOwnerById(Object.fromEntries(entries));
        };
        loadProducts();
    }, [orders]);

    const onCancel = async (id) => {
        await cancelOrder(id);
        setOrders(prev => prev.filter(o => o.id !== id));
    };

    return (
        <div className="max-w-4xl mx-auto">
            <h2 className="text-2xl font-semibold mb-4">Orders</h2>
            <div className="space-y-3">
                {orders.map((o) => (
                    <div key={o.id} className="border rounded p-4 bg-white">
                        <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1">
                                <div className="font-medium">{o.productName}</div>
                                <div className="text-sm text-gray-600">Category: {o.category}</div>
                                <div className="text-sm text-gray-600">Location: {o.location}</div>
                                {role === 'buyer' && (
                                    <div className="text-sm text-gray-600">Farmer: {(() => {
                                        const productInfo = productOwnerById[o.productId] || {};
                                        const ownerUid = o.farmerUid || productInfo.ownerUid;
                                        const name = ownerUid ? (farmerNameByUid[ownerUid] || '') : '';
                                        console.log('FarmerName:', name);
                                        return name;
                                    })()}</div>
                                )}
                                <div className="text-sm text-gray-600">Quantity: {o.qty}</div>
                                {o.unitPrice != null && (
                                    <div className="text-sm text-gray-600">Unit Price: LKR {o.unitPrice}</div>
                                )}
                                {o.totalPrice != null && (
                                    <div className="text-sm text-gray-800 font-medium">Total: LKR {o.totalPrice}</div>
                                )}
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="text-sm px-2 py-1 rounded border">{o.status}</span>
                                <button className="text-sm bg-red-600 text-white px-3 py-1 rounded" onClick={() => onCancel(o.id)}>Cancel</button>
                            </div>
                        </div>
                    </div>
                ))}
                {!orders.length && <div className="text-sm text-gray-500">No orders yet.</div>}
            </div>
        </div>
    );
}


