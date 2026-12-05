import { analytics, Events } from './tracking.js';

export function onSignup(method) {
  analytics.track(Events.SIGNUP_COMPLETED, { method, plan: 'free' });
}

export function onProduct(product) {
  analytics.track(Events.PRODUCT_VIEWED, { product_id: product.id });
}

export function onCart(cart) {
  analytics.track(Events.CART_UPDATED, { item_count: cart.items.length });
}

export function onOrder(order) {
  analytics.track(Events.ORDER_COMPLETED, { order_id: order.id, revenue: order.total, currency: order.currency });
}
