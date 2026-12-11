// Loads paintings from the API, renders them as cards, and lets visitors
// edit or delete a card without reloading the page.
// Every value from the database goes in through textContent, never innerHTML.

const grid = document.querySelector('#paintings');
const statusEl = document.querySelector('#gallery-status');
const retryButton = document.querySelector('#retry');
const actionMessage = document.querySelector('#action-message');

const priceFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const EMPTY_MESSAGE = 'No paintings are listed yet. Please check back soon.';

// Latest copy of each painting, keyed by id, so a card can be redrawn after an edit.
const paintingsById = new Map();

function formatSize(painting) {
  if (painting.width_in && painting.height_in) {
    return `${painting.width_in} × ${painting.height_in} in`;
  }
  return 'Size not listed';
}

// Shows a loading or error message. Pass an empty string to hide it.
function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.hidden = message === '';
  statusEl.classList.toggle('is-error', isError);
  retryButton.hidden = !isError;
}

// Shows the result of an edit or delete. Pass an empty string to hide it.
function setActionMessage(message, isError = false) {
  actionMessage.textContent = message;
  actionMessage.hidden = message === '';
  actionMessage.classList.toggle('is-error', isError);
}

function makeButton(label, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function makeField(labelText, input) {
  const wrapper = document.createElement('div');
  wrapper.className = 'edit-field';
  const label = document.createElement('label');
  label.textContent = labelText;
  label.htmlFor = input.id;
  wrapper.append(label, input);
  return wrapper;
}

function makeInput(type, id, value, options = {}) {
  const input = document.createElement('input');
  input.type = type;
  input.id = id;
  input.value = value ?? '';
  Object.assign(input, options);
  return input;
}

// Builds one painting card with Edit and Delete buttons.
function renderCard(painting, isFirst = false) {
  const card = document.createElement('li');
  card.className = 'painting-card';

  // Placeholder until paintings have their own photos stored in the database.
  const image = document.createElement('img');
  image.src = '/media/Artwork.jpg';
  image.width = 500;
  image.height = 500;
  image.alt = `Placeholder preview for ${painting.title}`;
  // The first card is the largest visible picture, so load it right away with high priority.
  image.loading = 'eager';
  image.fetchPriority = isFirst ? 'high' : 'auto';
  image.className = 'painting-image';

  const title = document.createElement('h2');
  title.textContent = painting.title;

  const details = document.createElement('p');
  details.textContent = `${painting.medium} · ${formatSize(painting)}`;

  const price = document.createElement('p');
  price.className = 'painting-price';
  price.textContent = priceFormat.format(painting.price);

  card.append(image, title, details, price);

  if (painting.status === 'sold') {
    const badge = document.createElement('span');
    badge.className = 'sold-badge';
    badge.textContent = 'Sold';
    card.append(badge);
  }

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  actions.append(
    makeButton('Edit', 'card-button', () => openEditor(card, painting.id)),
    makeButton('Delete', 'card-button card-button-danger', () => deletePainting(card, painting.id))
  );
  card.append(actions);

  return card;
}

function renderPaintings(paintings) {
  grid.replaceChildren();
  paintingsById.clear();
  paintings.forEach((painting, index) => {
    paintingsById.set(painting.id, painting);
    grid.append(renderCard(painting, index === 0));
  });
}

// Replaces a card with an editing form. Saving sends PUT and redraws the card.
function openEditor(card, id) {
  const painting = paintingsById.get(id);
  const prefix = `edit-${id}-`;

  const form = document.createElement('form');
  form.className = 'edit-form';
  form.noValidate = true;

  const title = makeInput('text', prefix + 'title', painting.title, { required: true, maxLength: 100 });
  const medium = makeInput('text', prefix + 'medium', painting.medium, { required: true, maxLength: 60 });
  const width = makeInput('number', prefix + 'width', painting.width_in, { min: 1, max: 200, step: 0.5 });
  const height = makeInput('number', prefix + 'height', painting.height_in, { min: 1, max: 200, step: 0.5 });
  const price = makeInput('number', prefix + 'price', painting.price, { required: true, min: 0, step: 0.01 });

  const status = document.createElement('select');
  status.id = prefix + 'status';
  for (const value of ['available', 'sold']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value === 'available' ? 'Available' : 'Sold';
    option.selected = painting.status === value;
    status.append(option);
  }

  const errorBox = document.createElement('p');
  errorBox.className = 'edit-error';
  errorBox.setAttribute('role', 'alert');

  const save = makeButton('Save', 'card-button', null);
  save.type = 'submit';
  const cancel = makeButton('Cancel', 'card-button', () => card.replaceWith(renderCard(paintingsById.get(id))));

  form.append(
    makeField('Title', title),
    makeField('Medium', medium),
    makeField('Width (in)', width),
    makeField('Height (in)', height),
    makeField('Price (USD)', price),
    makeField('Status', status),
    errorBox,
    (() => { const row = document.createElement('div'); row.className = 'card-actions'; row.append(save, cancel); return row; })()
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';

    // Simple checks before sending; the server checks again.
    const problems = [];
    if (title.value.trim() === '') problems.push('Title is required');
    if (medium.value.trim() === '') problems.push('Medium is required');
    if (price.value === '' || Number(price.value) < 0) problems.push('Price must be 0 or more');
    if (problems.length > 0) {
      errorBox.textContent = problems.join('. ') + '.';
      title.focus();
      return;
    }

    save.disabled = true;
    save.textContent = 'Saving…';

    try {
      const response = await fetch(`/api/paintings/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
        body: JSON.stringify({
          title: title.value.trim(),
          medium: medium.value.trim(),
          width_in: width.value === '' ? null : Number(width.value),
          height_in: height.value === '' ? null : Number(height.value),
          price: Number(price.value),
          status: status.value,
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (response.status === 200) {
        paintingsById.set(id, data);
        card.replaceWith(renderCard(data));
        setActionMessage(`"${data.title}" was updated.`);
      } else if (response.status === 404) {
        paintingsById.delete(id);
        card.remove();
        setActionMessage('That painting no longer exists.', true);
      } else if (response.status === 400) {
        errorBox.textContent = (data.details || ['The changes could not be saved']).join('. ') + '.';
        save.disabled = false;
        save.textContent = 'Save';
      } else {
        throw new Error(`Request failed with status ${response.status}`);
      }
    } catch (error) {
      console.error(error);
      errorBox.textContent = 'The changes could not be saved. Please try again.';
      save.disabled = false;
      save.textContent = 'Save';
    }
  });

  card.replaceChildren(form);
  title.focus();
}

async function deletePainting(card, id) {
  const painting = paintingsById.get(id);
  if (!confirm(`Delete "${painting.title}"? This cannot be undone.`)) return;

  try {
    const response = await fetch(`/api/paintings/${id}`, { method: 'DELETE', headers: { 'X-CSRF-Token': csrfToken } });

    if (response.status === 204 || response.status === 404) {
      paintingsById.delete(id);
      card.remove();
      if (grid.children.length === 0) {
        setStatus(EMPTY_MESSAGE);
      }
      setActionMessage(response.status === 204
        ? `"${painting.title}" was deleted.`
        : `"${painting.title}" was already gone.`);
    } else {
      throw new Error(`Request failed with status ${response.status}`);
    }
  } catch (error) {
    console.error(error);
    setActionMessage('The painting could not be deleted. Please try again.', true);
  }
}

async function loadPaintings() {
  grid.replaceChildren();
  setActionMessage('');
  setStatus('Loading paintings…');

  try {
    const response = await fetch('/api/paintings');
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }

    const paintings = await response.json();
    if (paintings.length === 0) {
      setStatus(EMPTY_MESSAGE);
      return;
    }

    renderPaintings(paintings);
    setStatus('');
  } catch (error) {
    console.error(error);
    setStatus('We could not load the paintings. Please try again.', true);
  }
}

// ---------- Edit and Delete visibility ----------

// Sent with every change request. Set when the page checks the session.
let csrfToken = '';

// Shows Edit and Delete only when the visitor is signed in on the admin page.
async function checkSession() {
  try {
    const response = await fetch('/api/admin/session');
    const data = await response.json();
    document.body.classList.toggle('is-admin', data.admin === true);
    csrfToken = data.csrfToken || '';
  } catch (error) {
    console.error(error);
    document.body.classList.remove('is-admin');
  }
}

retryButton.addEventListener('click', loadPaintings);
checkSession();
loadPaintings();
