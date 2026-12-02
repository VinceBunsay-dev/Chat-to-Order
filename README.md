# Chat-to-Order & Fulfillment Tracker

A full-stack order management and payment ledger web application built for social-commerce and chat-based sellers (Messenger, Instagram, Viber, WhatsApp). It replaces scattered chat threads and manual spreadsheets with a structured workflow for intake, deposit tracking, balance settlement, fulfillment stages, and customer chat summaries.

## Key Features

- **Chat Order Intake:** Create orders with customer details (`full_name`, `@chat_handle`, contact info), multiple line items, fulfillment type (`pickup` or `delivery`), target date, notes, and initial deposits.
- **Automated Payment & Balance Ledger:** Server-side calculation automatically determines `payment_status` (`unpaid`, `deposit_paid`, `paid_in_full`) and `balance_due`, while logging every payment with method (`GCash`, `Bank Transfer`, `Cash`, `Other`) and reference number.
- **Post-Order Editing & Item Add-Ons:** Update customer info, target schedule, fulfillment mode, and order notes, or append extra items to an existing order with atomic recalculation of totals and payment status.
- **Fulfillment & Ledger Board:** Filter orders by fulfillment stage (`reserved`, `ready`, `out_for_delivery`, `completed`, `cancelled`) or payment status, search by customer name, `@handle`, or order ID, and switch between light and dark modes.
- **One-Click CX Summary & CSV Export:** Generate formatted order/balance summaries ready to paste back into customer chats, and export filtered order records to CSV.

## Tech Stack

- **Frontend:** React, Vite, CSS (responsive layout with persistent dark/light theme)
- **Backend:** Node.js, Express, `mysql2/promise`
- **Database:** MySQL (5-table relational schema with transactional writes)

## Project Structure

```text
chat-order-tracker/
├── backend/
│   ├── config/
│   │   └── db.js                 # MySQL connection pool
│   ├── controllers/
│   │   └── orderController.js    # Transactional order, item & payment handlers
│   ├── routes/
│   │   └── orderRoutes.js        # REST API endpoints
│   ├── services/
│   │   └── paymentCalculator.js  # Server-side payment & balance state logic
│   └── server.js                 # Express server & health check
├── database/                     # MySQL schema & table definitions
├── frontend/
│   └── src/
│       ├── components/           # OrderForm, OrderList, SummaryCards
│       ├── services/             # API client (orderService.js)
│       └── utils/                # Currency/date formatters & CSV export
└── README.md