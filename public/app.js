'use strict';

/* =========================================================================
 * 설정 — 날짜/시간 범위는 여기서 바꾸면 됩니다.
 * ========================================================================= */
const CONFIG = {
  // 만남 후보 날짜 (6/23 화 ~ 6/28 일)
  days: [
    { date: '2026-06-23', wd: '화' },
    { date: '2026-06-24', wd: '수' },
    { date: '2026-06-25', wd: '목' },
    { date: '2026-06-26', wd: '금' },
    { date: '2026-06-27', wd: '토', weekend: true },
    { date: '2026-06-28', wd: '일', weekend: true },
  ],
  startHour: 9, // 오전 9시부터
  endHour: 24, // 자정까지 (마지막 칸 23:30~24:00)
  slotMinutes: 30,
};

/* =========================================================================
 * 파생 데이터
 * ========================================================================= */
function buildTimes() {
  const times = [];
  for (
    let m = CONFIG.startHour * 60;
    m < CONFIG.endHour * 60;
    m += CONFIG.slotMinutes
  ) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    times.push(`${hh}:${mm}`);
  }
  return times;
}
const TIMES = buildTimes();

const slotId = (date, time) => `${date}_${time}`;

// 보기 좋은 라벨: "화 6/23 19:00"
function prettySlot(id) {
  const [date, time] = id.split('_');
  const day = CONFIG.days.find((d) => d.date === date);
  const md = date.slice(5).replace('-', '/').replace(/^0/, ''); // 06-23 -> 6/23
  return { wd: day ? day.wd : '', md, time };
}

function escapeHtml(s) {
  return String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

/* =========================================================================
 * 상태
 * ========================================================================= */
const state = {
  name: '',
  mySlots: new Set(), // 내가 선택한 slotId
  people: {}, // { name: [slotId,...] }  (서버 데이터)
  total: 0,
  dirty: false, // 저장 안 된 변경 있음
  loadedName: null, // 서버에서 불러온 이름 (충돌 방지용)
  pickedId: null, // 모두 보기에서 눌러본 칸
};

/* =========================================================================
 * DOM
 * ========================================================================= */
const $ = (sel) => document.querySelector(sel);
const nameInput = $('#name');
const saveStatus = $('#save-status');
const loadHint = $('#load-hint');
const gridMe = $('#grid-me');
const gridAll = $('#grid-all');
const meCount = $('#me-count');

/* =========================================================================
 * 그리드 생성
 * ========================================================================= */
function buildHeader(grid) {
  const corner = document.createElement('div');
  corner.className = 'corner head-cell';
  grid.appendChild(corner);
  for (const d of CONFIG.days) {
    const md = d.date.slice(5).replace('-', '/').replace(/^0/, '');
    const cell = document.createElement('div');
    cell.className = 'head-cell' + (d.weekend ? ' weekend' : '');
    cell.innerHTML = `<div class="wd">${d.wd}</div><div class="dt">${md}</div>`;
    grid.appendChild(cell);
  }
}

function buildGrid(grid, { interactive }) {
  grid.innerHTML = '';
  buildHeader(grid);

  TIMES.forEach((time, ti) => {
    const isHour = time.endsWith(':00');
    // 시간 라벨 (정시만 표시, 30분은 .half로 숨김)
    const label = document.createElement('div');
    label.className = 'time-label' + (isHour ? '' : ' half');
    label.textContent = time;
    grid.appendChild(label);

    // 각 날짜 칸
    for (const d of CONFIG.days) {
      const cell = document.createElement('div');
      cell.className =
        'cell' + (isHour ? ' hour-line' : '') + (d.weekend ? ' weekend' : '');
      cell.dataset.id = slotId(d.date, time);
      grid.appendChild(cell);
    }
  });

  if (interactive) attachSelection(grid);
}

/* =========================================================================
 * 드래그 선택 (마우스 + 터치 통합: Pointer Events)
 * ========================================================================= */
function attachSelection(grid) {
  let dragging = false;
  let mode = 'add'; // 'add' | 'remove'

  function paint(cell) {
    if (!cell) return;
    const id = cell.dataset.id;
    if (!id) return;
    if (mode === 'add') {
      state.mySlots.add(id);
      cell.classList.add('selected');
    } else {
      state.mySlots.delete(id);
      cell.classList.remove('selected');
    }
  }

  grid.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    e.preventDefault();
    dragging = true;
    mode = state.mySlots.has(cell.dataset.id) ? 'remove' : 'add';
    paint(cell);
    try {
      grid.setPointerCapture(e.pointerId);
    } catch (_) {}
  });

  grid.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    // 포인터 캡처 상태에서도 실제로 손가락/마우스 아래 있는 칸을 찾는다
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el && el.closest ? el.closest('.cell') : null;
    if (cell && grid.contains(cell)) paint(cell);
  });

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    updateMeCount();
    markDirty();
    scheduleSave();
  }
  grid.addEventListener('pointerup', endDrag);
  grid.addEventListener('pointercancel', endDrag);
  window.addEventListener('pointerup', endDrag);
}

