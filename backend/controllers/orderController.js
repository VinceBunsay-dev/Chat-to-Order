import pool from '../config/db.js';
import { calculateOrderPaymentState } from '../services/paymentCalculator.js';

function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function normalizePaymentMethod(method) {
  const allowed = ['gcash', 'bank_transfer', 'cash', 'other'];
  const normalized = String(method || 'gcash').toLowerCase();
  return allowed.includes(normalized) ? normalized : 'gcash';
}

async function fetchHydratedOrder(executor, orderId) {
  const [orders] = await executor.query(
    `SELECT
      o.id,
      o.fulfillment_type,
      o.fulfillment_date,
      o.fulfillment_time,
      o.fulfillment_status,
      o.payment_status,
      o.total_amount,
      o.amount_paid,
      GREATEST(o.total_amount - o.amount_paid, 0) AS balance_due,
      o.notes,
      o.created_at,
      c.id AS customer_id,
      c.full_name AS customer_name,
      c.chat_handle,
      c.contact_info
    FROM orders o
    JOIN customers c ON o.customer_id = c.id
    WHERE o.id = ?`,
    [orderId]
  );

  if (orders.length === 0) {
    return null;
  }

  const [items] = await executor.query(
    `SELECT
      oi.id,
      oi.product_id,
      p.name AS product_name,
      oi.quantity,
      oi.unit_price,
      oi.subtotal
    FROM order_items oi
    JOIN products p ON oi.product_id = p.id
    WHERE oi.order_id = ?
    ORDER BY oi.id ASC`,
    [orderId]
  );

  const [payments] = await executor.query(
    `SELECT
      id,
      amount,
      method,
      reference_no,
      paid_at
    FROM payment_logs
    WHERE order_id = ?
    ORDER BY paid_at DESC`,
    [orderId]
  );

  return {
    ...orders[0],
    items,
    payments,
  };
}

async function recalculateOrderTotals(connection, orderId, amountPaid) {
  const [[{ sumTotal }]] = await connection.query(
    'SELECT COALESCE(SUM(subtotal), 0) AS sumTotal FROM order_items WHERE order_id = ?',
    [orderId]
  );

  const nextTotal = Number(Number(sumTotal).toFixed(2));
  const paymentState = calculateOrderPaymentState(nextTotal, amountPaid);

  await connection.query(
    `UPDATE orders
     SET total_amount = ?, payment_status = ?
     WHERE id = ?`,
    [paymentState.totalAmount, paymentState.paymentStatus, orderId]
  );
}

