import { AnalyticsBrowser } from '@segment/analytics-next';

export const analytics = AnalyticsBrowser.load({ writeKey: 'example' });

export const Events = Object.freeze({
  SIGNUP_COMPLETED: 'Signup Completed',
  ORDER_COMPLETED: 'Order Completed',
  PRODUCT_VIEWED: 'Product Viewed',
  CART_UPDATED: 'Cart Updated',
});
