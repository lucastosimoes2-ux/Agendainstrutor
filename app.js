if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

let db = JSON.parse(localStorage.getItem('instrutor_db')) || {
  students: [],
  appointments: {},
  blockedDays: {},
  config: { startHour: 7, endHour: 19, duration: 50 }
};

let currentDate = new Date();
let calViewDate = new Date();

function saveDB() {
  localStorage.setItem('instrutor_db', JSON.stringify(db));
}

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function autoCompletePastLessons() {
  const now = new Date();
  let changed = false;
  Object.keys(db.appointments).forEach(slotKey => {
    const app = db.appointments[slotKey];
    if (app.status === 'agendada') {
      const [datePart, timePart] = slotKey.split('_');
      const [y, m, d] = datePart.split('-').map(Number);
      const [hh, mm] = timePart.split(':').map(Number);
      const lessonEnd = new Date(y, m - 1, d, hh, mm + Number(db.config.duration || 50));
      if (now > lessonEnd) {
        app.status = 'concluida';
        changed = true;
      }
    }
  });
  if (changed) saveDB();
}

function switchTab(tab, btn) {
  autoCompletePastLessons();
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('nav button').forEach(el => el.classList.remove('active'));
  document.getElementById('tab-' + tab).classList.add('active');
  btn.classList.add('active');
  if (tab === 'agenda') renderAgenda();
  if (tab === 'alunos') renderStudents();
  if (tab === 'ajustes') loadConfig();
}

function changeDate(days) {
  currentDate.setDate(currentDate.getDate() + days);
  renderAgenda();
}

function goToday() {
  currentDate = new Date();
  renderAgenda();
}

function openCalendarModal() {
  calViewDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
  renderCalendar();
  document.getElementById('calendar-modal').classList.add('open');
}

function changeCalMonth(delta) {
  calViewDate.setMonth(calViewDate.getMonth() + delta);
  renderCalendar();
}

