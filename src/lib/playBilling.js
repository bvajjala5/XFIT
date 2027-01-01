import { Capacitor, registerPlugin } from '@capacitor/core';
import { auth } from '@/lib/firebase';
import { PRO_PRODUCT_ID } from '@/lib/proPlan';

const Billing = registerPlugin('UttarBilling');

const API_BASE = (import.meta.env.VITE_AI_PROXY_URL || '').replace(/\/$/, '');

async function postVerify(purchase) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required');
  const token = await user.getIdToken();
  const res = await fetch(`${API_BASE}/api/billing/play/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      productId: PRO_PRODUCT_ID,
      purchaseToken: purchase.purchaseToken,
      packageName: purchase.packageName || 'com.uttar.fitness',
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || 'Could not verify purchase');
  return body;
}

export function isPlayBillingAvailable() {
  try { return Capacitor.getPlatform() === 'android'; } catch { return false; }
}

export async function getProProduct() {
  const result = await Billing.getProducts({ productIds: [PRO_PRODUCT_ID] });
  const products = Array.isArray(result?.products) ? result.products : [];
  return products.find((p) => p.productId === PRO_PRODUCT_ID) || products[0] || null;
}

export async function purchasePro() {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in first.');
  const result = await Billing.purchase({
    productId: PRO_PRODUCT_ID,
    obfuscatedAccountId: user.uid,
  });
  const purchases = Array.isArray(result?.purchases) ? result.purchases : [];
  const purchase = purchases.find((p) => Array.isArray(p.products) ? p.products.includes(PRO_PRODUCT_ID) : true);
  if (!purchase?.purchaseToken) {
    if (result?.cancelled) return { cancelled: true };
    throw new Error('Purchase did not complete.');
  }
  const verified = await postVerify(purchase);
  return { cancelled: false, verified, purchase };
}

export async function restoreProPurchases() {
  const result = await Billing.getPurchases();
  const purchases = Array.isArray(result?.purchases) ? result.purchases : [];
  const pro = purchases.find((p) => Array.isArray(p.products) && p.products.includes(PRO_PRODUCT_ID) && p.purchaseState === 1);
  if (!pro?.purchaseToken) return { restored: false, reason: 'no_purchase' };
  const verified = await postVerify(pro);
  return { restored: true, verified };
}

export async function openManageSubscription() {
  await Billing.openManageSubscriptions({ productId: PRO_PRODUCT_ID });
}

// Called before account deletion so the Play purchase token is no longer tied
// to the old Firebase uid. The Google Play subscription itself is unaffected
// and must be cancelled by the user in Play Store.
export async function unbindPlayPurchases() {
  if (!isPlayBillingAvailable()) return { deleted: 0 };
  const user = auth.currentUser;
  if (!user) return { deleted: 0 };
  const token = await user.getIdToken();
  const res = await fetch(`${API_BASE}/api/billing/play/unbind`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: '{}',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || 'Could not detach Google Play purchases');
  return body;
}
