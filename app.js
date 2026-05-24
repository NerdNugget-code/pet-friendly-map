const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const MAP_CENTER = [127.0346, 37.5991];
const DATA_URL = "data/places.json";

const FILTER_OPTIONS = {
  space: ["실내", "테라스", "야외", "확인 필요"],
  size: ["소형견", "중형견", "대형견", "고양이", "기타"],
  status: ["제보됨", "확인 필요", "확인 완료"],
};

const state = {
  map: null,
  markers: new Map(),
  places: [],
  filteredPlaces: [],
  selectedPlaceId: null,
  filters: {
    category: "all",
    space: new Set(),
    size: new Set(),
    status: new Set(),
  },
};

const elements = {};

document.addEventListener("DOMContentLoaded", () => {
  cacheElements();
  initMap();
  bindReportModal();
  bindFilterEvents();
  loadPlaces();
});

function cacheElements() {
  elements.categoryFilter = document.querySelector("#categoryFilter");
  elements.spaceFilters = document.querySelector("#spaceFilters");
  elements.sizeFilters = document.querySelector("#sizeFilters");
  elements.statusFilters = document.querySelector("#statusFilters");
  elements.placeList = document.querySelector("#placeList");
  elements.resultCount = document.querySelector("#resultCount");
  elements.placeDetail = document.querySelector("#placeDetail");
  elements.resetFilters = document.querySelector("#resetFilters");
  elements.reportModal = document.querySelector("#reportModal");
  elements.openReportModal = document.querySelector("#openReportModal");
  elements.closeReportModal = document.querySelector("#closeReportModal");
}

function initMap() {
  state.map = new maplibregl.Map({
    container: "map",
    style: MAP_STYLE_URL,
    center: MAP_CENTER,
    zoom: 14,
    attributionControl: true,
  });

  state.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
  state.map.scrollZoom.disable();
}

async function loadPlaces() {
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) {
      throw new Error(`장소 데이터를 불러오지 못했습니다. (${response.status})`);
    }

    const places = await response.json();
    state.places = places.filter((place) => place.public_visible === true);
    renderFilterControls();
    applyFilters();
  } catch (error) {
    elements.placeList.innerHTML = `<p class="empty-state">${error.message}</p>`;
    elements.placeDetail.innerHTML = `<p class="empty-state">데이터 로딩 오류를 확인해 주세요.</p>`;
  }
}

function renderFilterControls() {
  const categories = [...new Set(state.places.map((place) => place.category))].sort();

  categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    elements.categoryFilter.append(option);
  });

  renderCheckboxGroup(elements.spaceFilters, "space", FILTER_OPTIONS.space);
  renderCheckboxGroup(elements.sizeFilters, "size", FILTER_OPTIONS.size);
  renderCheckboxGroup(elements.statusFilters, "status", FILTER_OPTIONS.status);
}

function renderCheckboxGroup(container, filterName, options) {
  options.forEach((option) => {
    const id = `${filterName}-${option.replace(/\s/g, "-")}`;
    const label = document.createElement("label");
    label.className = "checkbox-pill";
    label.setAttribute("for", id);

    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.value = option;
    input.dataset.filterName = filterName;

    const span = document.createElement("span");
    span.textContent = option;

    label.append(input, span);
    container.append(label);
  });
}

function bindFilterEvents() {
  elements.categoryFilter.addEventListener("change", (event) => {
    state.filters.category = event.target.value;
    applyFilters();
  });

  [elements.spaceFilters, elements.sizeFilters, elements.statusFilters].forEach((group) => {
    group.addEventListener("change", (event) => {
      if (!event.target.matches("input[type='checkbox']")) return;
      const filterName = event.target.dataset.filterName;
      const value = event.target.value;

      if (event.target.checked) {
        state.filters[filterName].add(value);
      } else {
        state.filters[filterName].delete(value);
      }

      applyFilters();
    });
  });

  elements.resetFilters.addEventListener("click", resetFilters);
}

function applyFilters() {
  state.filteredPlaces = state.places.filter((place) => {
    const categoryMatch =
      state.filters.category === "all" || place.category === state.filters.category;
    const spaceMatch = matchesAnySelected(place.pet_space, state.filters.space);
    const sizeMatch = matchesAnySelected(place.pet_size, state.filters.size);
    const statusMatch =
      state.filters.status.size === 0 || state.filters.status.has(place.verification_status);

    return categoryMatch && spaceMatch && sizeMatch && statusMatch;
  });

  renderMarkers();
  renderPlaceList();
  syncSelectedPlaceAfterFilter();
}

function matchesAnySelected(values, selectedValues) {
  if (selectedValues.size === 0) return true;
  return values.some((value) => selectedValues.has(value));
}

