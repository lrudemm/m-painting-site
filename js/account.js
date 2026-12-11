// Customer accounts: register, sign in, see a welcome message, change your name, and sign out.
const signedOutSection = document.querySelector('#signedOutSection');
const signedInSection = document.querySelector('#signedInSection');
const welcomeHeading = document.querySelector('#welcomeHeading');
const registerForm = document.querySelector('#registerForm');
const registerError = document.querySelector('#registerError');
const loginForm = document.querySelector('#loginForm');
const loginError = document.querySelector('#loginError');
const profileForm = document.querySelector('#profileForm');
const profileName = document.querySelector('#profileName');
const profileMessage = document.querySelector('#profileMessage');
const logoutButton = document.querySelector('#logoutButton');

// The CSRF token proves the request came from this page. The server sends it after sign-in.
let csrfToken = '';

// Gets a fresh CSRF token for this visit. Sign-in and registration require it too.
async function fetchCsrf() {
  const response = await fetch('/api/csrf');
  const data = await response.json();
  return data.csrfToken;
}

// Shows the welcome area for a signed-in customer, or the sign-in and register forms otherwise.
// Names are set with textContent, so anything typed in a name is shown as plain text.
function showCustomer(user) {
  csrfToken = user ? user.csrfToken || '' : '';
  signedOutSection.hidden = Boolean(user);
  signedInSection.hidden = !user;
  if (user) {
    welcomeHeading.textContent = `Welcome, ${user.name}`;
    profileName.value = user.name;
  }
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

// Reads the page's current customer from the server when it loads.
async function checkSession() {
  try {
    const response = await fetch('/api/users/me');
    if (response.ok) {
      showCustomer(await response.json());
      return;
    }
  } catch (error) {
    console.error(error);
  }
  showCustomer(null);
}

async function signIn(email, password) {
  const token = await fetchCsrf();
  const response = await fetch('/api/users/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
    body: JSON.stringify({ email, password }),
  });
  return response;
}

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  registerError.hidden = true;
  const name = document.querySelector('#registerName').value;
  const email = document.querySelector('#registerEmail').value;
  const password = document.querySelector('#registerPassword').value;
  try {
    const token = await fetchCsrf();
    const response = await fetch('/api/users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ name, email, password }),
    });
    if (!response.ok) {
      const data = await response.json();
      showError(registerError, data.error || 'Could not create the account.');
      return;
    }
    // A new account signs in straight away.
    const login = await signIn(email, password);
    if (login.ok) showCustomer(await login.json());
  } catch (error) {
    console.error(error);
    showError(registerError, 'Could not create the account. Please check your connection.');
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.hidden = true;
  try {
    const response = await signIn(
      document.querySelector('#loginEmail').value,
      document.querySelector('#loginPassword').value
    );
    if (response.ok) {
      showCustomer(await response.json());
      return;
    }
    showError(loginError, 'That email or password is not correct.');
  } catch (error) {
    console.error(error);
    showError(loginError, 'Sign-in failed. Please check your connection and try again.');
  }
});

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  profileMessage.hidden = true;
  try {
    const response = await fetch('/api/users/me', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ name: profileName.value }),
    });
    if (!response.ok) {
      showError(profileMessage, 'Your name could not be saved.');
      return;
    }
    const user = await response.json();
    welcomeHeading.textContent = `Welcome, ${user.name}`;
    profileMessage.textContent = 'Saved.';
    profileMessage.hidden = false;
  } catch (error) {
    console.error(error);
    showError(profileMessage, 'Your name could not be saved. Please try again.');
  }
});

logoutButton.addEventListener('click', async () => {
  await fetch('/api/users/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken } });
  showCustomer(null);
});

checkSession();
