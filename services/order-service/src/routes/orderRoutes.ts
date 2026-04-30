import { Router } from 'express';
import { OrderController } from '../controllers/orderController';
import { Schemas, validate } from '@nexus/common';

const router = Router();

router.post('/', validate(Schemas.order.create), OrderController.create);
router.get('/', OrderController.getAll);
router.get('/:id', OrderController.getById);

export default router;
