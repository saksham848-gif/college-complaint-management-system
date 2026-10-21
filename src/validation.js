const categories = ['Facilities', 'Academics', 'Hostel', 'IT', 'Safety', 'Other'];
const priorities = ['low', 'medium', 'high'];
const statuses = ['in_progress', 'resolved', 'rejected'];

function validEmail(value) {
  return typeof value === 'string'
    && value.length <= 255
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function validText(value, min, max) {
  return typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
}

function validPassword(value) {
  return typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value, 'utf8') <= 72;
}

module.exports = { categories, priorities, statuses, validEmail, validText, validPassword };
