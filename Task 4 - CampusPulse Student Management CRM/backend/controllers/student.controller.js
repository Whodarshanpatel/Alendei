const studentService = require('../services/student.service');
const { generateStudentsWorkbook } = require('../services/export.service');
const { importFromDirectory } = require('../services/import.service');
const importPreviewService = require('../services/import-preview.service');
const env = require('../config/env');

async function list(req, res, next) {
  try {
    const data = await studentService.listStudents(req.query);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

async function meta(_req, res, next) {
  try {
    const data = await studentService.getFilterMeta();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const student = await studentService.getStudentById(req.params.id);
    res.json({ success: true, data: student });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const student = await studentService.createStudent(req.body, req.user?.name);
    res.status(201).json({ success: true, data: student, message: 'Student created' });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const student = await studentService.updateStudent(req.params.id, req.body, req.user?.name);
    res.json({ success: true, data: student, message: 'Student updated' });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const deleted = await studentService.deleteStudent(req.params.id);
    res.json({ success: true, data: deleted, message: 'Student deleted' });
  } catch (err) {
    next(err);
  }
}

async function bulk(req, res, next) {
  try {
    const result = await studentService.bulkUpdateStudents(req.body.ids, req.body.action);
    res.json({ success: true, data: result, message: `Updated ${result.modifiedCount} students` });
  } catch (err) {
    next(err);
  }
}

async function addInteraction(req, res, next) {
  try {
    const interaction = await studentService.addInteraction(req.params.id, {
      ...req.body,
      author: req.user?.name || 'Faculty Admin',
    });
    res.status(201).json({ success: true, data: interaction, message: 'Activity logged' });
  } catch (err) {
    next(err);
  }
}

async function toggleInteraction(req, res, next) {
  try {
    const interaction = await studentService.toggleInteractionComplete(req.params.interactionId);
    res.json({ success: true, data: interaction });
  } catch (err) {
    next(err);
  }
}

async function exportExcel(req, res, next) {
  try {
    const { workbook } = await generateStudentsWorkbook(req.query);
    const stamp = new Date().toISOString().slice(0, 10);
    const divLabel = req.query.division && req.query.division !== 'all' ? `_${req.query.division}` : '';
    const fileName = `CSE_Students${divLabel}_${stamp}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
}

async function importDataset(req, res, next) {
  try {
    const reset = req.body?.reset === true || req.body?.reset === 'true';
    const report = await importFromDirectory(env.datasetDir, { reset });
    res.json({ success: true, data: report, message: `Imported ${report.totalProcessed} records from ${report.filesProcessed} files` });
  } catch (err) {
    next(err);
  }
}

async function previewExcelImport(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please upload an .xlsx file' });
    }
    const preview = await importPreviewService.createImportPreview(req.file.path, req.file.originalname);
    res.status(201).json({
      success: true,
      data: preview,
      message: `Validated ${preview.summary.rowsScanned} rows from ${preview.file}`,
    });
  } catch (err) {
    if (req.file?.path) await importPreviewService.removeTemporaryFile(req.file.path);
    next(err);
  }
}

async function remapExcelImport(req, res, next) {
  try {
    const preview = await importPreviewService.remapImportPreview(req.params.token, req.body.mapping || {});
    res.json({ success: true, data: preview });
  } catch (err) {
    next(err);
  }
}

async function suggestExcelImportMapping(req, res, next) {
  try {
    const result = await importPreviewService.suggestImportMapping(req.params.token);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function confirmExcelImport(req, res, next) {
  try {
    const report = await importPreviewService.confirmImportPreview(req.params.token);
    res.json({
      success: true,
      data: report,
      message: `Imported ${report.inserted} new and ${report.updated} updated students${report.rejected ? `; skipped ${report.rejected} rows` : ''}.`,
    });
  } catch (err) {
    next(err);
  }
}

async function discardExcelImport(req, res, next) {
  try {
    importPreviewService.discardImportPreview(req.params.token);
    res.json({ success: true, message: 'Import preview discarded.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  meta,
  getOne,
  create,
  update,
  remove,
  bulk,
  addInteraction,
  toggleInteraction,
  exportExcel,
  importDataset,
  previewExcelImport,
  remapExcelImport,
  suggestExcelImportMapping,
  confirmExcelImport,
  discardExcelImport,
};