function syncMyGridFromState() {
  gridMe.querySelectorAll('.cell').forEach((cell) => {
    cell.classList.toggle('selected', state.mySlots.has(cell.dataset.id));
  });
  updateMeCount();
}

function updateMeCount() {
  meCount.textContent = `선택한 시간: ${state.mySlots.size}칸`;
}

/* =========================================================================
 * 저장 / 불러오기
 * ========================================================================= */
let saveTimer = null;
function markDirty() {
  state.dirty = true;
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 600);
}

function setStatus(text, cls) {
  saveStatus.textContent = text;
  saveStatus.className = 'save-status' + (cls ? ' ' + cls : '');
}

async function saveNow() {
  const name = nameInput.value.trim();
  state.name = name;
  if (!name) {
    setStatus('이름 먼저!', 'error');
    return;
  }
  setStatus('저장 중…', 'saving');
  try {
    const res = await fetch('/api/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, slots: [...state.mySlots] }),
    });
    if (!res.ok) throw new Error('save failed');
    const data = await res.json();
    state.people = data.people || {};
    state.total = data.total || 0;
    state.dirty = false;
    state.loadedName = name;
    const t = new Date();
    const hh = String(t.getHours()).padStart(2, '0');
    const mm = String(t.getMinutes()).padStart(2, '0');
    setStatus(`저장됨 ✓ ${hh}:${mm}`, 'saved');
  } catch (err) {
    setStatus('저장 실패', 'error');
  }
}

async function fetchData() {
  const res = await fetch('/api/data', { cache: 'no-store' });
  const data = await res.json();
  state.people = data.people || {};
  state.total = data.total || 0;
  return data;
}

// 같은 이름이 이미 저장돼 있으면 불러올 수 있게 안내
function refreshLoadHint() {
  const name = nameInput.value.trim();
  if (name && state.people[name] && name !== state.loadedName) {
    loadHint.classList.remove('hidden');
    loadHint.innerHTML = `"${escapeHtml(
      name
    )}" 님의 저장된 선택이 있어요. <a id="load-link">불러오기</a>`;
    $('#load-link').onclick = () => loadPerson(name);
  } else {
    loadHint.classList.add('hidden');
  }
}

function loadPerson(name) {
  const slots = state.people[name] || [];
  state.mySlots = new Set(slots);
  state.loadedName = name;
  syncMyGridFromState();
  refreshLoadHint();
  setStatus('불러옴 ✓', 'saved');
}

/* =========================================================================
 * 모두 보기 (히트맵)
 * ========================================================================= */
function countMap() {
  // slotId -> [names]
  const map = new Map();
  for (const [name, slots] of Object.entries(state.people)) {
    for (const s of slots) {
      if (!map.has(s)) map.set(s, []);
      map.get(s).push(name);
    }
  }
  return map;
}

function heatStyle(count, total) {
  if (count === 0) return { bg: '#ffffff', show: false };
  // 인원 비율로 초록 농도 조절
  const ratio = total > 0 ? count / total : 0;
  const alpha = 0.22 + ratio * 0.7; // 0.22 ~ 0.92
  const isMax = count === total && total > 0;
  return {
    bg: isMax
      ? 'rgba(22,163,74,0.95)'
      : `rgba(34,197,94,${alpha.toFixed(3)})`,
    show: true,
    light: ratio > 0.55,
  };
}

function renderAll() {
  const map = countMap();
  const total = state.total;
  $('#respond-count').textContent = `응답 ${total}명`;

  gridAll.querySelectorAll('.cell').forEach((cell) => {
    const id = cell.dataset.id;
    const names = map.get(id) || [];
    const c = names.length;
    const st = heatStyle(c, total);
    cell.style.background = st.bg;
    cell.style.color = st.light ? '#ffffff' : '#15803d';
    cell.textContent = st.show ? String(c) : '';
    cell.classList.toggle('picked', id === state.pickedId);
  });

  renderBestTimes(map, total);
}

