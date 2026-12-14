// login.js — sign-in form. In demo mode any email works; with Supabase the planner's invited email + password.
// Depends on: db.js, ui.js. Used by: app.js route #/login.
import { db } from '../db.js';
import { h, showError } from '../ui.js';

export async function render(el) {
  const err = h('div.error');
  const form = h('form.stack', {
    id: 'login',
    onsubmit: async (e) => {
      e.preventDefault();
      const email = form.email.value.trim();
      if (!email) return showError(err, 'Enter your email');
      showError(err, null);
      try {
        await db.signIn(email, form.password.value);
        location.hash = '#/';   // app.js sends them to the first tab they may see
      } catch (ex) { showError(err, ex.message === 'Invalid login credentials' ? 'Wrong email or password' : ex); }
    },
  },
  h('label', 'Email', h('input', { name: 'email', type: 'email', autocomplete: 'username' })),
  h('label', 'Password', h('input', { name: 'password', type: 'password', autocomplete: 'current-password' })),
  h('button.primary', { type: 'submit' }, 'Sign in'),
  err);
  el.append(h('div.card', { style: { maxWidth: '400px' } }, h('h1', 'Sign in'),
    db.mode === 'demo' ? h('p.muted.small', 'Demo mode: any email works. Data stays in this browser.') : null, form));
}
