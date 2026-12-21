const express = require('express');
const multer = require('multer');
const os = require('os');
const path = require('path');
const ctrl = require('../controllers/student.controller');
const { requireRole } = require('../middleware/auth.middleware');
const { AppError } = require('../middleware/error.middleware');

const router = express.Router();

const upload = multer({
  dest: path.join(os.tmpdir(), 'student-crm-uploads'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.originalname.toLowerCase().endsWith('.xlsx')) {
      cb(null, true);
    } else {
      cb(new AppError(400, 'Only .xlsx Excel files are supported'));
    }
  },
});

// Read & export routes: all authenticated roles (admin, faculty, viewer)
router.get('/', ctrl.list);
router.get('/meta', ctrl.meta);
router.get('/export', ctrl.exportExcel);
router.get('/:id', ctrl.getOne);

// Admin-only destructive / bulk dataset operations
router.post('/import-dataset', requireRole('admin'), ctrl.importDataset);
router.post('/import-previews', requireRole('admin'), upload.single('file'), ctrl.previewExcelImport);
router.put('/import-previews/:token/mapping', requireRole('admin'), ctrl.remapExcelImport);
router.post('/import-previews/:token/ai-mapping', requireRole('admin'), ctrl.suggestExcelImportMapping);
router.post('/import-previews/:token/confirm', requireRole('admin'), ctrl.confirmExcelImport);
router.delete('/import-previews/:token', requireRole('admin'), ctrl.discardExcelImport);
router.post('/', requireRole('admin'), ctrl.create);
router.delete('/:id', requireRole('admin'), ctrl.remove);

// Faculty + Admin CRM write operations
router.post('/bulk', requireRole('admin', 'faculty'), ctrl.bulk);
router.put('/:id', requireRole('admin', 'faculty'), ctrl.update);
router.post('/:id/interactions', requireRole('admin', 'faculty'), ctrl.addInteraction);
router.patch('/interactions/:interactionId/toggle', requireRole('admin', 'faculty'), ctrl.toggleInteraction);

module.exports = router;
