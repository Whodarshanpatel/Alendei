const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },
    seq: {
      type: Number
    }
  },
  {
    versionKey: false
  }
);

/**
 * Atomically increments and returns the next sequence number for a named counter.
 * @param {string} name
 * @param {number} startAt
 * @returns {Promise<number>}
 */
counterSchema.statics.getNextSequence = async function getNextSequence(name, startAt = 1000) {
  const updated = await this.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    {
      new: true,
      upsert: true
    }
  );
  return startAt + updated.seq;
};

module.exports = mongoose.model('Counter', counterSchema);
