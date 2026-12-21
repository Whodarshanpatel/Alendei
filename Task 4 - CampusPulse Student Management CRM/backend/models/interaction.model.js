const mongoose = require('mongoose');

const interactionSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
      index: true,
    },
    enrollmentNo: {
      type: String,
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['Note', 'Call', 'Email', 'Meeting', 'Counseling', 'Status Change', 'Follow-up'],
      default: 'Note',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    content: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    author: {
      type: String,
      default: 'Faculty Admin',
      trim: true,
    },
    followUpDate: {
      type: Date,
      default: null,
    },
    completed: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

interactionSchema.index({ createdAt: -1 });
interactionSchema.index({ completed: 1, followUpDate: 1 });

module.exports = mongoose.model('Interaction', interactionSchema);
