const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'https://chat-to-order-0jlv.onrender.com/api';
  

async function parseJsonResponse(res, fallbackMessage) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || fallbackMessage);
  }
  return data;
}

export async function createOrder(payload) {
  const res = await fetch(`${API_BASE_URL}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to create order');
}

export async function fetchOrders() {
  const res = await fetch(`${API_BASE_URL}/orders`);
  return parseJsonResponse(res, 'Failed to fetch orders');
}

export async function fetchOrderById(orderId) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}`);
  return parseJsonResponse(res, 'Failed to fetch order details');
}

export async function recordOrderPayment(orderId, payload) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to record payment');
}

export async function updateFulfillmentStatus(orderId, fulfillmentStatus) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fulfillment_status: fulfillmentStatus }),
  });
  return parseJsonResponse(res, 'Failed to update status');
}

export async function updateOrderDetails(orderId, payload) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/details`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to update order details');
}

export async function addOrderItem(orderId, payload) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to add item to order');
}

export async function updateOrderItem(orderId, itemId, payload) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/items/${itemId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to update order item');
}

export async function removeOrderItem(orderId, itemId) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/items/${itemId}`, {
    method: 'DELETE',
  });
  return parseJsonResponse(res, 'Failed to remove item');
}

export async function deleteOrder(orderId) {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}`, {
    method: 'DELETE',
  });
  return parseJsonResponse(res, 'Failed to delete order');
}