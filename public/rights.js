// Know Your Rights explorer: shows one view at a time (sectors, scenarios, legal details).
// The URL hash picks the view, so the browser Back button and shared links work.
function showRightsView(moveFocus) {
    const views = [...document.querySelectorAll('#rights-explorer [data-view]')];
    if (!views.length) return;
    const target = views.find(v => `#${v.id}` === location.hash) || views[0];
    views.forEach(v => { v.hidden = v !== target; });
    if (moveFocus) {
        target.querySelector('h2').focus({ preventScroll: true });
        target.scrollIntoView();
    }
}

// The portal borrows the explorer from rights.html the first time it is opened.
async function loadRights() {
    if (document.querySelector('#rights-explorer [data-view]')) return;
    try {
        const res = await fetch('rights.html');
        const page = new DOMParser().parseFromString(await res.text(), 'text/html');
        document.getElementById('rights-explorer').replaceWith(page.getElementById('rights-explorer'));
        showRightsView();
    } catch (err) {
        console.error(err); // the link to rights.html stays visible
    }
}

window.addEventListener('hashchange', () => showRightsView(true));
showRightsView();
