import { getFirestore, collection, addDoc, getDocs, getDoc, doc, updateDoc, deleteDoc, query, where } from 'firebase/firestore';
import { auth } from '../firebase/config.js';

const db = getFirestore();

// Products
export async function listProducts() {
    const snap = await getDocs(collection(db, 'products'));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function addProduct(product) {
    const user = auth.currentUser;
    console.log('addProduct called with:', product);
    console.log('Current user:', user?.uid);

    if (!user) {
        throw new Error('User must be authenticated to add products');
    }

    const productData = {
        ...product,
        ownerUid: user.uid,
        createdAt: Date.now(),
    };

    console.log('Product data to be saved:', productData);

    try {
        const docRef = await addDoc(collection(db, 'products'), productData);
        console.log('Product added with ID:', docRef.id);
        return docRef;
    } catch (error) {
        console.error('Error adding product:', error);
        throw error;
    }
}

export async function getProduct(id) {
    const ref = doc(db, 'products', id);
    const snap = await getDoc(ref);
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function updateProduct(id, data) {
    await updateDoc(doc(db, 'products', id), data);
}

export async function removeProduct(id) {
    await deleteDoc(doc(db, 'products', id));
}

// Orders
export async function listOrdersForUser(uid) {
    const q = query(collection(db, 'orders'), where('userUid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function listOrdersForFarmer(uid) {
    const q = query(collection(db, 'orders'), where('farmerUid', '==', uid));
    const snap = await getDocs(q);
    const orders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    console.log(`Found ${orders.length} orders for farmer ${uid}:`, orders);
    return orders;
}

// Debug function to check all orders
export async function listAllOrders() {
    const snap = await getDocs(collection(db, 'orders'));
    const orders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    console.log('All orders in database:', orders);
    return orders;
}

export async function placeOrder({ product, qty }) {
    const user = auth.currentUser;

    // Check if requested quantity is available
    if (product.quantity < qty) {
        throw new Error(`Insufficient quantity. Available: ${product.quantity}, Requested: ${qty}`);
    }

    // Try to resolve farmer's display name at order time to avoid later cross-user reads
    let farmerName = null;
    try {
        if (product?.ownerUid) {
            const farmerSnap = await getDoc(doc(db, 'users', product.ownerUid));
            if (farmerSnap.exists()) {
                const data = farmerSnap.data();
                farmerName = data?.name || data?.displayName || null;
            }
        }
    } catch (error) {
        console.warn('Could not fetch farmer name:', error);
    }

    return await addDoc(collection(db, 'orders'), {
        productId: product.id,
        productName: product.name,
        category: product.category || '',
        unitPrice: typeof product.price === 'number' ? product.price : null,
        location: product.location || '',
        qty,
        totalPrice: typeof product.price === 'number' ? product.price * qty : null,
        userUid: user?.uid || null,
        farmerUid: product.ownerUid || null,
        farmerName: farmerName,
        status: 'Pending',
        createdAt: Date.now(),
    });
}

export async function updateOrderStatus(id, status) {
    const orderRef = doc(db, 'orders', id);

    // If confirming the order, reduce product quantity (not for rejected orders)
    if (status === 'Confirmed' || status === 'Delivered') {
        // Get the order details first
        const orderSnap = await getDoc(orderRef);
        if (orderSnap.exists()) {
            const orderData = orderSnap.data();
            const productId = orderData.productId;
            const orderQuantity = orderData.qty;

            if (productId && orderQuantity) {
                // Get the product details
                const productRef = doc(db, 'products', productId);
                const productSnap = await getDoc(productRef);

                if (productSnap.exists()) {
                    const productData = productSnap.data();
                    const currentQuantity = productData.quantity || 0;
                    const newQuantity = Math.max(0, currentQuantity - orderQuantity);

                    // Update product quantity
                    await updateDoc(productRef, { quantity: newQuantity });
                    console.log(`Reduced product ${productId} quantity from ${currentQuantity} to ${newQuantity}`);
                }
            }
        }
    }

    // Update the order status
    await updateDoc(orderRef, { status });
}

export async function cancelOrder(id) {
    const orderRef = doc(db, 'orders', id);

    // Get order details before deleting
    const orderSnap = await getDoc(orderRef);
    if (orderSnap.exists()) {
        const orderData = orderSnap.data();

        // If order was confirmed/delivered, restore product quantity (not for rejected orders)
        if (orderData.status === 'Confirmed' || orderData.status === 'Delivered') {
            const productId = orderData.productId;
            const orderQuantity = orderData.qty;

            if (productId && orderQuantity) {
                const productRef = doc(db, 'products', productId);
                const productSnap = await getDoc(productRef);

                if (productSnap.exists()) {
                    const productData = productSnap.data();
                    const currentQuantity = productData.quantity || 0;
                    const restoredQuantity = currentQuantity + orderQuantity;

                    // Restore product quantity
                    await updateDoc(productRef, { quantity: restoredQuantity });
                    console.log(`Restored product ${productId} quantity from ${currentQuantity} to ${restoredQuantity}`);
                }
            }
        }
    }

    // Delete the order
    await deleteDoc(orderRef);
}

// Function specifically for buyer cancellations - always restores quantity if order was confirmed
export async function cancelOrderByBuyer(id) {
    console.log('cancelOrderByBuyer called with ID:', id);
    console.log('Current user:', auth.currentUser?.uid);

    const orderRef = doc(db, 'orders', id);

    try {
        // Get order details before deleting
        const orderSnap = await getDoc(orderRef);
        if (!orderSnap.exists()) {
            throw new Error('Order not found');
        }

        const orderData = orderSnap.data();
        console.log('Order data:', orderData);

        // Check if current user is the buyer
        if (auth.currentUser?.uid !== orderData.userUid) {
            throw new Error('You can only cancel your own orders');
        }

        // Always restore quantity if order was confirmed/delivered (buyer cancellation)
        if (orderData.status === 'Confirmed' || orderData.status === 'Delivered') {
            const productId = orderData.productId;
            const orderQuantity = orderData.qty;

            console.log('Restoring quantity for product:', productId, 'quantity:', orderQuantity);

            if (productId && orderQuantity) {
                const productRef = doc(db, 'products', productId);
                const productSnap = await getDoc(productRef);

                if (productSnap.exists()) {
                    const productData = productSnap.data();
                    const currentQuantity = productData.quantity || 0;
                    const restoredQuantity = currentQuantity + orderQuantity;

                    // Restore product quantity
                    await updateDoc(productRef, { quantity: restoredQuantity });
                    console.log(`Buyer cancelled order - Restored product ${productId} quantity from ${currentQuantity} to ${restoredQuantity}`);
                } else {
                    console.warn('Product not found:', productId);
                }
            }
        }

        // Delete the order
        await deleteDoc(orderRef);
        console.log('Order deleted successfully');

    } catch (error) {
        console.error('Error in cancelOrderByBuyer:', error);
        throw error;
    }
}

// Reviews
export async function addReview({ productId, rating, comment }) {
    const user = auth.currentUser;
    return await addDoc(collection(db, 'reviews'), {
        productId,
        rating,
        comment,
        authorUid: user?.uid || null,
        createdAt: Date.now(),
    });
}

export async function listReviews(productId) {
    const q = query(collection(db, 'reviews'), where('productId', '==', productId));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}