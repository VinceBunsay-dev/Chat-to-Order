export function calculateOrderPaymentState(totalAmount, amountPaid) {
  const total = Number(totalAmount) || 0;
  const paid = Number(amountPaid) || 0;
  const balanceDue = Math.max(0, Number((total - paid).toFixed(2)));

  let paymentStatus = 'unpaid';
  if (paid >= total && total > 0) {
    paymentStatus = 'paid_in_full';
  } else if (paid > 0) {
    paymentStatus = 'deposit_paid';
  }

  return {
    totalAmount: total,
    amountPaid: paid,
    balanceDue,
    paymentStatus,
  };
}