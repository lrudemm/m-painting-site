// Get form and fields
const form = document.getElementById('inquiryForm');
const textInputs = form.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"]');
const radioInputs = form.querySelectorAll('input[type="radio"]');
const selectInputs = form.querySelectorAll('select');
const textareas = form.querySelectorAll('textarea');
const successMessage = document.getElementById('successMessage');
const formError = document.getElementById('formError');

// Validation rules and messages
const validationRules = {
    fullName: {
        minlength: 'Full name must be at least 2 characters',
        valueMissing: 'Full name is required'
    },
    email: {
        typeMismatch: 'Please enter a valid email address',
        valueMissing: 'Email is required'
    },
    phone: {
        patternMismatch: 'Phone format must be XXX-XXX-XXXX (e.g., 555-123-4567)',
        valueMissing: 'Phone number is required'
    },
    inquiryType: {
        valueMissing: 'Please select an inquiry type'
    },
    medium: {
        valueMissing: 'Please select a preferred medium'
    },
    estimatedSize: {
        patternMismatch: 'Please use format: WIDTHxHEIGHT (e.g., 24x36)',
    },
    message: {
        minlength: 'Message must be at least 10 characters',
        valueMissing: 'Message is required',
        tooShort: 'Message must be at least 10 characters'
    }
};

/**
 * Validate a single field in real-time
 * Reads validity flags and calls setCustomValidity() with tailored messages
 */
function validateField(field) {
    const errorDiv = document.getElementById(field.name + 'Error');
    const fieldRules = validationRules[field.name];
    
    // Clear previous custom message
    field.setCustomValidity('');
    
    // Check validity flags
    const validity = field.validity;
    let errorMessage = '';
    
    if (validity.valueMissing) {
        errorMessage = fieldRules?.valueMissing || 'This field is required';
    } else if (validity.typeMismatch) {
        errorMessage = fieldRules?.typeMismatch || `Please enter a valid ${field.type}`;
    } else if (validity.patternMismatch) {
        errorMessage = fieldRules?.patternMismatch || (field.title || 'Format is invalid');
    } else if (validity.tooShort) {
        errorMessage = fieldRules?.tooShort || fieldRules?.minlength || `Minimum length is ${field.minLength} characters`;
    } else if (validity.tooLong) {
        errorMessage = fieldRules?.maxlength || `Maximum length is ${field.maxLength} characters`;
    } else if (validity.rangeUnderflow) {
        errorMessage = fieldRules?.rangeUnderflow || 'Value is too low';
    } else if (validity.rangeOverflow) {
        errorMessage = fieldRules?.rangeOverflow || 'Value is too high';
    }
    
    // Set custom validity message (triggers :invalid pseudo-class)
    if (errorMessage) {
        field.setCustomValidity(errorMessage);
        errorDiv.textContent = errorMessage;
    } else {
        // Clear message when valid
        errorDiv.textContent = '';
    }

    // Tell screen readers whether this field currently has a problem
    field.setAttribute('aria-invalid', errorMessage ? 'true' : 'false');
}

/**
 * Validate radio button group
 */
function validateRadioGroup(name) {
    const radioButtons = form.querySelectorAll(`input[name="${name}"]`);
    const errorDiv = document.getElementById(name + 'Error');
    const fieldRules = validationRules[name];
    
    const isChecked = Array.from(radioButtons).some(radio => radio.checked);
    
    if (!isChecked) {
        errorDiv.textContent = fieldRules?.valueMissing || 'Please select an option';
        radioButtons.forEach(radio => radio.setCustomValidity('Please select an option'));
    } else {
        errorDiv.textContent = '';
        radioButtons.forEach(radio => radio.setCustomValidity(''));
    }
}

/**
 * Add real-time validation listeners to all fields
 */
