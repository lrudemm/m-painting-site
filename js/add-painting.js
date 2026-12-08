// Validation and submission for the add-painting form.
// Built-in constraint checks run first; setCustomValidity() adds messages for the
// cases the browser can't check on its own (for example, a title made only of spaces).

const form = document.getElementById('paintingForm');
const successMessage = document.getElementById('successMessage');
const formError = document.getElementById('formError');
const fieldIds = ['title', 'medium', 'width', 'height', 'price'];

const messages = {
  title: {
    valueMissing: 'Title is required',
    tooShort: 'Title must be at least 2 characters',
    blank: 'Title cannot be only spaces',
  },
  medium: {
    valueMissing: 'Medium is required',
    patternMismatch: 'Medium can only use letters, spaces, commas and hyphens',
    blank: 'Medium cannot be only spaces',
  },
  width: {
    rangeUnderflow: 'Width must be at least 1 inch',
    rangeOverflow: 'Width must be 200 inches or less',
    badInput: 'Width must be a number',
  },
  height: {
    rangeUnderflow: 'Height must be at least 1 inch',
    rangeOverflow: 'Height must be 200 inches or less',
    badInput: 'Height must be a number',
  },
  price: {
    valueMissing: 'Price is required',
    rangeUnderflow: 'Price cannot be negative',
    badInput: 'Price must be a number',
  },
};

// Checks one field, shows its message, and returns true if it is valid.
function checkField(field) {
  const errorDiv = document.getElementById(field.id + 'Error');
  const rules = messages[field.id];

  field.setCustomValidity('');

  let message = '';
  const validity = field.validity;
  const isBlankText = (field.id === 'title' || field.id === 'medium') &&
                      field.value.length > 0 && field.value.trim() === '';

  if (isBlankText) {
    message = rules.blank;
  } else {
    for (const flag of ['valueMissing', 'tooShort', 'patternMismatch', 'rangeUnderflow', 'rangeOverflow', 'badInput']) {
      if (validity[flag] && rules[flag]) {
        message = rules[flag];
        break;
      }
    }
  }

  field.setCustomValidity(message);
  errorDiv.textContent = message;
  field.setAttribute('aria-invalid', message ? 'true' : 'false');
  return message === '';
}

function clearAllErrors() {
  form.querySelectorAll('.error-message').forEach(div => { div.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach(field => field.setAttribute('aria-invalid', 'false'));
  formError.textContent = '';
}

// Real-time feedback while typing and when leaving a field
fieldIds.forEach(id => {
  const field = document.getElementById(id);
  field.addEventListener('input', () => checkField(field));
  field.addEventListener('blur', () => checkField(field));
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  successMessage.classList.remove('show');
  successMessage.textContent = '';
  formError.textContent = '';

  const allValid = fieldIds.map(id => checkField(document.getElementById(id))).every(Boolean);
  if (!allValid) {
    document.querySelector('[aria-invalid="true"]').focus();
    return;
  }

  const width = document.getElementById('width').value;
  const height = document.getElementById('height').value;
  const payload = {
    title: document.getElementById('title').value.trim(),
    medium: document.getElementById('medium').value.trim(),
    width_in: width === '' ? null : Number(width),
    height_in: height === '' ? null : Number(height),
    price: Number(document.getElementById('price').value),
    status: document.getElementById('status').value,
  };

  const submitButton = form.querySelector('.btn-submit');
  submitButton.disabled = true;
  submitButton.textContent = 'Saving…';

  try {
    const response = await fetch('/api/paintings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));

    if (response.status === 201) {
      successMessage.textContent = `"${data.title}" was added to the gallery.`;
      successMessage.classList.add('show');
      form.reset();
      clearAllErrors();
    } else if (response.status === 400) {
      formError.textContent = `Please check the form: ${(data.details || []).join('. ')}`;
      formError.focus();
    } else {
      throw new Error(`Request failed with status ${response.status}`);
    }
  } catch (error) {
    console.error(error);
    formError.textContent = 'The painting could not be saved. Please check your connection and try again.';
    formError.focus();
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Add Painting';
  }
});

form.addEventListener('reset', () => {
  setTimeout(clearAllErrors, 0);
});


// Sent with the add request. Set when the page checks the session.
let csrfToken = '';

// Only the signed-in admin can add paintings. Anyone else sees a note instead of the form.
async function checkAdminForAddPage() {
  try {
    const response = await fetch('/api/admin/session');
    const data = await response.json();
    if (data.admin === true) {
      csrfToken = data.csrfToken || '';
      return;
    }
  } catch (error) {
    console.error(error);
  }
  form.hidden = true;
  document.getElementById('adminNotice').hidden = false;
}

checkAdminForAddPage();