function renderMarkers() {
  state.markers.forEach((marker) => marker.remove());
  state.markers.clear();

  state.filteredPlaces.forEach((place) => {
    const markerElement = document.createElement("button");
    markerElement.className = `map-marker ${getStatusClass(place.verification_status)}`;
    markerElement.type = "button";
    markerElement.title = place.name;
    markerElement.setAttribute("aria-label", `${place.name} 선택`);

    markerElement.addEventListener("click", () => selectPlace(place.id, true));

    const marker = new maplibregl.Marker({ element: markerElement, anchor: "bottom" })
      .setLngLat([place.lng, place.lat])
      .addTo(state.map);

    state.markers.set(place.id, marker);
  });
}

function renderPlaceList() {
  elements.resultCount.textContent = `${state.filteredPlaces.length}곳`;

  if (state.filteredPlaces.length === 0) {
    elements.placeList.innerHTML = `<p class="empty-state">조건에 맞는 장소가 없습니다.</p>`;
    return;
  }

  elements.placeList.innerHTML = state.filteredPlaces.map(createPlaceListItem).join("");

  elements.placeList.querySelectorAll("[data-place-id]").forEach((button) => {
    button.addEventListener("click", () => selectPlace(button.dataset.placeId, true));
  });
}

function createPlaceListItem(place) {
  const selectedClass = place.id === state.selectedPlaceId ? "is-selected" : "";
  return `
    <button class="place-list-item ${selectedClass}" type="button" data-place-id="${place.id}">
      <span>
        <strong>${place.name}</strong>
        <small>${place.area} · ${place.category}</small>
      </span>
      <span class="status-badge ${getStatusClass(place.verification_status)}">
        ${place.verification_status}
      </span>
    </button>
  `;
}

function selectPlace(placeId, moveMap = false) {
  const place = state.places.find((item) => item.id === placeId);
  if (!place) return;

  state.selectedPlaceId = placeId;
  renderPlaceCard(place);
  renderPlaceList();
  updateMarkerSelection();

  if (moveMap) {
    state.map.flyTo({
      center: [place.lng, place.lat],
      zoom: Math.max(state.map.getZoom(), 15),
      essential: true,
    });
  }
}

function renderPlaceCard(place) {
  elements.placeDetail.innerHTML = `
    <div class="detail-header">
      <span class="status-badge ${getStatusClass(place.verification_status)}">
        ${place.verification_status}
      </span>
      <span>${place.last_checked} 기준</span>
    </div>
    <h2>${place.name}</h2>
    <p class="address">${place.address}</p>
    <dl class="detail-grid">
      <div>
        <dt>업종</dt>
        <dd>${place.category}</dd>
      </div>
      <div>
        <dt>동반 공간</dt>
        <dd>${place.pet_space.join(", ")}</dd>
      </div>
      <div>
        <dt>가능 대상</dt>
        <dd>${place.pet_size.join(", ")}</dd>
      </div>
      <div>
        <dt>편의 요소</dt>
        <dd>${place.amenities.length ? place.amenities.join(", ") : "확인 필요"}</dd>
      </div>
    </dl>
    <div class="tag-block">
      ${place.conditions.map((condition) => `<span>${condition}</span>`).join("")}
    </div>
    <p class="notes">${place.notes}</p>
    <p class="source">출처: ${place.source_type}</p>
  `;
}

function updateMarkerSelection() {
  state.markers.forEach((marker, placeId) => {
    marker.getElement().classList.toggle("is-selected", placeId === state.selectedPlaceId);
  });
}

function syncSelectedPlaceAfterFilter() {
  const selectedStillVisible = state.filteredPlaces.some(
    (place) => place.id === state.selectedPlaceId,
  );

  if (!selectedStillVisible) {
    state.selectedPlaceId = null;
    elements.placeDetail.innerHTML =
      '<p class="empty-state">지도 마커나 목록에서 장소를 선택해 주세요.</p>';
  }

  updateMarkerSelection();
}

function resetFilters() {
  state.filters.category = "all";
  state.filters.space.clear();
  state.filters.size.clear();
  state.filters.status.clear();

  elements.categoryFilter.value = "all";
  document
    .querySelectorAll(".filter-group input[type='checkbox']")
    .forEach((input) => {
      input.checked = false;
    });

  applyFilters();
}

function bindReportModal() {
  elements.openReportModal.addEventListener("click", openReportModal);
  elements.closeReportModal.addEventListener("click", closeReportModal);
  elements.reportModal.addEventListener("click", (event) => {
    if (event.target === elements.reportModal) closeReportModal();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && elements.reportModal.getAttribute("aria-hidden") === "false") {
      closeReportModal();
    }
  });
}

function openReportModal() {
  elements.reportModal.setAttribute("aria-hidden", "false");
  elements.closeReportModal.focus();
}

function closeReportModal() {
  elements.reportModal.setAttribute("aria-hidden", "true");
  elements.openReportModal.focus();
}

function getStatusClass(status) {
  return {
    제보됨: "status-reported",
    "확인 필요": "status-needs-check",
    "확인 완료": "status-verified",
  }[status] || "status-needs-check";
}
