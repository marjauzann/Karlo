const router = require('express').Router();
const auth = require('../middlewares/auth');
const c = require('../controllers/truck.controller');

router.use(auth);

router.route('/').get(c.list).post(c.create);
router.patch('/:id/location', c.updateLocation);
router.get('/:id/distance', c.distanceToOrder);
router.get('/:id/distance/:orderId', c.distanceToOrder);
router.route('/:id').get(c.get).patch(c.update).put(c.update).delete(c.remove);

module.exports = router;
