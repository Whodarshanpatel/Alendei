const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema(
  {
    enrollmentNo: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    rollNo: {
      type: Number,
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    rawName: {
      type: String,
      default: '',
    },
    divisionCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    divisionShort: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    divisionNumber: {
      type: Number,
      default: 0,
      index: true,
    },
    semester: {
      type: Number,
      default: 5,
    },
    department: {
      type: String,
      default: 'CSE',
      trim: true,
    },
    academicYear: {
      type: String,
      default: '2025-26',
      trim: true,
    },
    labBatchNo: {
      type: Number,
      required: true,
      index: true,
    },
    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
    },
    admissionPrefix: {
      type: String,
      default: '',
      index: true,
    },
    cohortLabel: {
      type: String,
      default: 'Unknown',
      index: true,
    },
    enrollmentValid: {
      type: Boolean,
      default: true,
      index: true,
    },
    dataFlags: {
      type: [String],
      default: [],
      index: true,
    },
    status: {
      type: String,
      enum: ['Active', 'At Risk', 'Counseling', 'On Hold', 'Graduated', 'Inactive'],
      default: 'Active',
      index: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    guardianName: {
      type: String,
      default: '',
      trim: true,
    },
    guardianPhone: {
      type: String,
      default: '',
      trim: true,
    },
    attendanceRate: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    cgpa: {
      type: Number,
      min: 0,
      max: 10,
      default: null,
    },
    counselor: {
      type: String,
      default: '',
      trim: true,
    },
    tags: {
      type: [String],
      default: [],
      index: true,
    },
    followUpDate: {
      type: Date,
      default: null,
      index: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    sourceFile: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

studentSchema.index({ divisionShort: 1, rollNo: 1 });
studentSchema.index({ divisionCode: 1, labBatchNo: 1 });
studentSchema.index({ name: 'text', enrollmentNo: 'text', email: 'text', tags: 'text' });

module.exports = mongoose.model('Student', studentSchema);
