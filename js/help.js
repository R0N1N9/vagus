// Help now: crisis lines, the line and person you chose, and the fastest calming tools.
// Reachable from every screen, works offline, and keeps everything on this device.
import * as store from './store.js';

// Kept in step with the suite's safety stance (R0N1N9/monogatari, docs/SAFETY.md).
export const LINES = [
  { where: 'US and Canada', name: 'Suicide & Crisis Lifeline', call: '988', text: '988' },
  { where: 'UK and Ireland', name: 'Samaritans', call: '116 123' },
  { where: 'Australia', name: 'Lifeline', call: '13 11 14', text: '0477 13 11 14' },
];
export const ELSEWHERE = 'https://findahelpline.com';

// Below this calm level the app offers Help now alongside the exercises.
export const LOW = 20;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dial = (n) => String(n).replace(/[^\d+]/g, '');
const call = (n, label = 'Call') => `<a class="button" href="tel:${dial(n)}">${label}</a>`;
const text = (n) => `<a class="button" href="sms:${dial(n)}">Text</a>`;

// The gentle card shown when a reading comes out very low.
export const lowCard = () => `
  <aside class="help-card" role="note">
    <p><strong>If this feels like too much,</strong> you don't have to handle it alone.</p>
    <a class="button" href="#/help">Help now</a>
  </aside>`;

export function render(app) {
  const mine = store.get('helpLine') ?? {};
  const person = store.get('helpPerson') ?? {};
  app.innerHTML = `
    <header class="top"><a href="#/">Back</a></header>
    <h1 class="title">You don't have to carry this alone</h1>
    <p>If you might act on thoughts of harming yourself, or you're in danger, call your local emergency number now.</p>

    ${mine.number || person.number ? `
    <section class="help-mine">
      ${mine.number ? `<div class="help-line"><span><strong>${esc(mine.name || 'My crisis line')}</strong><small>${esc(mine.number)}</small></span>${call(mine.number)}</div>` : ''}
      ${person.number ? `<div class="help-line"><span><strong>${esc(person.name || 'My person')}</strong><small>${esc(person.number)}</small></span><span class="row">${text(person.number)}${call(person.number)}</span></div>` : ''}
    </section>` : ''}

    <section>
      <h2>Crisis lines</h2>
      <div class="list">
        ${LINES.map((l) => `
        <div class="help-line">
          <span><strong>${l.name}</strong><small>${l.where} · ${l.call}</small></span>
          <span class="row">${l.text ? text(l.text) : ''}${call(l.call)}</span>
        </div>`).join('')}
      </div>
      <p><a href="${ELSEWHERE}" target="_blank" rel="noopener">Find a helpline in your country</a></p>
    </section>

    <section>
      <h2>Right now</h2>
      <div class="tiles">
        <a class="tile urgent" href="#/r/down"><strong>Calm down now</strong><small>Sigh, then slow breathing, 4 min</small></a>
        <a class="tile" href="#/x/ground"><strong>Five senses</strong><small>Ground yourself, 2 min</small></a>
      </div>
    </section>

    <details>
      <summary>Add your own crisis line and a person to reach</summary>
      <form id="help-form" class="help-form">
        <label>Crisis line name <input id="ln" autocomplete="off" value="${esc(mine.name)}" placeholder="e.g. my local line"></label>
        <label>Its number <input id="lnum" type="tel" value="${esc(mine.number)}"></label>
        <label>A person you trust <input id="pn" autocomplete="off" value="${esc(person.name)}"></label>
        <label>Their number <input id="pnum" type="tel" value="${esc(person.number)}"></label>
        <button class="primary" type="submit">Save on this device</button>
      </form>
    </details>

    <footer class="note">Vagus is a practice tool, not a crisis or medical service. What you save here stays on this device.</footer>`;

  app.querySelector('#help-form').onsubmit = (e) => {
    e.preventDefault();
    const v = (id) => app.querySelector(id).value.trim();
    store.set('helpLine', { name: v('#ln'), number: v('#lnum') });
    store.set('helpPerson', { name: v('#pn'), number: v('#pnum') });
    render(app);
  };
}
