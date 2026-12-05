import posthog from 'posthog-js';
import { track } from '../lib/analytics';

export function Checkout({ cart }: { cart: Cart }) {
  const total = cart.items.reduce((sum, i) => sum + i.price * i.qty, 0);

  function begin() {
    posthog.capture('checkout_startd', { cart_value: total, item_count: cart.items.length });
  }

  async function pay() {
    const order = await submitPayment(cart);
    track('Order Completed', {
      order_id: order.id,
      revenue: '49.00',
      currency: order.currency,
    });
  }

  return <PayButton onStart={begin} onPay={pay} />;
}
