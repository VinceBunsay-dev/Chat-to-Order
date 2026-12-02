import { formatCurrency } from '../utils/formatters';

export default function SummaryCards({ orders }) {
  const totalOrders = orders.length;
  const activeCount = orders.filter(
    (o) => !['completed', 'cancelled'].includes(o.fulfillment_status)
  ).length;

  const totalCollected = orders.reduce(
    (sum, o) => sum + (Number(o.amount_paid) || 0),
    0
  );

  const totalBalanceDue = orders
    .filter((o) => o.fulfillment_status !== 'cancelled')
    .reduce((sum, o) => sum + (Number(o.balance_due) || 0), 0);

  return (
    <section className="kpi-grid">
      <div className="kpi-card">
        <span className="kpi-label">Total Orders</span>
        <strong className="kpi-value">{totalOrders}</strong>
        <span className="kpi-sub">All recorded chat orders</span>
      </div>

      <div className="kpi-card">
        <span className="kpi-label">Active Pipeline</span>
        <strong className="kpi-value">{activeCount}</strong>
        <span className="kpi-sub">Reserved, ready, or in transit</span>
      </div>

      <div className="kpi-card kpi-success">
        <span className="kpi-label">Collected Revenue</span>
        <strong className="kpi-value">{formatCurrency(totalCollected)}</strong>
        <span className="kpi-sub">Deposits & full payments</span>
      </div>

      <div className="kpi-card kpi-warning">
        <span className="kpi-label">Collectible Balance</span>
        <strong className="kpi-value">{formatCurrency(totalBalanceDue)}</strong>
        <span className="kpi-sub">Pending customer balances</span>
      </div>
    </section>
  );
}