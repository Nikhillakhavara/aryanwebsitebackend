import { Router } from 'express';
import {
  getAllTables,
  getTableById,
  getTableAvailability,
  createTable,
  updateTable,
  deleteTable,
  updateTableStatus,
} from '../controllers/table.controller';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();

// Public routes
router.get('/', getAllTables);
router.get('/slots', (req, res, next) => {
  // Redirect to booking slots endpoint
  res.redirect(307, `/api/v1/bookings/slots?${new URLSearchParams(req.query as any).toString()}`);
});
router.get('/:id/availability', getTableAvailability);
router.get('/:id', getTableById);

// Admin routes
router.post('/', authenticate, authorize('ADMIN'), createTable);
router.put('/:id', authenticate, authorize('ADMIN'), updateTable);
router.delete('/:id', authenticate, authorize('ADMIN'), deleteTable);
router.put('/:id/status', authenticate, authorize('ADMIN'), updateTableStatus);

export default router;
