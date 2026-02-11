const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');

// Get current settings
router.get('/start-location', settingsController.getStartLocation);
router.get('/walk-sheet', settingsController.getWalkSheetConfig);

// Update settings (POST routes)
router.post('/start-location', settingsController.updateStartLocation);
router.post('/walk-sheet', settingsController.updateWalkSheetConfig);

module.exports = router;