function attachValidationListeners() {
    // Text, email, and tel inputs
    textInputs.forEach(field => {
        field.addEventListener('input', (e) => {
            validateField(e.target);
        });
        
        field.addEventListener('blur', (e) => {
            validateField(e.target);
        });
    });
    
    // Select dropdowns
    selectInputs.forEach(field => {
        field.addEventListener('change', (e) => {
            validateField(e.target);
        });
        
        field.addEventListener('blur', (e) => {
            validateField(e.target);
        });
    });
    
    // Textareas
    textareas.forEach(field => {
        field.addEventListener('input', (e) => {
            validateField(e.target);
        });
        
        field.addEventListener('blur', (e) => {
            validateField(e.target);
        });
    });
    
    // Radio buttons
    radioInputs.forEach(radio => {
        radio.addEventListener('change', (e) => {
            validateRadioGroup(e.target.name);
        });
    });
}

/**
 * Build the JSON body for POST /api/inquiries.
 * The inquiries table only stores name, email, message and painting_id, so the
 * extra form answers are written at the top of the message text.
 */
function buildInquiryPayload() {
    const inquiryType = document.querySelector('input[name="inquiryType"]:checked').value;
    const details = [
        `Inquiry type: ${inquiryType === 'commission' ? 'Commission a painting' : 'General question'}`,
        `Phone: ${document.getElementById('phone').value.trim()}`,
        `Preferred medium: ${document.getElementById('medium').selectedOptions[0].textContent}`,
        `Estimated size: ${document.getElementById('estimatedSize').value.trim() || 'Not specified'}`
    ].join('\n');

    return {
        name: document.getElementById('fullName').value.trim(),
        email: document.getElementById('email').value.trim(),
        message: `${details}\n\n${document.getElementById('message').value.trim()}`
    };
}

/**
 * Clear every error message and invalid flag on the form
 */
function clearAllErrors() {
    form.querySelectorAll('.error-message').forEach(div => { div.textContent = ''; });
    form.querySelectorAll('[aria-invalid]').forEach(field => field.setAttribute('aria-invalid', 'false'));
    formError.textContent = '';
}

/**
 * Handle form submission
 */
form.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Hide previous messages
    successMessage.classList.remove('show');
    successMessage.textContent = '';
    formError.textContent = '';

    // Validate all fields
    textInputs.forEach(field => validateField(field));
    selectInputs.forEach(field => validateField(field));
    textareas.forEach(field => validateField(field));
    validateRadioGroup('inquiryType');

    if (!form.checkValidity()) {
        // Focus the first invalid field so keyboard users land on the problem
        const firstInvalid = form.querySelector('input:invalid, select:invalid, textarea:invalid');
        if (firstInvalid) {
            firstInvalid.focus();
        }
        return;
    }

    const submitButton = form.querySelector('.btn-submit');
    submitButton.disabled = true;
    submitButton.textContent = 'Sending…';

    try {
        // Get the CSRF token for this visit, then send it with the inquiry.
        const tokenResponse = await fetch('/api/csrf');
        const { csrfToken } = await tokenResponse.json();

        const response = await fetch('/api/inquiries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
            body: JSON.stringify(buildInquiryPayload())
        });
        const data = await response.json().catch(() => ({}));

        if (response.status === 201) {
            displaySuccessMessage();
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
        formError.textContent = 'Your inquiry could not be sent. Please check your connection and try again.';
        formError.focus();
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = 'Send Inquiry';
    }
});

// "Clear Form" resets the fields, so the error messages should go too.
form.addEventListener('reset', () => {
    setTimeout(clearAllErrors, 0);
});

/**
 * Display success message
 */
function displaySuccessMessage() {
    const inquiryType = document.querySelector('input[name="inquiryType"]:checked').value;
    const typeLabel = inquiryType === 'commission' ? 'commission request' : 'inquiry';
    successMessage.textContent = `✓ Thank you! Your ${typeLabel} has been received. I'll get back to you soon via email or phone.`;
    successMessage.classList.add('show');
}

/**
 * Initialize validation listeners when page loads
 */
document.addEventListener('DOMContentLoaded', () => {
    attachValidationListeners();
});
