// Draws the meeting point for the sample workshop on an OpenStreetMap map. No API key is needed.
// If the library or the map tiles fail to load, the visitor sees a message instead of a blank box.
const MEETING_POINT = [48.8584, 2.2945]; // Eiffel Tower, a public landmark
const mapEl = document.getElementById('workshop-map');
const mapMessage = document.getElementById('map-message');

function showMapMessage(text) {
  mapMessage.textContent = text;
  mapMessage.hidden = false;
}

function startMap() {
  if (typeof window.L === 'undefined') {
    mapEl.hidden = true;
    showMapMessage('The map could not be loaded. Please refresh the page to try again.');
    return;
  }

  const map = L.map(mapEl).setView(MEETING_POINT, 15);
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  tiles.on('tileerror', () => {
    showMapMessage('Some parts of the map could not be loaded. Please check your connection and refresh.');
  });
  tiles.addTo(map);
  L.marker(MEETING_POINT).addTo(map).bindPopup('Meeting point: south pillar of the Eiffel Tower');

  // Lets a visitor who has dragged or zoomed away return to the meeting point at the starting zoom.
  const recenterButton = document.getElementById('recenter-map');
  recenterButton.hidden = false;
  recenterButton.addEventListener('click', () => map.setView(MEETING_POINT, 15));
}

startMap();
