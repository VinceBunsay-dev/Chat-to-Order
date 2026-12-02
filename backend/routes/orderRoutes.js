import express from 'express';
import {
  createOrder,
  getOrders,
  getOrderById,
  addOrderPayment,
  updateOrderStatus,
  deleteOrder,
  updateOrderDetails,
  addOrderItem,
  updateOrderItem,
  removeOrderItem,
} from '../controllers/orderController.js';

const router = express.Router();

router.post('/', createOrder);
router.get('/', getOrders);
router.get('/:id', getOrderById);
router.post('/:id/payments', addOrderPayment);
router.patch('/:id/status', updateOrderStatus);
router.put('/:id/details', updateOrderDetails);
router.post('/:id/items', addOrderItem);
router.patch('/:id/items/:itemId', updateOrderItem);
router.delete('/:id/items/:itemId', removeOrderItem);
router.delete('/:id', deleteOrder);

export default router;