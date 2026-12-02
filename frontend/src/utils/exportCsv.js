function escapeCsvValue(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportOrdersToCsv(orders, filename = 'chat-orders.csv') {
  const headers = [
    'Order ID',
    'Customer Name',
    'Chat Handle',
    'Contact Info',
    'Fulfillment Type',
    'Fulfillment Date',
    'Fulfillment Stage',
    'Payment Status',
    'Total Amount',
    'Amount Paid',
    'Balance Due',
    'Notes',
  ];

  const rows = (orders || []).map((order) => [
    order.id,
    order.customer_name,
    order.chat_handle || '',
    order.contact_info || '',
    order.fulfillment_type,
    order.fulfillment_date ? String(order.fulfillment_date).slice(0, 10) : '',
    order.fulfillment_status,
    order.payment_status,
    Number(order.total_amount || 0).toFixed(2),
    Number(order.amount_paid || 0).toFixed(2),
    Number(order.balance_due || 0).toFixed(2),
    order.notes || '',
  ]);

  const csvContent = [headers, ...rows]
    .map((row) => row.map(escapeCsvValue).join(','))
    .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}