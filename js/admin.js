// Sign-in and sign-out for the admin page. The server sets the session cookie.
const loginForm = document.querySelector('#loginForm');
const passwordInput = document.querySelector('#adminPassword');
const loginError = document.querySelector('#loginError');
const adminSignedIn = document.querySelector('#adminSignedIn');
const logoutButton = document.querySelector('#logoutButton');

// Shows the sign-in form when signed out, or the sign-out button when signed in.
function setSignedIn(isAdmin) {
  loginForm.hidden = isAdmin;
  adminSignedIn.hidden = !isAdmin;
  loginError.hidden = true;
}

async function checkSession() {
  try {
    const response = await fetch('/api/admin/session');
    const data = await response.json();
    setSignedIn(data.admin === true);
  } catch (error) {
    console.error(error);
    setSignedIn(false);
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError.hidden = true;
  try {
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: passwordInput.value }),
    });
    if (response.ok) {
      passwordInput.value = '';
      setSignedIn(true);
      return;
    }
    loginError.textContent = 'That password is not correct.';
    loginError.hidden = false;
  } catch (error) {
    console.error(error);
    loginError.textContent = 'Sign-in failed. Please check your connection and try again.';
    loginError.hidden = false;
  }
});

logoutButton.addEventListener('click', async () => {
  await fetch('/api/admin/logout', { method: 'POST' });
  setSignedIn(false);
});

checkSession();
