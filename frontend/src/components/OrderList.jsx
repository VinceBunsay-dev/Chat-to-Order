import { useState } from 'react';
import {
  addOrderItem,
  deleteOrder,
  fetchOrderById,
  recordOrderPayment,
  removeOrderItem,
  updateFulfillmentStatus,
  updateOrderDetails,
  updateOrderItem,
} from '../services/orderService';
import { formatCurrency, formatDate, formatLabel } from '../utils/formatters';
import { exportOrdersToCsv } from '../utils/exportCsv';

const STATUS_OPTIONS = [
  'reserved',
  'ready',
  'out_for_delivery',
  'completed',
  'cancelled',
];

function toDateInputValue(dateVal) {
  if (!dateVal) return '';
  const str = String(dateVal);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

export default function OrderList({ orders, loading, onRefresh }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('gcash');
  const [payRef, setPayRef] = useState('');
  const [actionError, setActionError] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editChatHandle, setEditChatHandle] = useState('');
  const [editContactInfo, setEditContactInfo] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editFulfillmentType, setEditFulfillmentType] = useState('pickup');
  const [editNotes, setEditNotes] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);

  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [busyItemId, setBusyItemId] = useState(null);

  const filteredOrders = orders.filter((order) => {
    const query = searchTerm.toLowerCase();
    const matchesSearch =
      order.customer_name.toLowerCase().includes(query) ||
      (order.chat_handle || '').toLowerCase().includes(query) ||
      String(order.id).includes(query);

    const matchesStatus =
      statusFilter === 'all' || order.fulfillment_status === statusFilter;

    const matchesPayment =
      paymentFilter === 'all' || order.payment_status === paymentFilter;

    return matchesSearch && matchesStatus && matchesPayment;
  });

  function syncEditForm(order) {
    setEditCustomerName(order.customer_name || '');
    setEditChatHandle(order.chat_handle || '');
    setEditContactInfo(order.contact_info || '');
    setEditDate(toDateInputValue(order.fulfillment_date));
    setEditFulfillmentType(order.fulfillment_type || 'pickup');
    setEditNotes(order.notes || '');
  }

  function resetAddItemForm() {
    setNewItemName('');
    setNewItemQty('1');
    setNewItemPrice('');
  }

  function syncPayAmountFromOrder(order) {
    setPayAmount(
      Number(order.balance_due) > 0 ? String(order.balance_due) : ''
    );
  }

  function buildCustomerSummary(order) {
    const itemsText = (order.items || [])
      .map(
        (item) =>
          `• ${item.quantity}× ${item.product_name} — ${formatCurrency(
            item.subtotal
          )}`
      )
      .join('\n');

    const balanceDue = Math.max(0, Number(order.balance_due || 0));

    return [
      `Hi ${order.customer_name}! Here is your order summary (#${order.id}):`,
      '',
      itemsText || '• (No items listed)',
      '',
      `Total: ${formatCurrency(order.total_amount)}`,
      `Paid: ${formatCurrency(order.amount_paid)}`,
      `Balance Due: ${formatCurrency(balanceDue)}`,
      `Fulfillment: ${formatLabel(order.fulfillment_type)} (${formatDate(
        order.fulfillment_date
      )})`,
      `Stage: ${formatLabel(order.fulfillment_status)}`,
      order.notes ? `Notes: ${order.notes}` : null,
      '',
      balanceDue > 0
        ? 'Please send a screenshot of your payment once settled. Thank you!'
        : 'Your order is fully paid. Thank you for ordering with us!',
    ]
      .filter((line) => line !== null)
      .join('\n');
  }

  async function handleCopySummary() {
    if (!selectedOrder) return;
    try {
      await navigator.clipboard.writeText(buildCustomerSummary(selectedOrder));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      alert('Unable to copy summary to clipboard.');
    }
  }

  function handleExportCsv() {
    if (filteredOrders.length === 0) return;
    const today = new Date().toISOString().slice(0, 10);
    exportOrdersToCsv(filteredOrders, `chat-orders-${today}.csv`);
  }

  async function handleStatusChange(orderId, nextStatus) {
    try {
      await updateFulfillmentStatus(orderId, nextStatus);
      onRefresh();
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder((prev) => ({ ...prev, fulfillment_status: nextStatus }));
      }
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleSaveDetails(e) {
    e.preventDefault();
    if (!selectedOrder) return;
    setSavingDetails(true);
    setActionError('');

    try {
      const data = await updateOrderDetails(selectedOrder.id, {
        customer_name: editCustomerName,
        chat_handle: editChatHandle,
        contact_info: editContactInfo,
        fulfillment_date: editDate,
        fulfillment_type: editFulfillmentType,
        notes: editNotes,
      });

      setSelectedOrder(data.order);
      syncEditForm(data.order);
      setIsEditingDetails(false);
      onRefresh();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleAddExtraItem(e) {
    e.preventDefault();
    if (!selectedOrder) return;
    setAddingItem(true);
    setActionError('');

    try {
      const data = await addOrderItem(selectedOrder.id, {
        product_name: newItemName,
        quantity: Number(newItemQty),
        unit_price: Number(newItemPrice),
      });

      setSelectedOrder(data.order);
      syncPayAmountFromOrder(data.order);
      resetAddItemForm();
      onRefresh();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setAddingItem(false);
    }
  }

  async function handleAdjustItemQty(item, nextQty) {
    if (!selectedOrder || nextQty < 1) return;
    setBusyItemId(item.id);
    setActionError('');

    try {
      const data = await updateOrderItem(selectedOrder.id, item.id, {
        quantity: nextQty,
      });
      setSelectedOrder(data.order);
      syncPayAmountFromOrder(data.order);
      onRefresh();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleRemoveItem(item) {
    if (!selectedOrder) return;
    setBusyItemId(item.id);
    setActionError('');

    try {
      const data = await removeOrderItem(selectedOrder.id, item.id);
      setSelectedOrder(data.order);
      syncPayAmountFromOrder(data.order);
      onRefresh();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleDeleteOrder(orderId) {
    const confirmed = window.confirm(
      `Permanently delete Order #${orderId} and all its items/payments? This cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await deleteOrder(orderId);
      setSelectedOrder(null);
      onRefresh();
    } catch (err) {
      alert(err.message);
    }
  }

  async function openOrderDetails(orderId) {
    setModalLoading(true);
    setActionError('');
    setCopiedSummary(false);
    setIsEditingDetails(false);
    resetAddItemForm();
    try {
      const data = await fetchOrderById(orderId);
      setSelectedOrder(data.order);
      syncEditForm(data.order);
      syncPayAmountFromOrder(data.order);
    } catch (err) {
      alert(err.message);
    } finally {
      setModalLoading(false);
    }
  }

  async function handleAddPayment(e) {
    e.preventDefault();
    if (!selectedOrder) return;
    setActionError('');

    try {
      await recordOrderPayment(selectedOrder.id, {
        amount: Number(payAmount),
        method: payMethod,
        reference_no: payRef || null,
      });
      setPayRef('');
      await openOrderDetails(selectedOrder.id);
      onRefresh();
    } catch (err) {
      setActionError(err.message);
    }
  }

  const overpaidAmount = selectedOrder
    ? Math.max(
        0,
        Number(
          (
            Number(selectedOrder.amount_paid || 0) -
            Number(selectedOrder.total_amount || 0)
          ).toFixed(2)
        )
      )
    : 0;

  const showOrderBadge = false; // set to true to show #{order.id} again
  
  return (
    <div className="card board-card">
      <div className="board-header">
        <div>
          <h2>Fulfillment & Ledger Board</h2>
          <p className="muted-text">
            Track deposits, settle balances, and update delivery stages
          </p>
        </div>
        <div className="board-actions">
          <button
            type="button"
            className="btn-ghost"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
          >
            Export CSV
          </button>
          <span className="pill-count">{filteredOrders.length} shown</span>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="filter-bar">
        <input
          type="search"
          placeholder="Search customer, @handle, or #ID..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Stages</option>
          {STATUS_OPTIONS.map((status) => (
            <option key={status} value={status}>
              {formatLabel(status)}
            </option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
        >
          <option value="all">All Payments</option>
          <option value="unpaid">Unpaid</option>
          <option value="deposit_paid">Deposit Paid</option>
          <option value="paid_in_full">Paid in Full</option>
        </select>
      </div>

      {/* Order Table */}
      {loading ? (
        <div className="empty-state">Loading orders...</div>
      ) : filteredOrders.length === 0 ? (
        <div className="empty-state">
          No matching orders yet. Add your first chat order on the left!
        </div>
      ) : (
        <div className="table-responsive">
          <table className="orders-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Target Date</th>
                <th>Payment</th>
                <th>Balance Due</th>
                <th>Stage</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <div className="customer-cell">
                      {showOrderBadge && (<span className="order-id">#{order.id}</span>)}
                      <div>
                        <strong>{order.customer_name}</strong>
                        {order.chat_handle && (
                          <div className="handle-text">{order.chat_handle}</div>
                        )}
                      </div>
                    </div>
                  </td>

                  <td>
                    <div>{formatDate(order.fulfillment_date)}</div>
                    <span className="type-tag">
                      {formatLabel(order.fulfillment_type)}
                    </span>
                  </td>

                  <td>
                    <span className={`badge badge-${order.payment_status}`}>
                      {formatLabel(order.payment_status)}
                    </span>
                    <div className="sub-money">
                      {formatCurrency(order.amount_paid)} /{' '}
                      {formatCurrency(order.total_amount)}
                    </div>
                  </td>

                  <td>
                    <strong
                      className={
                        Number(order.balance_due) > 0
                          ? 'balance-open'
                          : 'balance-clear'
                      }
                    >
                      {formatCurrency(order.balance_due)}
                    </strong>
                  </td>

                  <td>
                    <select
                      className={`status-select status-${order.fulfillment_status}`}
                      value={order.fulfillment_status}
                      onChange={(e) =>
                        handleStatusChange(order.id, e.target.value)
                      }
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {formatLabel(status)}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => openOrderDetails(order.id)}
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Slide-Over Modal for Items & Payment Settlement */}
      {(selectedOrder || modalLoading) && (
        <div
          className="modal-backdrop"
          onClick={() => !modalLoading && setSelectedOrder(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            {modalLoading || !selectedOrder ? (
              <p>Loading order details...</p>
            ) : (
              <>
                <div className="modal-header">
                  <div>
                    {showOrderBadge && (<span className="order-id">Order #{selectedOrder.id}</span>)}
                    <h3>{selectedOrder.customer_name}</h3>
                    <p className="muted-text">
                      {selectedOrder.chat_handle || 'No handle'} ·{' '}
                      {selectedOrder.contact_info || 'No contact info'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setSelectedOrder(null)}
                  >
                    ×
                  </button>
                </div>

                {actionError && <p className="error-banner">{actionError}</p>}

                {overpaidAmount > 0 && (
                  <div className="notes-box">
                    <strong>Note:</strong> Paid amount (
                    {formatCurrency(selectedOrder.amount_paid)}) exceeds current
                    order total ({formatCurrency(selectedOrder.total_amount)}) by{' '}
                    <strong>{formatCurrency(overpaidAmount)}</strong> after item
                    changes.
                  </div>
                )}

                <div className="modal-section">
                  <div className="receipt-header">
                    <h4>Customer, Schedule & Notes</h4>
                    {!isEditingDetails ? (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => {
                          syncEditForm(selectedOrder);
                          setActionError('');
                          setIsEditingDetails(true);
                        }}
                      >
                        Edit Details
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => {
                          syncEditForm(selectedOrder);
                          setActionError('');
                          setIsEditingDetails(false);
                        }}
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  {!isEditingDetails ? (
                    <>
                      <p className="muted-text">
                        {formatLabel(selectedOrder.fulfillment_type)} · Target:{' '}
                        <strong>{formatDate(selectedOrder.fulfillment_date)}</strong>
                      </p>
                      {selectedOrder.notes ? (
                        <div className="notes-box">
                          <strong>Notes:</strong> {selectedOrder.notes}
                        </div>
                      ) : (
                        <p className="muted-text">No notes added.</p>
                      )}
                    </>
                  ) : (
                    <>
                      <form className="edit-details-form" onSubmit={handleSaveDetails}>
                        <div className="grid-2">
                          <label>
                            Customer Name
                            <input
                              type="text"
                              value={editCustomerName}
                              onChange={(e) => setEditCustomerName(e.target.value)}
                              required
                            />
                          </label>
                          <label>
                            Chat Handle
                            <input
                              type="text"
                              placeholder="@handle"
                              value={editChatHandle}
                              onChange={(e) => setEditChatHandle(e.target.value)}
                            />
                          </label>
                        </div>

                        <label>
                          Contact Info
                          <input
                            type="text"
                            placeholder="Phone number or link"
                            value={editContactInfo}
                            onChange={(e) => setEditContactInfo(e.target.value)}
                          />
                        </label>

                        <div className="grid-2">
                          <label>
                            Target Date
                            <input
                              type="date"
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              required
                            />
                          </label>
                          <label>
                            Fulfillment
                            <select
                              value={editFulfillmentType}
                              onChange={(e) =>
                                setEditFulfillmentType(e.target.value)
                              }
                            >
                              <option value="pickup">Pickup</option>
                              <option value="delivery">Delivery</option>
                            </select>
                          </label>
                        </div>

                        <label>
                          Notes
                          <textarea
                            rows="2"
                            placeholder="Landmark, rider instructions, or chat notes..."
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                          />
                        </label>

                        <button
                          type="submit"
                          className="btn-primary"
                          disabled={savingDetails}
                        >
                          {savingDetails ? 'Saving...' : 'Save Changes'}
                        </button>
                      </form>

                      <form className="settle-box" onSubmit={handleAddExtraItem}>
                        <h4>Add More Items to Order</h4>
                        <div className="grid-3">
                          <input
                            type="text"
                            placeholder="Item name"
                            value={newItemName}
                            onChange={(e) => setNewItemName(e.target.value)}
                            required
                          />
                          <input
                            type="number"
                            min="1"
                            step="1"
                            placeholder="Qty"
                            value={newItemQty}
                            onChange={(e) => setNewItemQty(e.target.value)}
                            required
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Unit price"
                            value={newItemPrice}
                            onChange={(e) => setNewItemPrice(e.target.value)}
                            required
                          />
                        </div>
                        <button
                          type="submit"
                          className="btn-primary full-width"
                          disabled={addingItem}
                        >
                          {addingItem ? 'Adding Item...' : 'Add Item'}
                        </button>
                      </form>
                    </>
                  )}
                </div>

                <div className="receipt-box">
                  <div className="receipt-header">
                    <h4>Customer Chat Summary</h4>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={handleCopySummary}
                    >
                      {copiedSummary ? 'Copied!' : 'Copy for CX'}
                    </button>
                  </div>
                  <pre className="receipt-preview">
                    {buildCustomerSummary(selectedOrder)}
                  </pre>
                </div>

                <div className="modal-section">
                  <h4>Line Items</h4>
                  <ul className="detail-list">
                    {selectedOrder.items.map((item) => {
                      const isRowBusy = busyItemId === item.id;
                      return (
                        <li key={item.id}>
                          <span>
                            {item.quantity}× {item.product_name}
                          </span>
                          <div className="item-actions">
                            <strong>{formatCurrency(item.subtotal)}</strong>
                            <button
                              type="button"
                              className="btn-ghost"
                              disabled={isRowBusy || Number(item.quantity) <= 1}
                              onClick={() =>
                                handleAdjustItemQty(item, Number(item.quantity) - 1)
                              }
                              title="Decrease quantity"
                            >
                              −
                            </button>
                            <button
                              type="button"
                              className="btn-ghost"
                              disabled={isRowBusy}
                              onClick={() =>
                                handleAdjustItemQty(item, Number(item.quantity) + 1)
                              }
                              title="Increase quantity"
                            >
                              +
                            </button>
                            {selectedOrder.items.length > 1 && (
                              <button
                                type="button"
                                className="btn-ghost"
                                disabled={isRowBusy}
                                onClick={() => handleRemoveItem(item)}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="modal-section">
                  <h4>Payment Ledger</h4>
                  {selectedOrder.payments.length === 0 ? (
                    <p className="muted-text">No payments recorded yet.</p>
                  ) : (
                    <ul className="detail-list">
                      {selectedOrder.payments.map((p) => (
                        <li key={p.id}>
                          <span>
                            {formatLabel(p.method)}{' '}
                            {p.reference_no ? `(${p.reference_no})` : ''} ·{' '}
                            <small>{formatDate(p.paid_at)}</small>
                          </span>
                          <strong className="balance-clear">
                            +{formatCurrency(p.amount)}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {Number(selectedOrder.balance_due) > 0 && (
                  <form className="settle-box" onSubmit={handleAddPayment}>
                    <h4>Record Payment / Settle Balance</h4>
                    <div className="grid-3">
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        placeholder="Amount"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                      />
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value)}
                      >
                        <option value="gcash">GCash</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="cash">Cash</option>
                        <option value="other">Other</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Ref # (optional)"
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="btn-primary full-width">
                      Record Payment
                    </button>
                  </form>
                )}

                <div className="danger-zone">
                  {selectedOrder.fulfillment_status !== 'cancelled' && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() =>
                        handleStatusChange(selectedOrder.id, 'cancelled')
                      }
                    >
                      Cancel Order
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={() => handleDeleteOrder(selectedOrder.id)}
                  >
                    Delete Permanently
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}