export async function createOrder(req, res) {
  const connection = await pool.getConnection();

  try {
    const {
      customer_name,
      chat_handle = null,
      contact_info = null,
      fulfillment_type = 'pickup',
      fulfillment_date = getTodayDateString(),
      fulfillment_time = null,
      notes = null,
      items = [],
      initial_deposit = 0,
      payment_method = 'gcash',
      reference_no = null,
    } = req.body;

    if (!customer_name || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: 'customer_name and at least one item in items[] are required.',
      });
    }

    const computedTotal = Number(
      items
        .reduce((sum, item) => {
          const qty = Number(item.quantity) || 0;
          const price = Number(item.unit_price) || 0;
          return sum + qty * price;
        }, 0)
        .toFixed(2)
    );

    const paymentState = calculateOrderPaymentState(computedTotal, initial_deposit);
    const normalizedFulfillmentType =
      fulfillment_type === 'delivery' ? 'delivery' : 'pickup';
    const method = normalizePaymentMethod(payment_method);

    await connection.beginTransaction();

    let customerId;
    const [existingCustomers] = await connection.query(
      'SELECT id FROM customers WHERE full_name = ? LIMIT 1',
      [customer_name.trim()]
    );

    if (existingCustomers.length > 0) {
      customerId = existingCustomers[0].id;
    } else {
      const [customerResult] = await connection.query(
        'INSERT INTO customers (full_name, chat_handle, contact_info) VALUES (?, ?, ?)',
        [customer_name.trim(), chat_handle, contact_info]
      );
      customerId = customerResult.insertId;
    }

    const [orderResult] = await connection.query(
      `INSERT INTO orders (
        customer_id,
        fulfillment_type,
        fulfillment_date,
        fulfillment_time,
        fulfillment_status,
        payment_status,
        total_amount,
        amount_paid,
        notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customerId,
        normalizedFulfillmentType,
        fulfillment_date || getTodayDateString(),
        fulfillment_time,
        'reserved',
        paymentState.paymentStatus,
        paymentState.totalAmount,
        paymentState.amountPaid,
        notes,
      ]
    );

    const orderId = orderResult.insertId;

    for (const item of items) {
      const qty = Number(item.quantity) || 1;
      const unitPrice = Number(item.unit_price) || 0;
      const subtotal = Number((qty * unitPrice).toFixed(2));
      const itemName = (item.product_name || item.item_name || 'Custom Item').trim();

      let productId = item.product_id ? Number(item.product_id) : null;

      if (!productId) {
        const [existingProducts] = await connection.query(
          'SELECT id FROM products WHERE name = ? LIMIT 1',
          [itemName]
        );

        if (existingProducts.length > 0) {
          productId = existingProducts[0].id;
        } else {
          const [productResult] = await connection.query(
            'INSERT INTO products (name, unit_price, stock_qty, is_active) VALUES (?, ?, 0, TRUE)',
            [itemName, unitPrice]
          );
          productId = productResult.insertId;
        }
      }

      await connection.query(
        `INSERT INTO order_items (
          order_id,
          product_id,
          quantity,
          unit_price,
          subtotal
        ) VALUES (?, ?, ?, ?, ?)`,
        [orderId, productId, qty, unitPrice, subtotal]
      );
    }

    if (paymentState.amountPaid > 0) {
      await connection.query(
        `INSERT INTO payment_logs (
          order_id,
          amount,
          method,
          reference_no
        ) VALUES (?, ?, ?, ?)`,
        [orderId, paymentState.amountPaid, method, reference_no]
      );
    }

    await connection.commit();

    res.status(201).json({
      message: 'Order created successfully',
      order: {
        id: orderId,
        customer_id: customerId,
        customer_name: customer_name.trim(),
        fulfillment_type: normalizedFulfillmentType,
        fulfillment_date: fulfillment_date || getTodayDateString(),
        fulfillment_time,
        fulfillment_status: 'reserved',
        ...paymentState,
        notes,
      },
    });
  } catch (err) {
    await connection.rollback();
    console.error('Error creating order:', err);
    res.status(500).json({ error: 'Failed to create order', details: err.message });
  } finally {
    connection.release();
  }
}

export async function getOrders(req, res) {
  try {
    const [rows] = await pool.query(`
      SELECT
        o.id,
        o.fulfillment_type,
        o.fulfillment_date,
        o.fulfillment_time,
        o.fulfillment_status,
        o.payment_status,
        o.total_amount,
        o.amount_paid,
        GREATEST(o.total_amount - o.amount_paid, 0) AS balance_due,
        o.notes,
        o.created_at,
        c.id AS customer_id,
        c.full_name AS customer_name,
        c.chat_handle,
        c.contact_info
      FROM orders o
      JOIN customers c ON o.customer_id = c.id
      ORDER BY o.fulfillment_date ASC, o.created_at DESC
    `);

    res.status(200).json({ orders: rows });
  } catch (err) {
    console.error('Error fetching orders:', err);
    res.status(500).json({ error: 'Failed to fetch orders', details: err.message });
  }
}

const ALLOWED_FULFILLMENT_STATUSES = [
  'reserved',
  'ready',
  'out_for_delivery',
  'completed',
  'cancelled',
];

export async function getOrderById(req, res) {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const order = await fetchHydratedOrder(pool, orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.status(200).json({ order });
  } catch (err) {
    console.error('Error fetching order by ID:', err);
    res.status(500).json({ error: 'Failed to fetch order details', details: err.message });
  }
}

export async function addOrderPayment(req, res) {
  const connection = await pool.getConnection();

  try {
    const orderId = Number(req.params.id);
    const amount = Number(req.body.amount);
    const method = normalizePaymentMethod(req.body.method || req.body.payment_method);
    const referenceNo = req.body.reference_no || null;

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Payment amount must be greater than 0' });
    }

    await connection.beginTransaction();

    const [orders] = await connection.query(
      'SELECT id, total_amount, amount_paid FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );

    if (orders.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    const currentOrder = orders[0];
    const nextPaid = Number((Number(currentOrder.amount_paid) + amount).toFixed(2));
    const paymentState = calculateOrderPaymentState(currentOrder.total_amount, nextPaid);

    await connection.query(
      `INSERT INTO payment_logs (order_id, amount, method, reference_no)
       VALUES (?, ?, ?, ?)`,
      [orderId, amount, method, referenceNo]
    );

    await connection.query(
      `UPDATE orders
       SET amount_paid = ?, payment_status = ?
       WHERE id = ?`,
      [paymentState.amountPaid, paymentState.paymentStatus, orderId]
    );

    await connection.commit();

    res.status(201).json({
      message: 'Payment recorded successfully',
      order: {
        id: orderId,
        ...paymentState,
      },
    });
  } catch (err) {
    await connection.rollback();
    console.error('Error recording payment:', err);
    res.status(500).json({ error: 'Failed to record payment', details: err.message });
  } finally {
    connection.release();
  }
}

export async function updateOrderStatus(req, res) {
  try {
    const orderId = Number(req.params.id);
    const nextStatus = String(req.body.fulfillment_status || '').toLowerCase();

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    if (!ALLOWED_FULFILLMENT_STATUSES.includes(nextStatus)) {
      return res.status(400).json({
        error: `Invalid fulfillment_status. Allowed: ${ALLOWED_FULFILLMENT_STATUSES.join(', ')}`,
      });
    }

    const [result] = await pool.query(
      'UPDATE orders SET fulfillment_status = ? WHERE id = ?',
      [nextStatus, orderId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.status(200).json({
      message: 'Fulfillment status updated',
      order: { id: orderId, fulfillment_status: nextStatus },
    });
  } catch (err) {
    console.error('Error updating fulfillment status:', err);
    res.status(500).json({ error: 'Failed to update status', details: err.message });
  }
}

export async function deleteOrder(req, res) {
  const connection = await pool.getConnection();

  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    await connection.beginTransaction();

    const [existing] = await connection.query(
      'SELECT id FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );

    if (existing.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    await connection.query('DELETE FROM payment_logs WHERE order_id = ?', [orderId]);
    await connection.query('DELETE FROM order_items WHERE order_id = ?', [orderId]);
    await connection.query('DELETE FROM orders WHERE id = ?', [orderId]);

    await connection.commit();

    res.status(200).json({
      message: 'Order deleted successfully',
      id: orderId,
    });
  } catch (err) {
    await connection.rollback();
    console.error('Error deleting order:', err);
    res.status(500).json({ error: 'Failed to delete order', details: err.message });
  } finally {
    connection.release();
  }
}

export async function updateOrderDetails(req, res) {
  const connection = await pool.getConnection();

  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    await connection.beginTransaction();

    const [existingRows] = await connection.query(
      `SELECT
        o.id,
        o.customer_id,
        o.fulfillment_type,
        o.fulfillment_date,
        o.notes,
        c.full_name,
        c.chat_handle,
        c.contact_info
      FROM orders o
      JOIN customers c ON o.customer_id = c.id
      WHERE o.id = ?
      FOR UPDATE`,
      [orderId]
    );

    if (existingRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    const current = existingRows[0];

    const nextName =
      req.body.customer_name !== undefined
        ? String(req.body.customer_name).trim()
        : current.full_name;

    if (!nextName) {
      await connection.rollback();
      return res.status(400).json({ error: 'Customer name cannot be empty.' });
    }

    const nextHandle =
      req.body.chat_handle !== undefined
        ? req.body.chat_handle === null || String(req.body.chat_handle).trim() === ''
          ? null
          : String(req.body.chat_handle).trim()
        : current.chat_handle;

    const nextContact =
      req.body.contact_info !== undefined
        ? req.body.contact_info === null || String(req.body.contact_info).trim() === ''
          ? null
          : String(req.body.contact_info).trim()
        : current.contact_info;

    const nextType =
      req.body.fulfillment_type !== undefined
        ? req.body.fulfillment_type === 'delivery'
          ? 'delivery'
          : 'pickup'
        : current.fulfillment_type;

    const nextDate =
      req.body.fulfillment_date !== undefined && req.body.fulfillment_date !== ''
        ? String(req.body.fulfillment_date).slice(0, 10)
        : current.fulfillment_date;

    const nextNotes =
      req.body.notes !== undefined
        ? req.body.notes === null || String(req.body.notes).trim() === ''
          ? null
          : String(req.body.notes).trim()
        : current.notes;

    await connection.query(
      `UPDATE customers
       SET full_name = ?, chat_handle = ?, contact_info = ?
       WHERE id = ?`,
      [nextName, nextHandle, nextContact, current.customer_id]
    );

    await connection.query(
      `UPDATE orders
       SET fulfillment_type = ?, fulfillment_date = ?, notes = ?
       WHERE id = ?`,
      [nextType, nextDate, nextNotes, orderId]
    );

    const updatedOrder = await fetchHydratedOrder(connection, orderId);
    await connection.commit();

    res.status(200).json({
      message: 'Order details updated',
      order: updatedOrder,
    });
  } catch (err) {
    await connection.rollback();
    console.error('Error updating order details:', err);
    res.status(500).json({ error: 'Failed to update order details', details: err.message });
  } finally {
    connection.release();
  }
}

export async function addOrderItem(req, res) {
  const connection = await pool.getConnection();

  try {
    const orderId = Number(req.params.id);
    const itemName = String(req.body.product_name || req.body.item_name || '').trim();
    const qty = Number(req.body.quantity);
    const unitPrice = Number(req.body.unit_price);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    if (!itemName) {
      return res.status(400).json({ error: 'Item name is required.' });
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Quantity must be greater than 0.' });
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return res.status(400).json({ error: 'Unit price must be 0 or greater.' });
    }

    await connection.beginTransaction();

    const [orders] = await connection.query(
      'SELECT id, amount_paid FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );

    if (orders.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    let productId = req.body.product_id ? Number(req.body.product_id) : null;

    if (!productId) {
      const [existingProducts] = await connection.query(
        'SELECT id FROM products WHERE name = ? LIMIT 1',
        [itemName]
      );

      if (existingProducts.length > 0) {
        productId = existingProducts[0].id;
      } else {
        const [productResult] = await connection.query(
          'INSERT INTO products (name, unit_price, stock_qty, is_active) VALUES (?, ?, 0, TRUE)',
          [itemName, unitPrice]
        );
        productId = productResult.insertId;
      }
    }

    const subtotal = Number((qty * unitPrice).toFixed(2));

    await connection.query(
      `INSERT INTO order_items (
        order_id,
        product_id,
        quantity,
        unit_price,
        subtotal
      ) VALUES (?, ?, ?, ?, ?)`,
      [orderId, productId, qty, unitPrice, subtotal]
    );

    await recalculateOrderTotals(connection, orderId, orders[0].amount_paid);
    const updatedOrder = await fetchHydratedOrder(connection, orderId);
    await connection.commit();

    res.status(201).json({
      message: 'Item added to order',
      order: updatedOrder,
    });
  } catch (err) {
    await connection.rollback();
    console.error('Error adding item to order:', err);
    res.status(500).json({ error: 'Failed to add item', details: err.message });
  } finally {
    connection.release();
  }
}

export async function updateOrderItem(req, res) {
  const connection = await pool.getConnection();

  try {
    const orderId = Number(req.params.id);
    const itemId = Number(req.params.itemId);
    const nextQty = Number(req.body.quantity);

    if (
      !Number.isInteger(orderId) ||
      orderId <= 0 ||
      !Number.isInteger(itemId) ||
      itemId <= 0
    ) {
      return res.status(400).json({ error: 'Invalid order ID or item ID' });
    }
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      return res.status(400).json({ error: 'Quantity must be 0 or greater' });
    }

    await connection.beginTransaction();

    const [orders] = await connection.query(
      'SELECT id, amount_paid FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );
    if (orders.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    const [items] = await connection.query(
      'SELECT id, unit_price FROM order_items WHERE id = ? AND order_id = ? FOR UPDATE',
      [itemId, orderId]
    );
    if (items.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order item not found' });
    }

    if (nextQty === 0) {
      const [[{ itemCount }]] = await connection.query(
        'SELECT COUNT(*) AS itemCount FROM order_items WHERE order_id = ?',
        [orderId]
      );
      if (Number(itemCount) <= 1) {
        await connection.rollback();
        return res.status(400).json({
          error:
            'An order must have at least one item. Delete the order instead if cancelling everything.',
        });
      }
      await connection.query(
        'DELETE FROM order_items WHERE id = ? AND order_id = ?',
        [itemId, orderId]
      );
    } else {
      const nextSubtotal = Number(
        (nextQty * Number(items[0].unit_price)).toFixed(2)
      );
      await connection.query(
        'UPDATE order_items SET quantity = ?, subtotal = ? WHERE id = ? AND order_id = ?',
        [nextQty, nextSubtotal, itemId, orderId]
      );
    }

    await recalculateOrderTotals(connection, orderId, orders[0].amount_paid);
    const updatedOrder = await fetchHydratedOrder(connection, orderId);
    await connection.commit();

    res.status(200).json({
      message: 'Order item updated',
      order: updatedOrder,
    });
  } catch (err) {
    await connection.rollback();
    console.error('Error updating order item:', err);
    res.status(500).json({ error: 'Failed to update order item', details: err.message });
  } finally {
    connection.release();
  }
}

export async function removeOrderItem(req, res) {
  const connection = await pool.getConnection();

  try {
    const orderId = Number(req.params.id);
    const itemId = Number(req.params.itemId);

    if (
      !Number.isInteger(orderId) ||
      orderId <= 0 ||
      !Number.isInteger(itemId) ||
      itemId <= 0
    ) {
      return res.status(400).json({ error: 'Invalid order ID or item ID' });
    }

    await connection.beginTransaction();

    const [orders] = await connection.query(
      'SELECT id, amount_paid FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );
    if (orders.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    const [[{ itemCount }]] = await connection.query(
      'SELECT COUNT(*) AS itemCount FROM order_items WHERE order_id = ?',
      [orderId]
    );
    if (Number(itemCount) <= 1) {
      await connection.rollback();
      return res.status(400).json({
        error: 'Cannot remove the last item on an order. Delete the order instead.',
      });
    }

    const [delResult] = await connection.query(
      'DELETE FROM order_items WHERE id = ? AND order_id = ?',
      [itemId, orderId]
    );
    if (delResult.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order item not found' });
    }

    await recalculateOrderTotals(connection, orderId, orders[0].amount_paid);
    const updatedOrder = await fetchHydratedOrder(connection, orderId);
    await connection.commit();

    res.status(200).json({
      message: 'Item removed from order',
      order: updatedOrder,
    });
  } catch (err) {
    await connection.rollback();
    console.error('Error removing order item:', err);
    res.status(500).json({ error: 'Failed to remove item', details: err.message });
  } finally {
    connection.release();
  }
}