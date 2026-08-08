const router = require('express').Router();
const auth = require('../middlewares/auth');
const c = require('../controllers/order.controller');

router.use(auth);

router.route('/').get(c.list).post(c.create);
router.route('/:id').get(c.get).patch(c.update).put(c.update).delete(c.remove);
router.patch('/:id/status', c.updateStatus);

module.exports = router;
