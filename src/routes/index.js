const router = require('express').Router();

router.get('/health', (_req, res) => res.json({ data: { status: 'ok', uptime: process.uptime() } }));
router.use('/', require('./auth.routes'));
router.use('/orders', require('./order.routes'));
router.use('/trucks', require('./truck.routes'));

module.exports = router;
