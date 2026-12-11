// Sign-in and sign-out for the admin page. The server sets the session cookie.
const loginForm = document.querySelector('#loginForm');
const emailInput = document.querySelector('#adminEmail');
const passwordInput = document.querySelector('#adminPassword');
const loginError = document.querySelector('#loginError');
const adminSignedIn = document.querySelector('#adminSignedIn');
const logoutButton = document.querySelector('#logoutButton');

// The CSRF token proves the request came from this page. The server sends it after sign-in.
let csrfToken = '';

// Shows the sign-in form when signed out, or the sign-out button when signed in.
function setSignedIn(isAdmin, token = '') {
  loginForm.hidden = isAdmin;
  adminSignedIn.hidden = !isAdmin;
  loginError.hidden = true;
  csrfToken = isAdmin ? token : '';
}

async function checkSession() {
  try {
    const response = await fetch('/api/admin/session');
    const data = await response.json();
    setSignedIn(data.admin === true, data.csrfToken || '');
  } catch (error) {
    console.error(error);
    setSignedIn(false);
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.hidden = true;
  try {
    const tokenResponse = await fetch('/api/csrf');
    const { csrfToken: loginToken } = await tokenResponse.json();
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': loginToken },
      body: JSON.stringify({ email: emailInput.value, password: passwordInput.value }),
    });
    if (response.ok) {
      const data = await response.json();
      emailInput.value = '';
      passwordInput.value = '';
      setSignedIn(true, data.csrfToken || '');
      return;
    }
    loginError.textContent = 'That email or password is not correct.';
    loginError.hidden = false;
  } catch (error) {
    console.error(error);
    loginError.textContent = 'Sign-in failed. Please check your connection and try again.';
    loginError.hidden = false;
  }
});

logoutButton.addEventListener('click', async () => {
  await fetch('/api/users/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken } });
  setSignedIn(false);
});

checkSession();
