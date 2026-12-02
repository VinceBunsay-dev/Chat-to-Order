import { useEffect, useState } from 'react';
import { fetchOrders } from './services/orderService';
import SummaryCards from './components/SummaryCards';
import OrderForm from './components/OrderForm';
import OrderList from './components/OrderList';
import './App.css';

function getInitialDarkMode() {
  const saved = localStorage.getItem('cot_dark_mode');
  if (saved !== null) {
    return saved === 'true';
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export default function App() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [darkMode, setDarkMode] = useState(getInitialDarkMode);
  const [activeTab, setActiveTab] = useState('dashboard');

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-theme',
      darkMode ? 'dark' : 'light'
    );
    localStorage.setItem('cot_dark_mode', String(darkMode));
  }, [darkMode]);

  async function loadOrders() {
    try {
      setError('');
      const data = await fetchOrders();
      setOrders(data.orders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
  }, []);

  async function handleOrderCreated() {
    await loadOrders();
    setActiveTab('ledger');
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-badge">CO</div>
            <div>
              <h1>Chat-to-Order Tracker</h1>
              <p>Social Commerce Order, Deposit & Fulfillment Operations</p>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn-theme"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle dark mode"
            >
              {darkMode ? '☀ Light Mode' : '☾ Dark Mode'}
            </button>
            <button type="button" className="btn-secondary" onClick={loadOrders}>
              ↻ Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {error && (
          <div className="error-banner">
            Backend connection issue: {error}
          </div>
        )}

        <nav className="view-tabs" aria-label="Workspace views">
          <button
            type="button"
            className={activeTab === 'dashboard' ? 'tab-btn is-active' : 'tab-btn'}
            onClick={() => setActiveTab('dashboard')}
          >
            Dashboard
          </button>
          <button
            type="button"
            className={activeTab === 'ledger' ? 'tab-btn is-active' : 'tab-btn'}
            onClick={() => setActiveTab('ledger')}
          >
            Fulfillment & Ledger Board
          </button>
          <button
            type="button"
            className={activeTab === 'new-order' ? 'tab-btn is-active' : 'tab-btn'}
            onClick={() => setActiveTab('new-order')}
          >
            New Chat Order
          </button>
        </nav>

        {activeTab === 'dashboard' && (
          <section className="dashboard-view">
            <SummaryCards orders={orders} />
            <div className="dashboard-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => setActiveTab('new-order')}
              >
                + New Chat Order
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveTab('ledger')}
              >
                Open Fulfillment & Ledger Board
              </button>
            </div>
          </section>
        )}

        {activeTab === 'new-order' && (
          <section className="view-panel single-view">
            <OrderForm onOrderCreated={handleOrderCreated} />
          </section>
        )}

        {activeTab === 'ledger' && (
          <section className="view-panel single-view">
            <OrderList
              orders={orders}
              loading={loading}
              onRefresh={loadOrders}
            />
          </section>
        )}
      </main>
    </div>
  );
}