function renderCalendar() {
  const year = calViewDate.getFullYear();
  const month = calViewDate.getMonth();
  document.getElementById('cal-month-label').innerText = calViewDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const grid = document.getElementById('cal-grid');
  grid.innerHTML = '';

  const firstDayWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = formatDateKey(new Date());
  const selectedKey = formatDateKey(currentDate);

  const daysWithApps = new Set();
  Object.keys(db.appointments).forEach(k => {
    const dPart = k.split('_')[0];
    if (dPart.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`)) daysWithApps.add(dPart);
  });

  for (let i = 0; i < firstDayWeek; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-day empty';
    grid.appendChild(empty);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, month, d);
    const dKey = formatDateKey(dateObj);
    const cell = document.createElement('div');
    cell.className = 'cal-day';
    if (dKey === todayKey) cell.classList.add('today');
    if (dKey === selectedKey) cell.classList.add('selected');
    if (db.blockedDays[dKey]) cell.classList.add('blocked');
    cell.innerHTML = `<span>${d}</span>${daysWithApps.has(dKey) ? '<span class="cal-dot"></span>' : ''}`;
    cell.onclick = () => {
      currentDate = dateObj;
      closeModal('calendar-modal');
      renderAgenda();
    };
    grid.appendChild(cell);
  }
}

function toggleDayBlock() {
  const key = formatDateKey(currentDate);
  if (db.blockedDays[key]) {
    delete db.blockedDays[key];
  } else {
    const motivo = prompt("Motivo (Ex: Feriado, Folga):", "Folga / Feriado");
    if (motivo === null) return;
    db.blockedDays[key] = motivo || "Folga / Feriado";
  }
  saveDB();
  renderAgenda();
}

function getStudentStats(studentId) {
  let done = 0, lost = 0;
  Object.values(db.appointments).forEach(app => {
    if (app.studentId === studentId) {
      if (app.status === 'concluida') done++;
      if (app.status === 'falta') lost++;
    }
  });
  const st = db.students.find(s => s.id === studentId);
  const total = st ? Number(st.totalLessons) : 0;
  return { total, done, lost, remaining: total - (done + lost) };
}

function renderAgenda() {
  autoCompletePastLessons();
  const key = formatDateKey(currentDate);
  const todayKey = formatDateKey(new Date());
  const weekday = currentDate.toLocaleDateString('pt-BR', { weekday: 'long' });
  const fullDate = currentDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  
  document.getElementById('display-date-main').innerText = (key === todayKey) ? `Hoje • ${weekday} ▾` : `${weekday} ▾`;
  document.getElementById('display-date-sub').innerText = fullDate;

  const banner = document.getElementById('day-blocked-banner');
  const btnBlock = document.getElementById('btn-block-day');
  if (db.blockedDays[key]) {
    banner.style.display = 'flex';
    document.getElementById('day-blocked-text').innerText = `🚫 ${db.blockedDays[key]}`;
    btnBlock.style.display = 'none';
  } else {
    banner.style.display = 'none';
    btnBlock.style.display = 'block';
  }

  const container = document.getElementById('slots-list');
  container.innerHTML = '';

  for (let h = Number(db.config.startHour); h <= Number(db.config.endHour); h++) {
    const timeStr = `${String(h).padStart(2, '0')}:00`;
    const slotKey = `${key}_${timeStr}`;
    const app = db.appointments[slotKey];

    const div = document.createElement('div');
    div.className = 'slot ' + (app ? app.status : '');
    div.onclick = () => openSlotModal(slotKey, timeStr);

    let title = 'Horário Livre';
    let sub = `${db.config.duration} min • Toque para agendar`;
    let badge = '<span class="badge livre">Livre</span>';

    if (app) {
      if (app.status === 'bloqueada') {
        title = app.note || 'Horário Bloqueado';
        sub = 'Indisponível';
        badge = '<span class="badge bloqueada">Bloqueado</span>';
      } else if (app.status === 'reservada') {
        title = app.note || 'Horário Reservado';
        sub = 'Aguardando confirmação';
        badge = '<span class="badge reservada">Reservado</span>';
      } else {
        const st = db.students.find(s => s.id === app.studentId);
        const stats = getStudentStats(app.studentId);
        title = st ? `${st.name} (Cat. ${st.category})` : 'Aluno removido';
        sub = `Feitas: ${stats.done} • Restam ${stats.remaining} de ${stats.total}`;
        if (app.status === 'agendada') badge = '<span class="badge agendada">Agendada</span>';
        if (app.status === 'concluida') badge = '<span class="badge concluida">Concluída</span>';
        if (app.status === 'falta') badge = '<span class="badge falta">Perda/Falta</span>';
      }
    }

    div.innerHTML = `<div class="slot-time">${timeStr}</div><div class="slot-info"><span class="slot-title">${title}</span><span class="slot-sub">${sub}</span></div>${badge}`;
    container.appendChild(div);
  }
}

function openSlotModal(slotKey, timeStr) {
  const app = db.appointments[slotKey];
  document.getElementById('slot-modal-title').innerText = `Horário ${timeStr}`;
  const body = document.getElementById('slot-modal-body');

  if (!app) {
    let options = db.students.map(s => {
      const st = getStudentStats(s.id);
      return `<option value="${s.id}">${s.name} (Restam: ${st.remaining})</option>`;
    }).join('');

    body.innerHTML = `
      ${db.students.length > 0 ? `
        <label>Agendar Aluno:</label>
        <select id="select-student-slot">${options}</select>
        <label>Aulas seguidas (Seg a Sex):</label>
        <input type="number" id="repeat-count" value="1" min="1" max="50" />
        <div class="quick-qty">
          <button type="button" onclick="document.getElementById('repeat-count').value=1">1</button>
          <button type="button" onclick="document.getElementById('repeat-count').value=5">5</button>
          <button type="button" onclick="document.getElementById('repeat-count').value=10">10</button>
          <button type="button" onclick="document.getElementById('repeat-count').value=20">20</button>
        </div>
        <button class="btn btn-primary" style="margin-top:12px;" onclick="bookSlot('${slotKey}', 'agendada')">Confirmar Agendamento</button>
      ` : `<p style="color:#666; font-size:14px;">Cadastre um aluno na aba <b>Alunos</b> primeiro.</p>`}
      <hr style="border:0; border-top:1px solid #ddd; margin:16px 0;" />
      <label>Ou reservar / bloquear:</label>
      <input type="text" id="slot-note" placeholder="Ex: Reserva ou Almoço" />
      <div style="display:flex; gap:8px; margin-top:10px;">
        <button class="btn btn-warning" onclick="bookSlot('${slotKey}', 'reservada')">Reservar</button>
        <button class="btn btn-secondary" onclick="bookSlot('${slotKey}', 'bloqueada')">Bloquear</button>
      </div>
    `;
  } else if (app.status === 'reservada' || app.status === 'bloqueada') {
    body.innerHTML = `<p><strong>Observação:</strong> ${app.note || '-'}</p><button class="btn btn-danger" onclick="clearSlot('${slotKey}')">Liberar Horário</button>`;
  } else {
    const st = db.students.find(s => s.id === app.studentId);
    const stats = getStudentStats(app.studentId);
    const cleanPhone = st && st.phone ? st.phone.replace(/\D/g, '') : '';
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <strong style="font-size:17px;">${st ? st.name : 'Aluno'}</strong>
        <div style="font-size:13px; color:#555; margin-top:4px;">Feitas: <b>${stats.done}</b> | Perdidas: <b>${stats.lost}</b> | Restam: <b>${stats.remaining}</b> (de ${stats.total})</div>
        ${cleanPhone ? `<a href="https://wa.me/55${cleanPhone}" target="_blank" style="display:inline-block; margin-top:8px; color:var(--success); font-weight:600; text-decoration:none; font-size:14px;">💬 WhatsApp</a>` : ''}
      </div>
      <button class="btn btn-success" onclick="updateSlotStatus('${slotKey}', 'concluida')">✅ Concluída (Desconta 1)</button>
      <button class="btn btn-danger" onclick="updateSlotStatus('${slotKey}', 'falta')">❌ Perda/Falta (Desconta 1)</button>
      <button class="btn btn-primary" onclick="updateSlotStatus('${slotKey}', 'agendada')">🕒 Voltar p/ Agendada</button>
      <button class="btn btn-secondary" onclick="clearSlot('${slotKey}')">🗑️ Cancelar (Não desconta)</button>
    `;
  }
  document.getElementById('slot-modal').classList.add('open');
}

function bookSlot(slotKey, status) {
  if (status === 'agendada') {
    const studentId = document.getElementById('select-student-slot').value;
    const count = Math.max(1, parseInt(document.getElementById('repeat-count').value) || 1);
    if (!studentId) return;
    if (count === 1) {
      db.appointments[slotKey] = { studentId, status: 'agendada' };
    } else {
      const [datePart, timeStr] = slotKey.split('_');
      const [y, m, d] = datePart.split('-').map(Number);
      let iterDate = new Date(y, m - 1, d);
      let booked = 0, safety = 0;
      while (booked < count && safety < 365) {
        const dow = iterDate.getDay();
        const dKey = formatDateKey(iterDate);
        const tKey = `${dKey}_${timeStr}`;
        if (dow >= 1 && dow <= 5 && !db.blockedDays[dKey] && !db.appointments[tKey]) {
          db.appointments[tKey] = { studentId, status: 'agendada' };
          booked++;
        }
        iterDate.setDate(iterDate.getDate() + 1);
        safety++;
      }
      alert(`${booked} aulas agendadas (Seg a Sex) às ${timeStr}!`);
    }
  } else {
    db.appointments[slotKey] = { status, note: document.getElementById('slot-note').value };
  }
  saveDB();
  closeModal('slot-modal');
  renderAgenda();
}

function updateSlotStatus(slotKey, newStatus) {
  if (db.appointments[slotKey]) {
    db.appointments[slotKey].status = newStatus;
    saveDB();
  }
  closeModal('slot-modal');
  renderAgenda();
}

function clearSlot(slotKey) {
  delete db.appointments[slotKey];
  saveDB();
  closeModal('slot-modal');
  renderAgenda();
}

function renderStudents() {
  autoCompletePastLessons();
  const query = document.getElementById('search-student').value.toLowerCase();
  const list = document.getElementById('students-list');
  list.innerHTML = '';
  const filtered = db.students.filter(s => s.name.toLowerCase().includes(query));
  if (!filtered.length) {
    list.innerHTML = '<p style="text-align:center; color:#888; margin-top:30px;">Nenhum aluno encontrado.</p>';
    return;
  }
  filtered.forEach(st => {
    const stats = getStudentStats(st.id);
    const pctDone = Math.min(100, (stats.done / stats.total) * 100);
    const pctLost = Math.min(100 - pctDone, (stats.lost / stats.total) * 100);
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="student-header">
        <div><span class="student-name">${st.name}</span><span class="cat-tag">${st.category}</span></div>
        <strong style="color:${stats.remaining <= 2 ? 'var(--danger)' : 'var(--primary)'}; font-size:15px;">Restam ${stats.remaining}</strong>
      </div>
      <div class="progress-bar"><div class="prog-done" style="width:${pctDone}%"></div><div class="prog-lost" style="width:${pctLost}%"></div></div>
      <div class="stats-row"><span>Compradas: <b>${stats.total}</b></span><span>Feitas: <b style="color:var(--success)">${stats.done}</b></span><span>Perdidas: <b style="color:var(--danger)">${stats.lost}</b></span></div>
      <div class="student-actions">
        <button class="btn-sm" onclick="addMoreLessons('${st.id}')">+ Add Aulas</button>
        <button class="btn-sm" onclick="openStudentModal('${st.id}')">Editar</button>
      </div>
    `;
    list.appendChild(card);
  });
}

function openStudentModal(id = null) {
  document.getElementById('student-modal').classList.add('open');
  if (id) {
    const st = db.students.find(s => s.id === id);
    document.getElementById('student-modal-title').innerText = 'Editar Aluno';
    document.getElementById('st-id').value = st.id;
    document.getElementById('st-name').value = st.name;
    document.getElementById('st-phone').value = st.phone;
    document.getElementById('st-cat').value = st.category;
    document.getElementById('st-total').value = st.totalLessons;
    document.getElementById('btn-delete-student').style.display = 'block';
  } else {
    document.getElementById('student-modal-title').innerText = 'Cadastrar Aluno';
    document.getElementById('st-id').value = '';
    document.getElementById('st-name').value = '';
    document.getElementById('st-phone').value = '';
    document.getElementById('st-cat').value = 'B';
    document.getElementById('st-total').value = '20';
    document.getElementById('btn-delete-student').style.display = 'none';
  }
}

function saveStudent() {
  const id = document.getElementById('st-id').value;
  const name = document.getElementById('st-name').value.trim();
  const phone = document.getElementById('st-phone').value.trim();
  const category = document.getElementById('st-cat').value;
  const totalLessons = Number(document.getElementById('st-total').value);
  if (!name) return alert('Digite o nome do aluno.');
  if (id) {
    const idx = db.students.findIndex(s => s.id === id);
    db.students[idx] = { id, name, phone, category, totalLessons };
  } else {
    db.students.push({ id: 'st_' + Date.now(), name, phone, category, totalLessons });
  }
  saveDB();
  closeModal('student-modal');
  renderStudents();
}

function addMoreLessons(id) {
  const extra = prompt("Quantas aulas extras o aluno comprou?", "5");
  if (!extra || isNaN(extra)) return;
  const st = db.students.find(s => s.id === id);
  st.totalLessons = Number(st.totalLessons) + Number(extra);
  saveDB();
  renderStudents();
}

function deleteStudent() {
  const id = document.getElementById('st-id').value;
  if (!confirm('Excluir este aluno?')) return;
  db.students = db.students.filter(s => s.id !== id);
  saveDB();
  closeModal('student-modal');
  renderStudents();
}

function loadConfig() {
  document.getElementById('cfg-start').value = db.config.startHour;
  document.getElementById('cfg-end').value = db.config.endHour;
  document.getElementById('cfg-duration').value = db.config.duration;
}

function saveConfig() {
  db.config.startHour = Number(document.getElementById('cfg-start').value);
  db.config.endHour = Number(document.getElementById('cfg-end').value);
  db.config.duration = Number(document.getElementById('cfg-duration').value);
  saveDB();
  alert('Horários atualizados!');
}

function exportBackup() {
  const dataStr = JSON.stringify(db);
  navigator.clipboard.writeText(dataStr).then(() => alert('Backup copiado!')).catch(() => prompt('Copie:', dataStr));
}

function importBackup() {
  const raw = prompt('Cole o texto do backup:');
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (parsed.students && parsed.appointments) {
      db = parsed;
      saveDB();
      alert('Backup restaurado!');
      renderAgenda();
    }
  } catch (e) {
    alert('Backup inválido.');
  }
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

renderAgenda();
