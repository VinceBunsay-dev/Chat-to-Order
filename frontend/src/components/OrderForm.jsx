import { useState } from 'react';
import { createOrder } from '../services/orderService';
import { formatCurrency } from '../utils/formatters';

const emptyItem = { item_name: '', quantity: 1, unit_price: '' };

export default function OrderForm({ onOrderCreated }) {
  const today = new Date().toISOString().slice(0, 10);

  const [customerName, setCustomerName] = useState('');
  const [chatHandle, setChatHandle] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState('pickup');
  const [fulfillmentDate, setFulfillmentDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([{ ...emptyItem }]);
  const [initialDeposit, setInitialDeposit] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('gcash');
  const [referenceNo, setReferenceNo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const computedTotal = items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0),
    0
  );

  function handleItemChange(index, field, value) {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  }

  function addItemRow() {
    setItems((prev) => [...prev, { ...emptyItem }]);
  }

  function removeItemRow(index) {
    if (items.length === 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const cleanedItems = items.map((item) => ({
        item_name: item.item_name.trim(),
        quantity: Number(item.quantity) || 1,
        unit_price: Number(item.unit_price) || 0,
      }));

      await createOrder({
        customer_name: customerName,
        chat_handle: chatHandle || null,
        contact_info: contactInfo || null,
        fulfillment_type: fulfillmentType,
        fulfillment_date: fulfillmentDate,
        notes: notes || null,
        items: cleanedItems,
        initial_deposit: Number(initialDeposit) || 0,
        payment_method: paymentMethod,
        reference_no: referenceNo || null,
      });

      setCustomerName('');
      setChatHandle('');
      setContactInfo('');
      setNotes('');
      setItems([{ ...emptyItem }]);
      setInitialDeposit('');
      setReferenceNo('');
      onOrderCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="card form-card" onSubmit={handleSubmit}>
      <h2>New Chat Order</h2>

      {error && <p className="error-banner">{error}</p>}

      <div className="grid-2">
        <label>
          Customer Name *
          <input
            type="text"
            required
            placeholder="e.g., Maya Santos"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
          />
        </label>

        <label>
          Chat Handle
          <input
            type="text"
            placeholder="e.g., @maya.santos"
            value={chatHandle}
            onChange={(e) => setChatHandle(e.target.value)}
          />
        </label>
      </div>

      <div className="grid-3">
        <label>
          Contact Info
          <input
            type="text"
            placeholder="0917..."
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
          />
        </label>

        <label>
          Fulfillment
          <select
            value={fulfillmentType}
            onChange={(e) => setFulfillmentType(e.target.value)}
          >
            <option value="pickup">Pickup</option>
            <option value="delivery">Delivery</option>
          </select>
        </label>

        <label>
          Target Date *
          <input
            type="date"
            required
            value={fulfillmentDate}
            onChange={(e) => setFulfillmentDate(e.target.value)}
          />
        </label>
      </div>

      <div className="items-section">
        <div className="section-header">
          <strong>Order Items</strong>
          <button type="button" className="btn-secondary" onClick={addItemRow}>
            + Add Item
          </button>
        </div>

        {items.map((item, idx) => (
          <div className="item-row" key={idx}>
            <input
              type="text"
              required
              placeholder="Item / Product name"
              value={item.item_name}
              onChange={(e) => handleItemChange(idx, 'item_name', e.target.value)}
            />
            <input
              type="number"
              min="1"
              required
              placeholder="Qty"
              value={item.quantity}
              onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
            />
            <input
              type="number"
              min="0"
              step="0.01"
              required
              placeholder="Unit Price"
              value={item.unit_price}
              onChange={(e) => handleItemChange(idx, 'unit_price', e.target.value)}
            />
            {items.length > 1 && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => removeItemRow(idx)}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="grid-3">
        <label>
          Initial Deposit
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="0.00"
            value={initialDeposit}
            onChange={(e) => setInitialDeposit(e.target.value)}
          />
        </label>

        <label>
          Payment Method
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
          >
            <option value="gcash">GCash</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="cash">Cash</option>
            <option value="other">Other</option>
          </select>
        </label>

        <label>
          Reference No.
          <input
            type="text"
            placeholder="Optional ref #"
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
          />
        </label>
      </div>

      <label>
        Chat Notes
        <input
          type="text"
          placeholder="Special instructions, delivery landmark, etc."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>

      <div className="form-footer">
        <span className="total-preview">
          Order Total: <strong>{formatCurrency(computedTotal)}</strong>
        </span>
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : 'Save Order'}
        </button>
      </div>
    </form>
  );
}