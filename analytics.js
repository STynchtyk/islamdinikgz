(() => {
  'use strict';

  const counter = document.querySelector('#visitor-count');
  const tableBody = document.querySelector('#visitor-days');
  if (!counter || !tableBody) return;

  function showUnavailable() {
    counter.textContent = '—';
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 2;
    cell.textContent = '—';
    row.append(cell);
    tableBody.replaceChildren(row);
  }

  fetch('/api/analytics?action=track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
    .then((response) => response.ok ? response.json() : null)
    .then((data) => {
      if (!Number.isSafeInteger(data?.totalVisitors) || !Array.isArray(data.days)) return showUnavailable();
      const lang = document.documentElement.lang;
      const locale = ({ ky: 'ky-KG', ru: 'ru-RU', en: 'en-US' })[lang] || 'ru-RU';
      counter.textContent = data.totalVisitors.toLocaleString(locale);
      const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
      tableBody.replaceChildren(...data.days.map((day) => {
        const row = document.createElement('tr');
        const date = document.createElement('td');
        const visitors = document.createElement('td');
        date.dataset.date = day.date;
        date.textContent = dateFormat.format(new Date(`${day.date}T12:00:00Z`));
        visitors.textContent = Number(day.visitors || 0).toLocaleString(locale);
        row.append(date, visitors);
        return row;
      }));
    })
    .catch(showUnavailable);
})();