// 가장 많은 인원이 겹치는 연속 구간 찾기
function renderBestTimes(map, total) {
  const box = $('#best-times');
  if (total === 0) {
    box.innerHTML =
      '<p class="best-empty">아직 응답이 없어요. 먼저 내 시간을 입력해보세요!</p>';
    return;
  }

  // 전체 최대 인원수
  let maxCount = 0;
  for (const names of map.values()) maxCount = Math.max(maxCount, names.length);
  if (maxCount === 0) {
    box.innerHTML = '<p class="best-empty">겹치는 시간이 아직 없어요.</p>';
    return;
  }

  // 날짜별로 연속된 (maxCount 인원) 구간 병합
  const segments = [];
  for (const d of CONFIG.days) {
    let run = null;
    for (let i = 0; i < TIMES.length; i++) {
      const id = slotId(d.date, TIMES[i]);
      const c = (map.get(id) || []).length;
      if (c === maxCount) {
        if (run) run.endIdx = i;
        else run = { date: d.date, wd: d.wd, startIdx: i, endIdx: i };
      } else if (run) {
        segments.push(run);
        run = null;
      }
    }
    if (run) segments.push(run);
  }

  // 끝 시간 = 마지막 칸 시작 + slotMinutes
  function endTimeOf(idx) {
    const start = TIMES[idx];
    const [h, m] = start.split(':').map(Number);
    const tot = h * 60 + m + CONFIG.slotMinutes;
    return `${String(Math.floor(tot / 60) % 24 || 24).padStart(2, '0')}:${String(
      tot % 60
    ).padStart(2, '0')}`;
  }

  // 긴 구간 우선
  segments.sort(
    (a, b) => b.endIdx - b.startIdx - (a.endIdx - a.startIdx)
  );

  const allLabel = maxCount === total ? '모두 가능' : `${maxCount}명`;
  const chips = segments
    .slice(0, 8)
    .map((s) => {
      const md = s.date.slice(5).replace('-', '/').replace(/^0/, '');
      const start = TIMES[s.startIdx];
      const end = endTimeOf(s.endIdx);
      return `<span class="chip">${s.wd} ${md} ${start}~${end}</span>`;
    })
    .join('');

  box.innerHTML =
    `<p class="best-title">🎯 가장 많이 겹치는 시간 · ${allLabel}</p>` +
    `<div class="best-chips">${chips}</div>`;
}

function showDetail(id) {
  const map = countMap();
  const available = map.get(id) || [];
  const everyone = Object.keys(state.people);
  const unavailable = everyone.filter((n) => !available.includes(n));
  const p = prettySlot(id);
  const endIdx = TIMES.indexOf(id.split('_')[1]);
  const panel = $('#detail-panel');

  const okNames = available.length
    ? available.map(escapeHtml).join(', ')
    : '<span class="detail-none">아직 없음</span>';
  const noNames = unavailable.length
    ? unavailable.map(escapeHtml).join(', ')
    : '<span class="detail-none">없음</span>';

  panel.innerHTML = `
    <h3>${escapeHtml(p.wd)} ${escapeHtml(p.md)} ${escapeHtml(p.time)}</h3>
    <div class="detail-row ok"><span class="tag">가능 ${
      available.length
    }</span><span class="detail-names">${okNames}</span></div>
    <div class="detail-row no"><span class="tag">불가 ${
      unavailable.length
    }</span><span class="detail-names">${noNames}</span></div>
  `;
  panel.classList.remove('hidden');

  state.pickedId = id;
  gridAll
    .querySelectorAll('.cell.picked')
    .forEach((c) => c.classList.remove('picked'));
  const cell = gridAll.querySelector(`.cell[data-id="${CSS.escape(id)}"]`);
  if (cell) cell.classList.add('picked');
}

/* =========================================================================
 * 탭
 * ========================================================================= */
let pollTimer = null;
function switchTab(tab) {
  document
    .querySelectorAll('.tab')
    .forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  $('#panel-me').classList.toggle('hidden', tab !== 'me');
  $('#panel-all').classList.toggle('hidden', tab !== 'all');

  clearInterval(pollTimer);
  if (tab === 'all') {
    fetchData().then(renderAll);
    // 탭이 화면에 보일 때만 주기적으로 갱신 (불필요한 요청 절약)
    pollTimer = setInterval(() => {
      if (!document.hidden) fetchData().then(renderAll);
    }, 5000);
  }
}

/* =========================================================================
 * 초기화
 * ========================================================================= */
function init() {
  buildGrid(gridMe, { interactive: true });
  buildGrid(gridAll, { interactive: false });
  updateMeCount();

  // 모두 보기 칸 클릭 → 상세
  gridAll.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (cell && cell.dataset.id) showDetail(cell.dataset.id);
  });

  // 탭
  document.querySelectorAll('.tab').forEach((t) => {
    t.addEventListener('click', () => switchTab(t.dataset.tab));
  });

  // 이름 입력
  nameInput.addEventListener('input', () => {
    refreshLoadHint();
  });
  nameInput.addEventListener('blur', () => {
    const name = nameInput.value.trim();
    // 이름 입력 후, 저장된 선택이 있고 아직 내가 아무것도 안 골랐으면 자동으로 이어가기
    if (name && state.people[name] && state.mySlots.size === 0) {
      loadPerson(name);
    } else if (name && state.dirty) {
      scheduleSave();
    }
    refreshLoadHint();
  });

  // 전체 해제
  $('#clear-btn').addEventListener('click', () => {
    if (state.mySlots.size === 0) return;
    if (!confirm('선택한 시간을 모두 지울까요?')) return;
    state.mySlots.clear();
    syncMyGridFromState();
    markDirty();
    scheduleSave();
  });

  // 새로고침
  $('#refresh-btn').addEventListener('click', () => {
    fetchData().then(renderAll);
  });

  // 떠나기 전 저장 안 된 변경 경고
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty && nameInput.value.trim()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // 처음 데이터 로드 (이름 자동완성 힌트용)
  fetchData().then(() => refreshLoadHint());
}

document.addEventListener('DOMContentLoaded', init);
